"""Gets stats from NBA.com and keeps a saved copy on this computer.

Every stat in the app comes through this file. Pages never talk to NBA.com directly. Contracts come from
JJNBA, through cap_sheets.py, and predictions from ESPN, through predictions.py, because NBA.com doesn't have them.
Trades come from ESPN too, through rosters.py, because NBA.com only lists them days later.

NBA.com stops answering anyone who asks for too much at once. So pages show the saved copy right
away while a newer one is fetched, and one request covers the whole league wherever possible.
"""

import json
import logging
import math
import os
import re
import statistics
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date, datetime, timedelta
from functools import lru_cache, partial
from itertools import groupby, takewhile
from pathlib import Path
from threading import Lock

import requests
from nba_api.live.nba.endpoints import boxscore
from nba_api.live.nba.library.http import NBALiveHTTP
from nba_api.stats.endpoints import (
    commonplayerinfo,
    drafthistory,
    leaguedashplayerstats,
    leaguedashteamstats,
    leaguegamefinder,
    leaguegamelog,
    leagueleaders,
    leaguestandingsv3,
    playercareerstats,
    playerdashboardbyyearoveryear,
    playergamelogs,
    playerindex,
    teamyearbyyearstats,
)
from nba_api.stats.library.http import NBAStatsHTTP
from nba_api.stats.library.parameters import Season
from nba_api.stats.static import teams as team_names

import cap_sheets
import draft
import estimates
import injury_report
import predictions
import rosters
import team_colors

# Not in the app's own folder, so that folder holds only the app's own code.
SAVED_STATS = Path.home() / "Library/Application Support/NBA Stats/saved_stats"
# Saved copies in another format are fetched again. Change this when what is saved looks different.
SAVED_FORMAT = 7
REFRESH_AFTER_SECONDS = 15 * 60
LIVE_REFRESH_SECONDS = 60  # For a game being played, whose box score changes by the minute.
NEVER = math.inf  # For stats that can't change any more, such as a finished game.
RETRY_AFTER_SECONDS = 5 * 60
RECONNECT_AFTER_SECONDS = 5
NBA_TIMEOUT_SECONDS = 10
SCHEDULE_FILE = "https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json"
REQUESTS_AT_ONCE = 6
# How long to wait between requests when saving everything: NBA.com's statistics site blocks anyone
# who hurries, but its box scores come from another site that doesn't mind.
STATS_PAUSE_SECONDS = 20
BOX_SCORE_PAUSE_SECONDS = 2
SAVE_AGAIN_AFTER_SECONDS = 24 * 60 * 60
# A player's own page only adds what changes slowly, such as career averages, to the league's table. There are
# too many of them to ask for each one every day.
SAVE_PLAYER_AGAIN_AFTER_SECONDS = 3 * SAVE_AGAIN_AFTER_SECONDS
SAVED_IN_MEMORY = 128  # How many saved copies are kept ready, because reading a file takes longer than using it.
# How far from now a game may start for the scores to need watching.
GAMES_ON_HOURS = 6
# How many days of games have predictions, from today. Those of the first two are renewed all the time, because the
# odds come out then, and change with the news.
PREDICTED_DAYS = 7
CHANGING_PREDICTED_DAYS = 2
# How many points a team has to win by to fill the whole bar on a team's schedule. Hardly any game ends further apart.
FULL_BAR_MARGIN = 40

# Whether to make do with the saved copies and never ask NBA.com. The online copy is made this way.
saved_only = False

# How NBA.com marks a game in its schedule.
NOT_STARTED, FINISHED = 1, 3

# Where NBA.com lists a game's TV and streaming channels: national ones, and each team's local ones.
# Radio is left out.
NATIONAL_CHANNELS = ("nationalBroadcasters", "nationalOttBroadcasters")
LOCAL_CHANNELS = ("TvBroadcasters", "OttBroadcasters")
# NBA League Pass has every game that isn't on national TV, outside the two teams' home areas.
# NBA TV is the exception: its games are on League Pass too.
ALSO_ON_LEAGUE_PASS = ("NBA TV",)

# How NBA.com writes the date of a game, in its schedule and its injury report.
GAME_DATE = "%m/%d/%Y"

# How the ids of preseason and All-Star games begin. Those don't count as a player's last game.
EXHIBITION_GAMES = ("001", "003")

# The regular season's games. Preseason, playoffs and the NBA Cup final don't count in averages.
REGULAR_SEASON_GAMES = "002"
PLAYOFF_GAMES = "004"

POSITIONS = {"G": "Guard", "F": "Forward", "C": "Center"}

MAIN_STATS = ("PTS", "REB", "AST", "STL", "BLK", "TOV", "OREB", "DREB")
# These of them are less important, so they show after the shooting. See _as_shown.
REBOUND_SPLIT = ("OREB", "DREB")
# A team's players are listed by these averages added up: points, shots made and steals.
LINEUP_STATS = ("PTS", "FGM", "STL")
# Shown after them, while on the floor: points allowed per 100 possessions, and points allowed in the paint per
# game. NBA.com has them from FIRST_TABLE on, in other tables than the main stats: {label: (table, column)}.
DEFENSE_STATS = {"DRTG": ("Advanced", "DEF_RATING"), "OPP PAINT": ("Misc", "OPP_PTS_PAINT")}
# A box score doesn't say how often the other team had the ball while a player was on the floor. Going by their minutes
# gives a little too few, so that their DRTG would be too high. With this many times as much, a season's games add up to
# NBA.com's own ratings.
PLAYER_POSSESSIONS = 1.015
# The kinds of shots: {our name: NBA.com's}. Each always shows as made, tried and accuracy: 3PM, 3PA and 3P%.
SHOTS = {"FG": "FG", "3P": "FG3", "FT": "FT"}

# The stats where less is better, so the lowest is ranked first. For the odds, the lowest is the favorite.
LOWER_IS_BETTER = ("TOV", *DEFENSE_STATS, "Defense", "Spread", "Opening spread", "Moneyline")

# The stats to choose from when ranking teams.
TEAM_RANKINGS = ("W-L", "PTS", "REB", "AST", "STL", "BLK", "TOV", "3P%", "Offense", "Defense", "Payroll", "Cap room")

# The rankings about money. Salaries are only known for this season.
MONEY = {"players": ("Salary",), "teams": ("Payroll", "Cap room")}

# Which players get a rank: those with this share of a season's games. The NBA, ESPN, Basketball-Reference and
# StatMuse take 70%, but here half is enough on purpose, so that players who missed some time still show.
FULL_SEASON_GAMES = 82
RANKED_GAMES_SHARE = 0.5
# Where less is better, hardly playing would win. So those take this many minutes per 82 games, which is
# Basketball-Reference's rule for defensive rating.
RANKED_MINUTES = 1500
# A shooting percentage takes this many shots made per 82 games, which are the NBA's own rules.
RANKED_SHOTS_MADE = {"FG%": ("FGM", 300), "3P%": ("3PM", 82), "FT%": ("FTM", 125)}
# Over a whole career: Basketball-Reference's rules, which for shots are close to the NBA's own.
RANKED_IN_CAREER = {"Games": 400, "MIN": 15000, "FGM": 2000, "3PM": 250, "FTM": 1200}
# In the playoffs: Basketball-Reference's rules, but by games instead of points or minutes. Up to 2002 the first
# round could be over after FEWEST_PLAYOFF_GAMES. Until anyone has played that many, a rank takes less.
FEWEST_PLAYOFF_GAMES = 3
RANKED_IN_PLAYOFFS = {"Games": 3, "MIN": 150, "FGM": 20, "3PM": 5, "FTM": 10}
# How to say what a rank takes.
MINIMUMS = {"Games": "games", "MIN": "minutes", "FGM": "field goals made", "3PM": "threes made", "FTM": "free throws made"}

# The first seasons NBA.com has enough stats for to rank by.
FIRST_SEASONS = {"players": "1951-52", "teams": "1946-47"}

# Stats cover a "span": a season, such as "2026-27", its PLAYOFFS, or one of these. {its name in an address: how many games it has}.
LAST_GAMES = {"last-5": 5, "last-10": 10, "last-20": 20}
# Everything someone has played. {what it is called for each kind}.
CAREER = "career"
CAREER_NAMES = {"players": "Career", "teams": "All-time"}
# A season's playoffs are a span of their own, called after it: "2025-26-playoffs". Seasons never include them.
PLAYOFFS = "-playoffs"

# NBA.com has one table with everyone's averages for each season from this one on. A team's earlier ones come
# from its own history, which for seasons up to 1953-54 includes teams that have since folded.
FIRST_TABLE = "1996-97"
LAST_FOLDED_TEAM = "1953-54"
FOLDED_TEAMS = range(1610610023, 1610610038)

# The names the graphs use for the stats every table shows: {our name: how the table shows it}.
GRAPH_STATS = {
    "points": "PTS",
    "rebounds": "REB",
    "offensive_boards": "OREB",
    "defensive_boards": "DREB",
    "assists": "AST",
    "steals": "STL",
    "blocks": "BLK",
    "turnovers": "TOV",
    "plus_minus": "+/-",
    "minutes": "MIN",
    "games": "Games",
    "defense": "DRTG",
    "paint_points_allowed": "OPP PAINT",
    "shots_made": "FGM",
    "shots": "FGA",
    "shot_percent": "FG%",
    "threes_made": "3PM",
    "threes": "3PA",
    "three_percent": "3P%",
    "free_throws_made": "FTM",
    "free_throw_tries": "FTA",
    "free_throw_percent": "FT%",
}
# What an accuracy is out of. Without any tries there is none, and over several games each counts by its tries.
TRIES = {"shot_percent": "shots", "three_percent": "threes", "free_throw_percent": "free_throw_tries"}
# Which stat's rule for a rank (see _needed_for_rank) goes for the stats only graphs have. The others take
# RANKED_GAMES_SHARE of the games. None is for facts that don't depend on playing.
GRAPH_RANKS_LIKE = {
    "true_shooting": "FG%",
    "shooting": "FG%",
    **dict.fromkeys(("games", "age", "experience", "height", "weight", "salary", "draft_pick", "points_high", "double_doubles")),
}
# How many different seasons' or games' worth of numbers are kept ready for the graphs.
GRAPHS_IN_MEMORY = 8

# What the Draft tab shows of each player's career.
DRAFT_STATS = ("Games", "MIN", "PTS", "REB", "AST", "STL", "BLK", "FG%", "3P%")
# The oldest drafts went on for up to 20 rounds. After these, only who made it to the NBA is shown.
DRAFT_ROUNDS = 2

# What the graphs use from NBA.com's other tables, one request each:
# (table, how many of the last games it covers, {our name for a stat: its column}). With 0 it covers them all.
RECENT_GAMES = 10
TEAM_TABLES = (
    (
        "Advanced",
        0,
        {
            "offense": "OFF_RATING",
            "defense": "DEF_RATING",
            "net": "NET_RATING",
            "pace": "PACE",
            "wins": "W_PCT",
            "true_shooting": "TS_PCT",
            "offensive_rebounds": "OREB_PCT",
            "defensive_rebounds": "DREB_PCT",
            "all_rebounds": "REB_PCT",
        },
    ),
    (
        "Four Factors",
        0,
        {
            "shooting": "EFG_PCT",
            "shooting_allowed": "OPP_EFG_PCT",
            "turnover_share": "TM_TOV_PCT",
            "turnovers_forced": "OPP_TOV_PCT",
            "free_throws": "FTA_RATE",
            "free_throws_allowed": "OPP_FTA_RATE",
        },
    ),
    (
        "Misc",
        0,
        {
            "paint_points": "PTS_PAINT",
            "paint_points_allowed": "OPP_PTS_PAINT",
            "fast_break_points": "PTS_FB",
            "fast_break_points_allowed": "OPP_PTS_FB",
            "second_chance_points": "PTS_2ND_CHANCE",
            "second_chance_points_allowed": "OPP_PTS_2ND_CHANCE",
            "turnover_points": "PTS_OFF_TOV",
            "turnover_points_allowed": "OPP_PTS_OFF_TOV",
        },
    ),
    ("Opponent", 0, {"threes_allowed": "OPP_FG3A", "three_percent_allowed": "OPP_FG3_PCT"}),
    (
        "Scoring",
        0,
        {
            "paint_share": "PCT_PTS_PAINT",
            "three_share": "PCT_PTS_3PT",
            "mid_range_share": "PCT_PTS_2PT_MR",
            "assisted_share": "PCT_AST_FGM",
        },
    ),
    (
        "Advanced",
        RECENT_GAMES,
        {"recent_offense": "OFF_RATING", "recent_defense": "DEF_RATING", "recent_net": "NET_RATING"},
    ),
)
# The same for players. What they did in their last games comes from the box scores.
PLAYER_TABLES = (
    (
        "Advanced",
        0,
        {
            "age": "AGE",
            "offense": "OFF_RATING",
            "defense": "DEF_RATING",
            "net": "NET_RATING",
            "usage": "USG_PCT",
            "true_shooting": "TS_PCT",
            "shooting": "EFG_PCT",
            "assist_share": "AST_PCT",
            "offensive_rebounds": "OREB_PCT",
            "defensive_rebounds": "DREB_PCT",
            "all_rebounds": "REB_PCT",
        },
    ),
    (
        "Misc",
        0,
        {
            "paint_points": "PTS_PAINT",
            "fast_break_points": "PTS_FB",
            "second_chance_points": "PTS_2ND_CHANCE",
            "turnover_points": "PTS_OFF_TOV",
            "fouls_drawn": "PFD",
        },
    ),
    (
        "Scoring",
        0,
        {
            "paint_share": "PCT_PTS_PAINT",
            "three_share": "PCT_PTS_3PT",
            "mid_range_share": "PCT_PTS_2PT_MR",
            "assisted_share": "PCT_AST_FGM",
        },
    ),
)
# The standings have a team's record in some kinds of games, such as "10-5": {our name: its column}.
TEAM_RECORDS = {
    "home_wins": "HOME",
    "road_wins": "ROAD",
    "close_wins": "ThreePTSOrLess",
    "wins_against_winners": "OppOver500",
}

# What to show for a stat NBA.com doesn't have, such as steals before 1973.
NO_RECORD = "–"

# What to show when NBA.com gives a code for why someone sat out, but no description.
REASONS = {
    "INJURY": "Injury",
    "GLEAGUE_TWOWAY": "G League - Two-Way",
    "GLEAGUE_ON_ASSIGNMENT": "G League - On Assignment",
    "COACH": "Coach's decision",
    "PERSONAL": "Personal reasons",
    "REST": "Rest",
}


class StatsUnavailable(Exception):
    """NBA.com did not answer and there is no saved copy to show instead."""


_requests = ThreadPoolExecutor(REQUESTS_AT_ONCE)
_running = {}  # The requests being made now, so that nothing is asked for twice.
_tried_at = {}
_lock = Lock()


def _load(name, fetch, refresh_after=REFRESH_AFTER_SECONDS):
    """Return the stats called `name`, plus status.

    A saved copy is returned right away, and refreshed in the background when it is old.
    Only stats that were never saved before make the page wait for NBA.com.
    """
    tried_at = _tried_at.get(name, 0)  # Looked up first: a request may finish during the next lines.
    saved = _saved(name)
    if saved_only:
        if not saved:
            raise StatsUnavailable
        return saved["rows"], {
            "updated": datetime.fromtimestamp(saved["saved_at"]),
            "refreshing": False,
            "stale": False,
        }
    if not saved:
        _refresh(name, fetch).result()
        saved = _saved(name)

    old = time.time() - saved["saved_at"] > refresh_after
    # Still old, though NBA.com was asked a moment ago: it isn't answering.
    just_tried = time.time() - tried_at < min(refresh_after, RETRY_AFTER_SECONDS)
    stale = old and just_tried and name not in _running
    if old and not just_tried:
        _refresh(name, fetch)
    return saved["rows"], {
        "updated": datetime.fromtimestamp(saved["saved_at"]),
        "refreshing": old and not stale,
        "stale": stale,
    }


def _saved(name):
    """The saved copy, or None if there is none that this version of the app can use."""
    file = SAVED_STATS / f"{name}.json"
    try:
        saved = _read(file, file.stat().st_mtime_ns)
    except (FileNotFoundError, ValueError):  # Never saved, or damaged, such as a file cut off by a full disk.
        return None
    return saved if saved.get("format") == SAVED_FORMAT else None


@lru_cache(SAVED_IN_MEMORY)
def _read(file, changed_at):
    """What is in a file, read again once it has changed. Pages share it, so they must never change it themselves.

    Past seasons are never fetched again, so stats that were saved in another order are put in today's here."""
    return json.loads(file.read_text(), object_hook=_as_shown)


def _refresh(name, fetch):
    """Start getting new stats, unless that is already happening. Returns the running request."""
    with _lock:
        if name not in _running:
            _running[name] = _requests.submit(_fetch_and_save, name, fetch)
        return _running[name]


def _fetch_and_save(name, fetch):
    try:
        try:
            rows = fetch()
        except requests.ConnectionError:
            # While the Mac sleeps, NBA.com drops the connections that were left open, and right after, the Wi-Fi
            # isn't back yet. So wait a moment and use new ones.
            for site in (NBAStatsHTTP, NBALiveHTTP):
                site.get_session().close()
            time.sleep(RECONNECT_AFTER_SECONDS)
            rows = fetch()
        fresh = {"format": SAVED_FORMAT, "saved_at": time.time(), "rows": rows}
        SAVED_STATS.mkdir(parents=True, exist_ok=True)
        unfinished = SAVED_STATS / f"{name}.unfinished"
        unfinished.write_text(json.dumps(fresh))
        unfinished.replace(SAVED_STATS / f"{name}.json")
    except Exception as error:
        # No answer, an answer in an unexpected form, or a full disk: the page shows what it has.
        logging.warning("Couldn't get %s: %r", name, error)
        raise StatsUnavailable from error
    finally:
        _tried_at[name] = time.time()
        with _lock:
            del _running[name]


def _season_copy(name, season):
    """What the saved copy of stats that cover one season, or its playoffs, is called.

    They stop changing once the season is over. A copy saved before then misses the last games, so
    the final one is saved separately.
    """
    return f"{name}_{season}" + ("" if season.startswith(Season.default) else "_final")


def _load_season(name, fetch, season):
    """Load stats that cover one season, or its playoffs."""
    return _load(
        _season_copy(name, season),
        lambda: fetch(season),
        refresh_after=REFRESH_AFTER_SECONDS if season.startswith(Season.default) else NEVER,
    )


def _asked(season):
    """How to ask NBA.com for the tables of a season, or of its playoffs."""
    playoffs = season.endswith(PLAYOFFS)
    return {"season": season.removesuffix(PLAYOFFS), "season_type_all_star": "Playoffs" if playoffs else "Regular Season"}


def _combine(*statuses):
    """One status for a page that uses several stats: as old as the oldest of them."""
    return {
        "updated": min(status["updated"] for status in statuses),
        "refreshing": any(status["refreshing"] for status in statuses),
        "stale": any(status["stale"] for status in statuses),
    }


def pause(seconds):
    """Wait, also counting the time the Mac is asleep, which time.sleep leaves out. So what is due when the Mac
    wakes up happens right away."""
    until = time.time() + seconds
    while (left := until - time.time()) > 0:
        time.sleep(min(left, RECONNECT_AFTER_SECONDS))


def refresh_league():
    """Get the stats that cover the whole league again where they are old, and wait until that is done."""
    _renew(
        _standings,
        _schedule,
        _player_list,
        _rosters,
        _drafts,
        _games,
        _averages,
        _team_averages,
        partial(_details, "players"),
        partial(_details, "teams"),
        _cap_sheets,
        _newest_injury_report,
        *_coming_predictions(),
        _estimated_spreads,
    )


def _renew(*loads):
    """Load stats, which gets them again where they are old, and wait until that is done."""
    for load in loads:
        try:
            load()
        except StatsUnavailable:
            pass  # Tried again next time.
    wait(list(_running.values()))


def keep_fresh():
    """Keep the stats that cover the whole league up to date for as long as the app is open."""
    while True:
        refresh_league()
        try:
            for kind in DETAILS:  # Going through every season and game takes a moment, so have it ready.
                graph_seasons(kind, "points")
                for span in _spans(kind, ()):
                    _all_averages(kind, span)
        except StatsUnavailable:
            pass
        pause(RETRY_AFTER_SECONDS)


def save_everything():
    """Slowly save the stats of every team, current player and past season, for the online copy.

    The app itself only asks for those when their page is opened. This takes hours, and the Mac may be awake for
    less. So it starts with what isn't saved yet, in this order, and then renews the oldest copies first.
    """
    teams = [row["TeamID"] for row in _standings()[0]]
    past_seasons = _seasons(FIRST_TABLE)[1:]
    past_tables = [span for span in _past_spans("players") if span >= FIRST_TABLE]
    early_tables = [span for span in _past_spans("players") if span < FIRST_TABLE]
    early_team_playoffs = [span for span in _past_spans("teams") if span < FIRST_TABLE and span.endswith(PLAYOFFS)]
    wanted = [
        # (name, how to get it, when to get it again, how long to wait afterwards)
        # Past seasons first: with those, every current player has a page (see _player_from_tables).
        *((f"averages_{season}_final", partial(_fetch_averages, season), NEVER, STATS_PAUSE_SECONDS) for season in past_tables),
        *((f"team_table_{season}_final", partial(_fetch_team_averages, season), NEVER, STATS_PAUSE_SECONDS) for season in past_tables),
        # For the last game of a player who hasn't played this season. Whole seasons of games are slow to get.
        *((f"games_{season}_final", partial(_fetch_games, season), NEVER, STATS_PAUSE_SECONDS) for season in past_seasons),
        *((f"team_seasons_{id}", partial(_fetch_team_seasons, id), SAVE_AGAIN_AFTER_SECONDS, STATS_PAUSE_SECONDS) for id in teams),
        *((f"team_plus_minus_{id}", partial(_fetch_team_plus_minus, id), SAVE_AGAIN_AFTER_SECONDS, STATS_PAUSE_SECONDS) for id in teams),
        *((f"player_{id}", partial(_fetch_player, id), SAVE_PLAYER_AGAIN_AFTER_SECONDS, STATS_PAUSE_SECONDS) for id in _players()[0]),
        *(
            (_season_copy(DETAILS[kind][0], season), partial(_fetch_details, kind, season), NEVER, STATS_PAUSE_SECONDS)
            for season in past_tables
            for kind in DETAILS
        ),
        *((f"early_averages_{season}_final", partial(_fetch_early_averages, season), NEVER, STATS_PAUSE_SECONDS) for season in early_tables),
        *(
            (f"early_team_table_{season}_final", partial(_fetch_early_team_playoffs, season), NEVER, STATS_PAUSE_SECONDS)
            for season in early_team_playoffs
        ),
        *((f"team_seasons_{id}", partial(_fetch_team_seasons, id), NEVER, STATS_PAUSE_SECONDS) for id in FOLDED_TEAMS),
    ]
    saved_at = {name: (_saved(name) or {"saved_at": 0})["saved_at"] for name, *_ in wanted}
    for name, fetch, refresh_after, pause in sorted(wanted, key=lambda stats: saved_at[stats[0]]):
        saved = _saved(name)
        if saved and time.time() - saved["saved_at"] < refresh_after:
            continue
        try:
            _refresh(name, fetch).result()
        except StatsUnavailable:
            pause = RETRY_AFTER_SECONDS  # NBA.com may be blocking, so leave it alone for a while.
        time.sleep(pause)


def save_scores():
    """Get the newest schedule, predictions, trades and injury report, and the box score of every game that has
    started and isn't saved as final.

    These come from ESPN and NBA.com's other sites, which also answer GitHub's computers when the Mac is off.
    """
    _refresh("schedule", _fetch_schedule).result()
    _renew(_newest_injury_report, _rosters, *_coming_predictions())
    for game in reversed(_schedule()[0]):  # Games being played first, then the newest.
        name = _box_score_name(game)
        if game["status"] == NOT_STARTED or (game["status"] == FINISHED and _saved(name)):
            continue
        try:
            _refresh(name, partial(_fetch_box_score, game["id"])).result()
        except StatsUnavailable:
            pass  # Not out yet. Tried again next time.
        time.sleep(BOX_SCORE_PAUSE_SECONDS)


def games_on():
    """Whether a game is being played or starts in the next hours."""
    now = datetime.now().astimezone()
    return any(
        game["status"] != FINISHED and abs(datetime.fromisoformat(game["starts"]) - now) < timedelta(hours=GAMES_ON_HOURS)
        for game in _schedule()[0]
    )


def _seasons(first):
    """Every season from this one back to `first`, such as "2025-26"."""
    return [f"{year}-{(year + 1) % 100:02}" for year in range(int(Season.default[:4]), int(first[:4]) - 1, -1)]


def _past_spans(kind):
    """Every past season, newest first, each followed by its playoffs."""
    return [span for season in _seasons(FIRST_SEASONS[kind])[1:] for span in (season, season + PLAYOFFS)]


def _saved_spans(kind):
    """Those of the _past_spans whose averages are saved."""
    saved = {span for ending in ("", PLAYOFFS) for span in _past_seasons(kind, _past_changed_at(kind, ending), ending)}
    return [span for span in _past_spans(kind) if span in saved]


def _playoffs_begun():
    """Whether this season's playoffs have stats yet."""
    schedule = _saved("schedule")  # Always kept up to date, so nothing has to wait for it here.
    return any(game["id"].startswith(PLAYOFF_GAMES) and game["status"] != NOT_STARTED for game in schedule["rows"]) if schedule else False


def _spans(kind, past):
    """What there is to choose from, as {span: its name}: this season, the last games, everything, and the `past`
    seasons and playoffs. Everything needs every season, so it is left out until they are all saved."""
    seasons = _seasons(FIRST_SEASONS[kind])[1:]
    now = [Season.default, *([Season.default + PLAYOFFS] if _playoffs_begun() else [])]
    return {
        **{span: _span_name(span) for span in now},
        **{span: f"Last {games} games" for span, games in LAST_GAMES.items()},
        **({CAREER: CAREER_NAMES[kind]} if len(_past_seasons(kind, _past_changed_at(kind))) == len(seasons) else {}),
        **{span: _span_name(span) for span in past},
    }


def _span_name(season):
    """Such as "2025-26", or "2025-26 playoffs"."""
    return season.replace(PLAYOFFS, " playoffs")


def _rows(table):
    """Turn one of NBA.com's tables into a list of {column: value}."""
    table = table.get_dict()
    return [dict(zip(table["headers"], row)) for row in table["data"]]


def _fetch_standings():
    return _rows(leaguestandingsv3.LeagueStandingsV3(timeout=NBA_TIMEOUT_SECONDS).standings)


def _standings():
    return _load("standings", _fetch_standings)


def standings_page(by):
    """Return all teams by "division", by "conference" or in one "league" list, best first, plus status.

    They come as {conference: {division: [teams]}}. What the teams aren't split by is called "".
    """
    standings, status = _standings()
    order = {
        "division": lambda row: (row["Division"], row["DivisionRank"]),
        "conference": lambda row: row["PlayoffRank"],
        # NBA.com has no usable rank for the whole league.
        "league": lambda row: (-row["WinPCT"], row["PlayoffRank"]),
    }[by]
    conferences = {"": {}} if by == "league" else {"West": {}, "East": {}}
    for row in sorted(standings, key=order):
        divisions = conferences["" if by == "league" else row["Conference"]]
        teams = divisions.setdefault(row["Division"] if by == "division" else "", [])
        teams.append(
            {
                "id": row["TeamID"],
                "place": len(teams) + 1,
                "city": row["TeamCity"],
                "name": row["TeamName"],
                "wins": row["WINS"],
                "losses": row["LOSSES"],
            }
        )
    return conferences, status


def _fetch_schedule():
    """Every game this season, oldest first, keeping only what the app uses."""
    # From NBA.com's other site, which answers GitHub's computers too. Its statistics site has the same file.
    answer = requests.get(SCHEDULE_FILE, headers=NBALiveHTTP.headers, timeout=NBA_TIMEOUT_SECONDS)
    answer.raise_for_status()
    schedule = answer.json()["leagueSchedule"]
    sides = ("home", "away")
    games = [
        {
            "id": game["gameId"],
            "date": day["gameDate"][:10],
            "starts": game["gameDateTimeUTC"],
            "time_known": game["gameStatusText"].strip() != "TBD",
            "status": game["gameStatus"],
            "result": game["gameStatusText"].strip(),  # Such as "Final/OT", once the game is over.
            "label": game["gameLabel"],  # Such as "Preseason". Empty for an ordinary game.
            "arena": ", ".join(filter(None, (game["arenaName"], game["arenaCity"]))),
            "scores": {str(game[f"{side}Team"]["teamId"]): game[f"{side}Team"]["score"] for side in sides},
            "teams": {
                str(game[f"{side}Team"]["teamId"]): f"{game[f'{side}Team']['teamCity']} {game[f'{side}Team']['teamName']}"
                for side in sides
            },
            # The same channel can be listed twice, as TV and as streaming.
            "national": list(
                dict.fromkeys(channel["broadcasterDisplay"] for kind in NATIONAL_CHANNELS for channel in game["broadcasters"][kind])
            ),
            "local": {
                str(game[f"{side}Team"]["teamId"]): list(
                    dict.fromkeys(
                        channel["broadcasterDisplay"] for kind in LOCAL_CHANNELS for channel in game["broadcasters"][side + kind]
                    )
                )
                for side in sides
            },
        }
        for day in schedule["gameDates"]
        for game in day["games"]
        if game["postponedStatus"] == "N"
        # A later playoff game has no teams until they are decided.
        and game["homeTeam"]["teamId"]
        and game["awayTeam"]["teamId"]
    ]
    return sorted(games, key=lambda game: game["starts"])


def _schedule():
    return _load("schedule", _fetch_schedule)


def schedule_page(day=None):
    """Return one day's games, today's unless another day is given, plus status."""
    schedule, schedule_status = _schedule()
    standings, standings_status = _standings()
    have_pages = {str(row["TeamID"]) for row in standings}

    day = day or date.today()
    game_days = [datetime.strptime(game["date"], GAME_DATE).date() for game in schedule] or [day]
    first, last = min(game_days), max(game_days)
    return {
        "day": day,
        "is_today": day == date.today(),
        "first": first,
        "last": last,
        # From outside the season, these go to its nearest day.
        "previous": min(day - timedelta(days=1), last) if day > first else None,
        "next": max(day + timedelta(days=1), first) if day < last else None,
        "games": [_summary(game, have_pages) for game in schedule if game["date"] == day.strftime(GAME_DATE)],
    }, _combine(schedule_status, standings_status)


def _summary(game, have_pages):
    """What the schedule shows of a game, and the top of the game's own page: who, when, the score,
    and where to watch it. `have_pages` are the ids of the teams with a page."""
    return {
        "id": game["id"],
        "day": datetime.strptime(game["date"], GAME_DATE).date(),
        "starts": datetime.fromisoformat(game["starts"]).astimezone() if game["time_known"] else None,
        "started": game["status"] != NOT_STARTED,
        "finished": game["status"] == FINISHED,
        "result": game["result"],
        "label": game["label"],
        "national": game["national"],
        "league_pass": all(channel in ALSO_ON_LEAGUE_PASS for channel in game["national"]),
        "teams": [
            {
                "id": team_id,
                "name": name,
                # Without the city. A visiting team from abroad isn't in the list.
                "nickname": (team_names.find_team_name_by_id(int(team_id)) or {"nickname": name})["nickname"],
                "score": game["scores"][team_id],
                "won": game["status"] == FINISHED and game["scores"][team_id] == max(game["scores"].values()),
                "has_page": team_id in have_pages,
                "local": game["local"][team_id],
            }
            for team_id, name in reversed(game["teams"].items())  # The visitors come first.
        ],
    }


def game_page(game_id):
    """Return a game this season: where to watch it, and its box score once it has started, or
    before then a preview of the two teams. Plus status.

    Returns None if there is no such game.
    """
    schedule, schedule_status = _schedule()
    game = next((game for game in schedule if game["id"] == game_id), None)
    if not game:
        return None
    standings, standings_status = _standings()
    have_pages = {str(row["TeamID"]) for row in standings}
    statuses = [schedule_status, standings_status]
    page = _summary(game, have_pages) | {
        "arena": game["arena"],
        "box_score": None,
        # The teams' other games against each other this season.
        "meetings": [
            _summary(other, have_pages)
            for other in schedule
            if other["teams"].keys() == game["teams"].keys() and other["id"] != game_id
        ],
    }
    team_ids = [team["id"] for team in page["teams"]]
    page["colors"] = team_colors.of_game(*map(int, team_ids))
    page |= _game_predictions(page)

    # The schedule can be a few minutes behind, so a game past its tip-off time may have started.
    tipped_off = page["starts"] and page["starts"] <= datetime.now().astimezone()
    if page["started"] or tipped_off:
        try:
            box_score, status = _game_box_score(game)
            page["box_score"] = {
                "status": box_score["status"],
                "finished": box_score["finished"],
                "teams": [
                    _box_score_team(box_score["teams"][team_id], team_id, game, box_score["teams"][other_id])
                    for team_id, other_id in zip(team_ids, reversed(team_ids))
                ],
                "team_stats": _side_by_side(
                    [_team_game_stats(box_score["teams"][team_id]["statistics"]) for team_id in team_ids]
                ),
            }
            statuses.append(status)
        except StatsUnavailable:
            pass  # Not out yet, or NBA.com isn't answering: the page shows the preview.

    if not page["box_score"]:
        averages, averages_status = _team_averages()
        averages = {str(team["id"]): team["stats"] for team in averages}
        page["averages"] = (
            _side_by_side([averages[team_id] for team_id in team_ids], averages.values()) if set(team_ids) <= averages.keys() else []
        )
        statuses.append(averages_status)
        page["out"] = []
        for team_id in team_ids:
            players, status = _next_game_players(int(team_id), game)
            page["out"].append(players[1] if players else None)  # None until the team reports.
            statuses.append(status)
    return page, _combine(*filter(None, statuses))


def _coming_predictions():
    """What loads the predictions of each of the coming days."""
    today = datetime.now().date()
    return [partial(_predictions, today + timedelta(days=days)) for days in range(PREDICTED_DAYS)]


def _predictions(day):
    """What is expected of a day's games, as {home team: what predictions.fetch describes}, plus status."""
    changing = day < datetime.now().date() + timedelta(days=CHANGING_PREDICTED_DAYS)
    return _load(
        _predictions_name(day),
        partial(_fetch_predictions, day),
        refresh_after=REFRESH_AFTER_SECONDS if changing else SAVE_AGAIN_AFTER_SECONDS,
    )


def _predictions_name(day):
    return f"predictions_{day}"


def _fetch_predictions(day):
    """ESPN drops its prediction once a game starts, so what was last saved before then is kept."""
    saved = _saved(_predictions_name(day))
    games = dict(saved["rows"]) if saved else {}
    for team, newest in predictions.fetch(day, NBA_TIMEOUT_SECONDS).items():
        games[team] = games.get(team, {}) | newest
    return games


def _fetch_estimated_spreads():
    minutes, score = (GAME_STATS.index(name) for name in ("minutes", "game_score"))
    played = []
    for game, sides in _finished_games():
        home, away = game["scores"].values()
        teams = [{str(id): (numbers[minutes], numbers[score]) for id, numbers in players.items()} for _, players in sides]
        played.append((home - away, *teams))

    before = _seasons(FIRST_TABLE)[1]
    scores, _ = _games(before)
    past = {
        str(row["id"]): (row["stats"]["Games"], row["stats"]["MIN"], scores[str(row["id"])]["box_score"])
        for row in _averages(before)[0]
        if str(row["id"]) in scores
    }

    back = {_name_key(name): day for name, day in predictions.fetch_returns(NBA_TIMEOUT_SECONDS).items()}
    rosters = {}
    for id, player in _players()[0].items():
        rosters.setdefault(str(player["team_id"]), {})[id] = back.get(_name_key(player["name"]), date.min)
    coming = {
        game["id"]: [
            [id for id, returns in rosters.get(team, {}).items() if returns <= datetime.strptime(game["date"], GAME_DATE).date()]
            for team in game["teams"]
        ]
        for game in _schedule()[0]
        if game["status"] != FINISHED
    }
    return estimates.spreads(played, past, coming)


def _estimated_spreads():
    """A rough spread for every game to come, as {game id: spread}, plus status. For when the odds aren't out yet.

    Counts who is expected to be back from an injury by then. Worked out once a day."""
    return _load("estimates", _fetch_estimated_spreads, refresh_after=SAVE_AGAIN_AFTER_SECONDS)


def _expected(game):
    """What was expected of a game before it, as predictions.fetch describes. Empty when there is nothing.

    How old it is isn't told, because the page's status is about NBA.com.
    """
    today = datetime.now().date()
    try:
        if game["day"] < today:  # Can't be asked for any more.
            saved = _saved(_predictions_name(game["day"]))
            games = saved["rows"] if saved else {}
        elif game["day"] < today + timedelta(days=PREDICTED_DAYS):
            games, _ = _predictions(game["day"])
        else:
            games = {}
    except StatsUnavailable:
        games = {}
    return games.get(game["teams"][1]["name"], {})


def _game_predictions(game):
    """What was expected of a game before it: each source's chance to win for the two teams, and what else the betting
    odds say, both as rows to compare. Empty when there is nothing."""
    expected = _expected(game)
    chances = {source: round(expected[source]) for source in ("ESPN", "Betting odds") if source in expected}
    # Each as the visitors' and the home team's.
    odds = {}
    if "spread" in expected and "total" in expected:
        odds["Expected score"] = [f"{(expected['total'] + side * expected['spread']) / 2:g}" for side in (1, -1)]
    for label, name in (("Spread", "spread"), ("Opening spread", "first_spread")):
        if name in expected:
            odds[label] = [f"{side * expected[name] + 0:+g}" for side in (-1, 1)]  # Adding 0 turns -0 into 0.
    if "moneylines" in expected:
        odds["Moneyline"] = [f"{moneyline:+g}" for moneyline in reversed(expected["moneylines"])]
    return {
        "predictions": _side_by_side(
            [
                {source: f"{100 - chance}%" for source, chance in chances.items()},
                {source: f"{chance}%" for source, chance in chances.items()},
            ]
        ),
        "odds": _side_by_side([{label: values[side] for label, values in odds.items()} for side in (0, 1)]),
        "total": expected.get("total"),
        "first_total": expected.get("first_total"),
    }


def _box_score_team(team, team_id, game, opponent):
    """One team's part of a box score: its score by quarter, the players who played, the team's
    totals, and who didn't play and why."""
    available, out = _last_game_players(int(team_id), game)[0]
    # How often the other team had the ball per minute of the game.
    minutes = _team_minutes(team)
    defended = _possessions(opponent["statistics"]) / minutes if minutes else 0
    notes = {player["id"]: player["note"] for player in available + out if "note" in player}
    return {
        # After the 4th quarter come overtimes: OT, 2OT and so on.
        "periods": {
            f"Q{row['period']}" if row["period"] <= 4 else "OT" if row["period"] == 5 else f"{row['period'] - 4}OT": row["score"]
            for row in team["periods"]
        },
        "players": [
            _player(player["personId"], player["name"], player["jerseyNum"])
            | {"starter": player["starter"] == "1", "stats": _game_stats(_box_score_row(player["statistics"], defended))}
            for player in team["players"]
            if player["played"] == "1"
        ],
        "totals": _game_stats(_box_score_row(team["statistics"], defended)),
        "did_not_play": [
            _player(player["personId"], player["name"], player["jerseyNum"])
            | {"note": notes[player["personId"]].removeprefix("Didn't play: ")}
            for player in team["players"]
            if player["played"] != "1" and player["personId"] in notes
        ],
    }


def _team_minutes(team):
    """How long a game in a box score lasted so far. A team's minutes count each of its five players on the floor."""
    return int(re.match(r"PT(\d+)M", team["statistics"]["minutes"])[1]) / 5


def _box_score_row(stats, defended):
    """A player's or team's numbers in a game's box score, named as in NBA.com's game logs, for
    _game_stats. `defended` is how often the other team had the ball per minute of the game."""
    minutes, seconds = re.fullmatch(r"PT(\d+)M(\d+)\.\d+S", stats["minutes"]).groups()
    played = int(minutes) + int(seconds) / 60
    # A team is on the floor the whole game, five players at a time, and allows the other team's score.
    allowed, on_floor = (
        (stats["minus"], played * PLAYER_POSSESSIONS) if "minus" in stats else (stats["pointsAgainst"], int(minutes) / 5)
    )
    return {
        "PTS": stats["points"],
        # A team's total also counts balls that went out of bounds, which NBA.com leaves out everywhere else.
        "REB": stats.get("reboundsPersonal", stats["reboundsTotal"]),
        "AST": stats["assists"],
        "STL": stats["steals"],
        "BLK": stats["blocks"],
        # A team also has turnovers that are no player's, such as a shot-clock violation.
        "TOV": stats.get("turnoversTotal", stats["turnovers"]),
        # A team's is the score's margin.
        "PLUS_MINUS": stats["plusMinusPoints"] if "plusMinusPoints" in stats else stats["points"] - stats["pointsAgainst"],
        "MIN": played,
        "MIN_SEC": f"{int(minutes)}:{seconds}",
        "FGM": stats["fieldGoalsMade"],
        "FGA": stats["fieldGoalsAttempted"],
        "FG3M": stats["threePointersMade"],
        "FG3A": stats["threePointersAttempted"],
        "FTM": stats["freeThrowsMade"],
        "FTA": stats["freeThrowsAttempted"],
        "FG_PCT": stats["fieldGoalsPercentage"],
        "FG3_PCT": stats["threePointersPercentage"],
        "FT_PCT": stats["freeThrowsPercentage"],
        "PF": stats["foulsPersonal"],
        "OREB": stats["reboundsOffensive"],
        "DREB": stats["reboundsDefensive"],
        "DEF_RATING": 100 * allowed / (on_floor * defended) if on_floor and defended else None,
    }


def _possessions(stats):
    """About how often a team had the ball in a game: its shots, trips to the line and turnovers, less the
    misses it got back. Only some of the rebounds that no player got follow a miss that counts here: with this
    share of them, a season's games add up to NBA.com's own ratings."""
    return (
        stats["fieldGoalsAttempted"]
        + 0.44 * stats["freeThrowsAttempted"]
        - stats["reboundsOffensive"]
        - 0.3 * stats["reboundsTeamOffensive"]
        + stats["turnoversTotal"]
    )


def _team_game_stats(stats):
    """A team's stats in one game, beyond its players' box score, labelled and in the order the
    page shows them."""
    return {
        "REB": stats["reboundsPersonal"],
        "AST": stats["assists"],
        "STL": stats["steals"],
        "BLK": stats["blocks"],
        "TOV": stats["turnoversTotal"],
        **_shooting_stats(_box_score_row(stats, defended=None), decimals=0),
        "Offensive REB": stats["reboundsOffensive"],
        "Points in the paint": stats["pointsInThePaint"],
        "Second-chance points": stats["pointsSecondChance"],
        "Fast-break points": stats["pointsFastBreak"],
        "Points off turnovers": stats["pointsFromTurnovers"],
        "Bench points": stats["benchPoints"],
        "Biggest lead": stats["biggestLead"],
    }


def _side_by_side(teams, league=()):
    """Two teams' stats as rows of {label, both values, which of them is better, share}, to compare.

    `better` is 0 or 1, or None when they are level or a value is missing. `share` is how much of a bar the first
    team gets, in percent, and the better team always gets more: also with fewer turnovers. With the stats of the whole
    `league`, it shows how far apart the two are for that stat, where the league's best against its worst fills the
    bar. Without, they share it by their numbers. It is None when a value is missing, or below 0 and so can't be shared.
    """
    rows = []
    for label in teams[0]:
        values = [team[label] for team in teams]
        numbers = [_number(label, value) for value in values]
        better = share = None
        if None not in numbers:
            first, second = numbers
            if first != second:
                better = numbers.index((min if label in LOWER_IS_BETTER else max)(numbers))
            if league:
                everyone = [number for team in league if (number := _number(label, team[label])) is not None]
                share = 50 + 50 * (first - second) / ((max(everyone) - min(everyone)) or 1)
            elif min(numbers) >= 0:
                share = 100 * first / ((first + second) or 1) if any(numbers) else 50
            if share is not None and label in LOWER_IS_BETTER:
                share = 100 - share
        rows.append({"label": label, "values": values, "better": better, "share": share})
    return rows


def _team_games(team_id):
    """A team's games this season, oldest first, plus status."""
    schedule, status = _schedule()
    return [game for game in schedule if str(team_id) in game["teams"]], status


def _fetch_box_score(game_id):
    """The box score of a game that has started: how it stands, and each team's quarters, totals
    and everyone listed to play, as {team id: those}."""
    game = boxscore.BoxScore(game_id, timeout=NBA_TIMEOUT_SECONDS).get_dict()["game"]
    return {
        "status": game["gameStatusText"].strip(),  # Such as "Q3 5:21", "Half" or "Final".
        "finished": game["gameStatus"] == FINISHED,
        "teams": {
            str(game[side]["teamId"]): {key: game[side][key] for key in ("periods", "statistics", "players")}
            for side in ("homeTeam", "awayTeam")
        },
    }


def _game_box_score(game):
    """A game's box score, plus status. While the game is on, it is kept up to the minute."""
    finished = game["status"] == FINISHED
    return _load(
        _box_score_name(game),
        lambda: _fetch_box_score(game["id"]),
        refresh_after=NEVER if finished else LIVE_REFRESH_SECONDS,
    )


def _box_score_name(game):
    """A box score is saved for good once its game is over."""
    return f"game_{game['id']}" + ("_final" if game["status"] == FINISHED else "")


def _fetch_players():
    """Who every player in the league is, as {player id: details}, named as in _fetch_player."""
    index = playerindex.PlayerIndex(timeout=NBA_TIMEOUT_SECONDS)
    return {
        str(row["PERSON_ID"]): {
            "id": row["PERSON_ID"],
            "name": f"{row['PLAYER_FIRST_NAME']} {row['PLAYER_LAST_NAME']}".strip(),
            "number": row["JERSEY_NUMBER"],
            "position": "-".join(POSITIONS[letter] for letter in row["POSITION"] or "" if letter in POSITIONS),
            "team_id": row["TEAM_ID"],
            "team": " ".join(filter(None, (row["TEAM_CITY"], row["TEAM_NAME"]))),
            "height": row["HEIGHT"],
            "weight": row["WEIGHT"],
            "country": row["COUNTRY"],
            "before_nba": row["COLLEGE"],
            "draft": [str(row[f"DRAFT_{part}"] or "Undrafted") for part in ("YEAR", "ROUND", "NUMBER")],
            "first_season": row["FROM_YEAR"] or Season.default,  # Such as "2003".
        }
        for row in _rows(index.player_index)
    }


def _player_list():
    return _load("league_players", _fetch_players)


def _rosters():
    return _load("rosters", lambda: rosters.fetch(NBA_TIMEOUT_SECONDS))


def _players():
    """Who every player in the league is, on the team they were last traded to, plus status.

    NBA.com is quick to list who was signed or cut, but a trade only once it is official. So ESPN says which team
    a player is on, and NBA.com whether they are on one. An old copy from ESPN would undo newer trades.
    """
    players, status = _player_list()
    try:
        teams, teams_status = _rosters()
    except StatsUnavailable:
        return players, status
    if status["updated"] - teams_status["updated"] > timedelta(seconds=SAVE_AGAIN_AFTER_SECONDS):
        return players, status
    ids = {player["team"]: player["team_id"] for player in players.values()}
    now_on = {_name_key(name): (team, number) for team, roster in teams.items() if team in ids for name, number in roster.items()}
    moved = {}
    for id, player in players.items():
        team, number = now_on.get(_name_key(player["name"]), (player["team"], None))
        if player["team_id"] and team != player["team"]:
            moved[id] = player | {"team_id": ids[team], "team": team, "number": number}
    return players | moved, _combine(status, teams_status)


def team_page(team_id):
    """Return who can play and who is out for a team's next game, most LINEUP_STATS first, plus status.

    Uses the last game instead until the NBA's injury report covers the next one.
    Returns None if there is no such team.
    """
    games, schedule_status = _team_games(team_id)
    if not games:
        return None

    next_game = next((game for game in games if game["status"] == NOT_STARTED), None)
    last_game = next((game for game in reversed(games) if game["status"] != NOT_STARTED), None)

    averages, averages_status = _averages()
    impact = {row["id"]: sum(_number(stat, row["stats"][stat]) or 0 for stat in LINEUP_STATS) for row in averages}
    statuses = [schedule_status, averages_status]
    players = None
    if next_game:
        players, status = _next_game_players(team_id, next_game)
        statuses.append(status)
    game = next_game if players else last_game
    if not players and last_game:
        players, status = _last_game_players(team_id, last_game)
        statuses.append(status)
        if last_game["status"] == FINISHED:
            players, status = _since_last_game(team_id, players)
            statuses.append(status)

    def by_impact(player):
        return impact.get(player["id"], -math.inf)  # Those who haven't played this season come last.

    available, out = (sorted(group, key=by_impact, reverse=True) for group in players or ([], []))
    return {
        "id": team_id,
        "name": games[-1]["teams"][str(team_id)],
        "next_game": _describe_game(team_id, next_game),
        "last_game": _describe_game(team_id, last_game),
        "showing_next_game": game is next_game,
        "available": available,
        "out": out,
    }, _combine(*filter(None, statuses))


def _fetch_team_seasons(team_id):
    """A team's averages for every season it has played, oldest first, and for all of them together."""
    history = teamyearbyyearstats.TeamYearByYearStats(
        team_id, per_mode_simple="PerGame", timeout=NBA_TIMEOUT_SECONDS
    )
    seasons = [row for row in _rows(history.team_stats) if row["GP"]]
    return {
        "seasons": [
            {
                "season": row["YEAR"],
                "team": f"{row['TEAM_CITY']} {row['TEAM_NAME']}",
                "stats": _team_stats([row]),
            }
            for row in seasons
        ],
        "all_time": _team_stats(seasons),
    }


def _team_seasons(team_id, refresh_after=REFRESH_AFTER_SECONDS):
    return _load(f"team_seasons_{team_id}", lambda: _fetch_team_seasons(team_id), refresh_after)


def _fetch_team_plus_minus(team_id):
    """A team's average +/- for every season NBA.com has it for, and for all of them together.

    NBA.com's team history leaves it out, so this comes from the team's games.
    """
    games = leaguegamefinder.LeagueGameFinder(
        team_id_nullable=team_id, season_type_nullable="Regular Season", timeout=NBA_TIMEOUT_SECONDS
    )
    tracked = [game for game in _rows(games.league_game_finder_results) if game["PLUS_MINUS"] is not None]
    tracked.sort(key=lambda game: game["SEASON_ID"])

    def average(games):
        return _plus_minus(sum(game["PLUS_MINUS"] for game in games) / len(games) if games else None)

    return {
        "seasons": {
            # Season 2026-27 has the id 22026.
            f"{season_id[1:]}-{(int(season_id[1:]) + 1) % 100:02}": average(list(games))
            for season_id, games in groupby(tracked, key=lambda game: game["SEASON_ID"])
        },
        "all_time": average(tracked),
    }


def _team_plus_minus(team_id, refresh_after=REFRESH_AFTER_SECONDS):
    return _load(f"team_plus_minus_{team_id}", lambda: _fetch_team_plus_minus(team_id), refresh_after)


def _fetch_team_averages(season):
    """Every team's averages in a season, and how many points it scored and allowed per 100 possessions."""
    averages = _joined(
        lambda measure: leaguedashteamstats.LeagueDashTeamStats(
            **_asked(season), measure_type_detailed_defense=measure, per_mode_detailed="PerGame", timeout=NBA_TIMEOUT_SECONDS
        ).league_dash_team_stats,
        lambda row: row["TEAM_ID"],
    )
    return [
        {
            "id": row["TEAM_ID"],
            "name": row["TEAM_NAME"],
            "stats": _team_stats([row | {"WINS": row["W"], "LOSSES": row["L"]}])
            | _defense_stats(row)
            | {"+/-": _plus_minus(row["PLUS_MINUS"])},
            "ratings": {"Offense": row.get("OFF_RATING"), "Defense": row.get("DEF_RATING")},
        }
        for row in averages
    ]


def _fetch_early_team_playoffs(season):
    """Every team's averages in the playoffs of a season before FIRST_TABLE. NBA.com's team histories only have the
    regular seasons, so these come from the games."""
    logs = leaguegamelog.LeagueGameLog(**_asked(season), player_or_team_abbreviation="T", timeout=NBA_TIMEOUT_SECONDS)
    teams = {}
    for game in _rows(logs.league_game_log):
        teams.setdefault(game["TEAM_ID"], []).append(game)
    return [
        {"id": id, "name": games[-1]["TEAM_NAME"], "stats": _averaged_team([_graph_numbers(_game_stats(game)) for game in games])}
        for id, games in teams.items()
    ]


def _team_averages(season=Season.default):
    if season in LAST_GAMES:
        return _last_averages("teams", season)
    if season == CAREER:
        averages, status = _team_averages()
        return [
            {"id": team["id"], "name": team["name"], "stats": history["all_time"] | {"+/-": plus_minus["all_time"]}}
            for team in averages
            for history, plus_minus in [(_team_seasons(team["id"], NEVER)[0], _team_plus_minus(team["id"], NEVER)[0])]
        ], status
    if season >= FIRST_TABLE:
        return _load_season("team_table", _fetch_team_averages, season)
    if season.endswith(PLAYOFFS):
        return _load_season("early_team_table", _fetch_early_team_playoffs, season)

    standings, _ = _standings()
    team_ids = [row["TeamID"] for row in standings]
    if season <= LAST_FOLDED_TEAM:
        team_ids += FOLDED_TEAMS
    # These seasons can't change any more, so any saved copy will do.
    with ThreadPoolExecutor(REQUESTS_AT_ONCE) as loading:
        histories = list(loading.map(lambda team_id: _team_seasons(team_id, NEVER), team_ids))
    averages = [
        {"id": team_id, "name": row["team"], "stats": row["stats"]}
        for team_id, (history, _) in zip(team_ids, histories)
        for row in history["seasons"]
        if row["season"] == season
    ]
    return averages, _combine(*(status for _, status in histories))


# Where each kind's other tables come from: (what they are saved as, the tables, how to ask for one, the column with
# the id).
DETAILS = {
    "players": ("player_details", PLAYER_TABLES, leaguedashplayerstats.LeagueDashPlayerStats, "PLAYER_ID"),
    "teams": ("team_details", TEAM_TABLES, leaguedashteamstats.LeagueDashTeamStats, "TEAM_ID"),
}


def _fetch_details(kind, season):
    """The numbers of all "players" or "teams" from their other tables in a season, as {id: {name: number}}.
    Shares are out of 100."""
    _, tables, ask, id_column = DETAILS[kind]
    details = {}
    for table, last_games, columns in tables:
        answer = ask(
            **_asked(season),
            measure_type_detailed_defense=table,
            last_n_games=last_games,
            per_mode_detailed="PerGame",
            timeout=NBA_TIMEOUT_SECONDS,
        )
        for row in _rows(answer.data_sets[0]):
            details.setdefault(str(row[id_column]), {}).update(
                {
                    name: round(row[column] * 100, 1)
                    if row[column] is not None and ("PCT" in column or column.endswith("_RATE"))
                    else row[column]
                    for name, column in columns.items()
                }
            )
    return details


def _details(kind, season=Season.default):
    return _load_season(DETAILS[kind][0], partial(_fetch_details, kind), season)


def _share_won(record):
    """How much of a record such as "10-5" is wins, out of 100."""
    wins, losses = map(int, record.split("-"))
    return round(wins / (wins + losses) * 100, 1) if wins + losses else None


def team_stats_page(team_id):
    """Return a team's averages for every season, its whole history and its last games, with its places in the league,
    plus status.

    Returns None if there is no such team.
    """
    games, schedule_status = _team_games(team_id)
    if not games:
        return None

    with ThreadPoolExecutor() as loading:  # Both at once, so a first visit waits half as long.
        history = loading.submit(_team_seasons, team_id)
        plus_minus = loading.submit(_team_plus_minus, team_id)
    history, history_status = history.result()
    plus_minus, plus_minus_status = plus_minus.result()
    seasons = [
        row | {"stats": row["stats"] | {"+/-": plus_minus["seasons"].get(row["season"], NO_RECORD)}}
        for row in history["seasons"]
    ]
    all_time = history["all_time"] | {"+/-": plus_minus["all_time"]}
    return {
        "id": team_id,
        "name": games[-1]["teams"][str(team_id)],
        **_by_span("teams", team_id, seasons, [all_time]),
    }, _combine(schedule_status, history_status, plus_minus_status)


def team_schedule_page(team_id):
    """Return a team's games this season: those played, newest first, and those to come, plus status.

    Each is as on the schedule, but the team itself always comes first in `teams`, and `home` is whether it is at home.
    `margin` is how much it won by, or is expected to: below 0 when it loses. That comes from the betting odds, or until
    they are out, is `estimated`. It is None when nothing is known. `share` is how much of a bar the team gets, in percent.
    `colors` are the team's own, and one for all its opponents. `record` is the team's wins and losses so far, and
    `projected` those it should end the regular season with: the chances to win each game to come, added up. That is
    None when there are none to come, or nothing is known about one.

    Returns None if there is no such team.
    """
    games, schedule_status = _team_games(team_id)
    if not games:
        return None

    standings, standings_status = _standings()
    have_pages = {str(row["TeamID"]) for row in standings}
    try:
        estimated, _ = _estimated_spreads()
    except StatsUnavailable:
        estimated = {}
    played, coming = [], []
    for game in games:
        row = _summary(game, have_pages)
        ours, opponent = teams = sorted(row["teams"], key=lambda team: team["id"] != str(team_id))
        at_home = ours is row["teams"][1]
        odds = {} if row["finished"] else _expected(row)
        if row["finished"]:
            margin = ours["score"] - opponent["score"]
        else:
            spread = odds.get("spread", estimated.get(game["id"]))
            margin = None if spread is None else -spread if at_home else spread
        row |= {
            "teams": teams,
            "home": at_home,
            "margin": margin,
            "estimated": "spread" not in odds,
            "share": None if margin is None else min(max(50 + 50 * margin / FULL_BAR_MARGIN, 0), 100),
        }
        (played if row["finished"] else coming).append(row)

    # Only these count for the standings.
    results, margins = (
        [game["margin"] for game in games if game["id"].startswith(REGULAR_SEASON_GAMES)] for games in (played, coming)
    )
    wins = sum(margin > 0 for margin in results)
    projected = None
    if margins and None not in margins:
        final_wins = wins + round(sum(map(estimates.win_chance, margins)))
        projected = final_wins, len(results) + len(margins) - final_wins
    return {
        "id": team_id,
        "name": games[-1]["teams"][str(team_id)],
        "played": played[::-1],
        "coming": coming,
        "record": (wins, len(results) - wins),
        "projected": projected,
        "colors": team_colors.of_schedule(team_id),
    }, _combine(schedule_status, standings_status)


def team_salaries_page(team_id):
    """Return this season's salaries of a team's players, biggest first, and the league's limits, plus status.

    `rest` is what the team pays on top of those. Returns None if there is no such team.
    """
    games, schedule_status = _team_games(team_id)
    if not games:
        return None

    sheets, sheets_status = _cap_sheets()
    team = sheets["teams"][str(team_id)]
    paid = [player | {"salary": player["years"][0]["salary"]} for player in team["players"] if player["years"]]
    return team | {
        "id": team_id,
        "name": games[-1]["teams"][str(team_id)],
        "paid": sorted(paid, key=lambda player: player["salary"], reverse=True),
        "two_way": [player for player in team["players"] if player["two_way"]],
        "rest": max(team["payroll"] - team["active"], 0),
        "limits": sheets["limits"],
    }, _combine(schedule_status, sheets_status)


def _describe_game(team_id, game):
    if not game:
        return None
    return {
        "id": game["id"],
        "opponent": next(name for id, name in game["teams"].items() if id != str(team_id)),
        "starts": datetime.fromisoformat(game["starts"]).astimezone(),
        "finished": game["status"] == FINISHED,
    }


def _newest_injury_report():
    now = datetime.now().astimezone()
    return _load("injury_report", lambda: injury_report.fetch(now, NBA_TIMEOUT_SECONDS))


def _injury_report(team_id, game):
    """Return a team's injury report for a game as {name key: row}, plus status.

    Uses the newest report, or for a game that has started, the one out at tip-off.
    The result is empty if the team reported that nobody is hurt, and None if it hasn't reported
    or the report can't be reached.
    """
    try:
        if game["status"] == NOT_STARTED:
            report, status = _newest_injury_report()
        else:
            tip_off = datetime.fromisoformat(game["starts"])
            report, status = _load(
                f"injury_report_{game['id']}",
                lambda: injury_report.fetch(tip_off, NBA_TIMEOUT_SECONDS),
                refresh_after=NEVER,
            )
    except StatsUnavailable:
        return None, None

    # A team that hasn't reported has a row without a player. One with nobody to list has no row,
    # so its opponent's rows are what shows that the report covers the game.
    rows = [
        row
        for row in report
        if row["date"] == game["date"] and row["team"] in game["teams"].values()
    ]
    listed = [row for row in rows if row["team"] == game["teams"][str(team_id)]]
    if not rows or not all(row["player"] for row in listed):
        return None, status
    return {_name_key(row["player"]): row for row in listed}, status


def _next_game_players(team_id, game):
    """Split the roster into (available, out), or None if the team hasn't reported yet. Plus status."""
    listed, status = _injury_report(team_id, game)
    if listed is None:
        return None, status

    # Someone who was just traded is still on their old team's report until the trade is official.
    elsewhere = {
        _name_key(row["player"]): {"status": "Out", "reason": "Just traded, not with the team yet"}
        for row in _newest_injury_report()[0]
        if row["player"] and row["team"] != game["teams"][str(team_id)]
    }
    players, players_status = _players()
    roster = [player for player in players.values() if player["team_id"] == team_id]
    available, out = [], []
    for player in roster:
        row = (elsewhere | listed).get(_name_key(player["name"]), {"status": "Available"})
        shown = _player(player["id"], player["name"], player["number"])
        if row["status"] == "Out":
            out.append(shown | {"note": _reason(row["reason"])})
        elif row["status"] == "Available":
            available.append(shown)
        else:
            available.append(shown | {"note": f"{row['status']}: {_reason(row['reason'])}"})
    return (available, out), _combine(status, players_status)


def _last_game_players(team_id, game):
    """Split everyone listed for a game into (available, out), plus status."""
    finished = game["status"] == FINISHED
    box_score, status = _game_box_score(game)
    available, out = [], []
    for player in box_score["teams"][str(team_id)]["players"]:
        shown = _player(player["personId"], player["name"], player["jerseyNum"])
        why = player.get("notPlayingReason")
        if why or player["status"] == "INACTIVE":
            code = (why or "").partition("_")[2]
            reason = player.get("notPlayingDescription") or REASONS.get(code)
            if not reason:
                listed, _ = _injury_report(team_id, game)
                reason = (listed or {}).get(_name_key(player["name"]), {}).get("reason", "")
            out.append(shown | {"note": _reason(reason)})
        elif player["played"] == "0" and finished:
            available.append(shown | {"note": "Didn't play: Coach's decision"})
        else:
            available.append(shown)
    return (available, out), None if finished else status


def _since_last_game(team_id, players):
    """Bring the (available, out) of a team's last game up to date with who left and who joined, plus status."""
    current, status = _players()
    roster = {player["id"]: player for player in current.values() if player["team_id"] == team_id}
    available, out = ([player for player in group if player["id"] in roster] for group in players)
    listed = {player["id"] for player in available + out}
    joined = [
        _player(id, player["name"], player["number"]) | {"note": "Joined after this game"}
        for id, player in roster.items()
        if id not in listed
    ]
    return (available, out + joined), status


def _fetch_player(player_id):
    """Who a player is, and their averages for every season, oldest first, and for their whole career.

    None if there is no such player.
    """
    with ThreadPoolExecutor() as loading:  # All at once, so a first visit waits a third as long.
        info = loading.submit(commonplayerinfo.CommonPlayerInfo, player_id, timeout=NBA_TIMEOUT_SECONDS)
        career = loading.submit(
            playercareerstats.PlayerCareerStats,
            player_id,
            per_mode36="PerGame",
            timeout=NBA_TIMEOUT_SECONDS,
        )
        years = loading.submit(
            _joined,
            lambda measure: playerdashboardbyyearoveryear.PlayerDashboardByYearOverYear(
                player_id, measure_type_detailed=measure, per_mode_detailed="PerGame", timeout=NBA_TIMEOUT_SECONDS
            ).by_year_player_dashboard,
            lambda row: (row["GROUP_VALUE"], row["TEAM_ABBREVIATION"]),
        )
    info = _rows(info.result().common_player_info)
    if not info:
        return None
    info = info[0]
    career = career.result()
    seasons = _rows(career.season_totals_regular_season)
    totals = _rows(career.career_totals_regular_season)
    if seasons:
        # A rating per 100 possessions counts by the minutes played, the rest by the games.
        for column in ("PLUS_MINUS", *(column for _, column in DEFENSE_STATS.values())):
            weight = (lambda row: row["GP"] * (row["MIN"] or 0)) if column.endswith("RATING") else (lambda row: row["GP"])
            _add_from_years(years.result(), column, seasons, totals, weight)
    # A retired player keeps the last team they played for.
    active = info["ROSTERSTATUS"] == "Active"
    return {
        "name": info["DISPLAY_FIRST_LAST"],
        "number": info["JERSEY"] if active else None,
        "position": info["POSITION"] or "",
        "team_id": info["TEAM_ID"] if active else None,
        "team": " ".join(filter(None, (info["TEAM_CITY"], info["TEAM_NAME"]))) if active else "",
        "born": (info["BIRTHDATE"] or "")[:10],
        "height": info["HEIGHT"],
        "weight": info["WEIGHT"],
        "country": info["COUNTRY"],
        "before_nba": info["SCHOOL"] or info["LAST_AFFILIATION"],
        # "Undrafted" in every part when nobody picked them.
        "draft": [info["DRAFT_YEAR"], info["DRAFT_ROUND"], info["DRAFT_NUMBER"]],
        "seasons": [
            {
                "season": row["SEASON_ID"],
                # A player who changed teams mid-season has a row per team, then a total.
                "team": "Total" if row["TEAM_ABBREVIATION"] == "TOT" else row["TEAM_ABBREVIATION"],
                "stats": _average_stats(row),
            }
            for row in seasons
        ],
        "career": [_average_stats(row) for row in totals],
    }


def _player_details(player_id):
    """Who a player is and their averages, as _fetch_player gives them.

    A copy up to a day old will do, because this season's averages come from the league's table, and their team
    from the league's list of players.
    """
    try:
        player = _load(f"player_{player_id}", partial(_fetch_player, player_id), SAVE_AGAIN_AFTER_SECONDS)[0]
    except StatsUnavailable:
        return _player_from_tables(player_id)
    try:
        now = _players()[0].get(str(player_id), {"team_id": None, "team": "", "number": None})
    except StatsUnavailable:
        return player
    return player and player | {name: now[name] for name in ("team_id", "team", "number")}


def _player_from_tables(player_id):
    """What the tables that cover the whole league say about a current player whose own stats can't be reached.

    They lack the date of birth and the career averages, and only have the last team of a season with several.
    """
    player = _players()[0].get(str(player_id))
    if not player:
        raise StatsUnavailable
    return player | {
        "born": "",
        "seasons": [
            {"season": season, "team": row["team"], "stats": row["stats"]}
            for season in reversed(_seasons(player["first_season"]))
            for row in _averages(season)[0]
            if row["id"] == player_id
        ],
        "career": [],
    }


def _cap_sheets():
    """Every team's payroll and contracts, and the league's limits."""
    return _load("payrolls", lambda: cap_sheets.fetch(NBA_TIMEOUT_SECONDS), SAVE_AGAIN_AFTER_SECONDS)


def _contracts():
    """Every player's contract, as {player id: contract}. Empty if they can't be reached."""
    try:
        sheets, _ = _cap_sheets()
    except StatsUnavailable:  # Pages still show everything else.
        return {}
    return {player["id"]: player for team in sheets["teams"].values() for player in team["players"]}


def _add_from_years(years, column, seasons, totals, weight):
    """Fill in a stat of a player's seasons and career that NBA.com keeps in another table, `years`.

    The career's is the average of the seasons', each counting as much as its `weight`, such as its games.
    """
    by_season = {(row["GROUP_VALUE"], row["TEAM_ABBREVIATION"]): row.get(column) for row in years}
    for row in seasons:
        row[column] = by_season.get((row["SEASON_ID"], row["TEAM_ABBREVIATION"]))

    # One row per season: the last one, which is the total when there were several teams.
    whole = {row["SEASON_ID"]: row for row in seasons if row[column] is not None}.values()
    shares = sum(weight(season) for season in whole)
    for row in totals:
        row[column] = sum(season[column] * weight(season) for season in whole) / shares if shares else None


def _fetch_games(season):
    """Each player's last game and average box score in a season, as {player id: both}."""
    logs = _joined(
        lambda measure: playergamelogs.PlayerGameLogs(
            season_nullable=season, measure_type_player_game_logs_nullable=measure, timeout=NBA_TIMEOUT_SECONDS
        ).player_game_logs,
        lambda row: (row["PLAYER_ID"], row["GAME_ID"]),
    )
    played = {}
    for game in logs:
        # Old seasons have the odd row that isn't from any game.
        if game["MIN"] and game["GAME_ID"] and not game["GAME_ID"].startswith(EXHIBITION_GAMES):
            played.setdefault(str(game["PLAYER_ID"]), []).append(game)

    players = {}
    for player_id, games in played.items():
        last = max(games, key=lambda game: game["GAME_DATE"])
        scores = [_box_score(game) for game in games if game["GAME_ID"].startswith(REGULAR_SEASON_GAMES)]
        players[player_id] = {
            "last_game": {
                "date": last["GAME_DATE"],
                "matchup": last["MATCHUP"],
                "won": last["WL"] == "W",
                "stats": _game_stats(last),
            }
        }
        if scores:
            players[player_id]["box_score"] = sum(scores) / len(scores)
    return players


def _games(season=Season.default):
    return _load_season("games", _fetch_games, season)


def _fetch_averages(season):
    """Every player's averages in a season, or in its playoffs."""
    averages = _joined(
        lambda measure: leaguedashplayerstats.LeagueDashPlayerStats(
            **_asked(season), measure_type_detailed_defense=measure, per_mode_detailed="PerGame", timeout=NBA_TIMEOUT_SECONDS
        ).league_dash_player_stats,
        lambda row: row["PLAYER_ID"],
    )
    return [
        {
            "id": row["PLAYER_ID"],
            "name": row["PLAYER_NAME"],
            "team": row["TEAM_ABBREVIATION"],
            "stats": _average_stats(row),
        }
        for row in averages
    ]


def _fetch_early_averages(season):
    """Every player's averages in a season before FIRST_TABLE, or in its playoffs.

    They come from NBA.com's list of scoring leaders, which lacks some players who changed teams. Those are
    found in the list of every player's games, and their averages come from their own careers.
    """
    leaders = leagueleaders.LeagueLeaders(
        **_asked(season), per_mode48="Totals", timeout=NBA_TIMEOUT_SECONDS
    )
    averages = [
        {"id": row["PLAYER_ID"], "name": row["PLAYER"], "team": row["TEAM"], "stats": _average_stats(_per_game(row))}
        for row in _rows(leaders.league_leaders)
    ]
    if not averages:
        return []

    logs = leaguegamelog.LeagueGameLog(
        **_asked(season), player_or_team_abbreviation="P", timeout=NBA_TIMEOUT_SECONDS
    )
    names = {row["PLAYER_ID"]: row["PLAYER_NAME"] for row in _rows(logs.league_game_log)}
    missing = names.keys() - {row["id"] for row in averages}

    def career(player_id):
        career = playercareerstats.PlayerCareerStats(player_id, per_mode36="PerGame", timeout=NBA_TIMEOUT_SECONDS)
        seasons = career.season_totals_post_season if season.endswith(PLAYOFFS) else career.season_totals_regular_season
        return player_id, [row for row in _rows(seasons) if row["SEASON_ID"] == _asked(season)["season"]]

    with ThreadPoolExecutor(REQUESTS_AT_ONCE) as loading:
        for player_id, teams in loading.map(career, missing):
            if teams:  # One row per team, then a total if there were several.
                team = [row["TEAM_ABBREVIATION"] for row in teams if row["TEAM_ABBREVIATION"] != "TOT"][-1]
                stats = _average_stats(teams[-1] | {"PLUS_MINUS": None})
                averages.append({"id": player_id, "name": names[player_id], "team": team, "stats": stats})
    return averages


def _per_game(totals):
    """A player's averages from their totals in a season, as NBA.com rounds them."""
    averages = {"GP": totals["GP"], "PLUS_MINUS": None}
    for name in (*MAIN_STATS, "MIN", "FGM", "FGA", "FG3M", "FG3A", "FTM", "FTA"):
        total = totals[name]
        averages[name] = None if total is None else math.floor(total / totals["GP"] * 10 + 0.5) / 10
    for shot in SHOTS.values():
        averages[f"{shot}_PCT"] = totals[f"{shot}_PCT"] if totals[f"{shot}A"] else None
    return averages


def _averages(season=Season.default):
    if season in LAST_GAMES:
        return _last_averages("players", season)
    if season == CAREER:
        _, status = _averages()
        return _career_averages(_past_changed_at("players"), status["updated"]), status
    if season < FIRST_TABLE:
        return _load_season("early_averages", _fetch_early_averages, season)
    return _load_season("averages", _fetch_averages, season)


def _all_averages(kind, span):
    """The averages of all "players" or "teams" in any span, plus status."""
    return (_averages if kind == "players" else _team_averages)(span)


def _last_averages(kind, span):
    """Everyone's averages over the last games they played this season, plus status."""
    _, status = _all_averages(kind, Season.default)
    return _averages_of_games(kind, LAST_GAMES[span], status["updated"]), status


@lru_cache(2 * len(LAST_GAMES))
def _averages_of_games(kind, count, updated):
    """Everyone's averages over their last `count` games, from the saved box scores. Kept until the season's
    averages are `updated`, which is when there can be a new game."""
    averages, _ = _all_averages(kind, Season.default)
    played = _played_games(kind)
    rows = []
    for row in averages:
        games = [dict(zip(GAME_STATS + TEAM_GAME_STATS, numbers)) for numbers in played.get(row["id"], [])[-count:]]
        if not games:
            continue
        stats = (_averaged if kind == "players" else _averaged_team)(games)
        if kind == "players":
            more = {"game_score": statistics.mean(game["game_score"] for game in games)}
        else:
            more = {"ratings": {"Offense": round(statistics.mean(game["offense"] for game in games), 1), "Defense": float(stats["DRTG"])}}
        rows.append({name: row[name] for name in ("id", "name", "team") if name in row} | {"stats": stats} | more)
    return rows


@lru_cache(1)
def _career_averages(past_changed_at, updated):
    """Everyone's averages over all the seasons they have played.

    NBA.com's own, where the player's page is saved, so that both say the same. Otherwise they are worked out from
    the seasons.
    """
    now = {row["id"]: row for row in _averages()[0]}
    careers = {}
    for season in reversed([Season.default, *_past_seasons("players", past_changed_at)]):
        for row in _averages(season)[0]:
            seasons = careers.setdefault(row["id"], (row, []))[1]
            seasons.append(row)
            careers[row["id"]] = (row, seasons)  # With the last team they played for.
    averages = []
    for id, (row, seasons) in careers.items():
        saved = _saved(f"player_{id}")
        own = _career_to_date(saved["rows"], now.get(id)) if saved and saved["rows"] else None
        averages.append(row | {"stats": own[0] if own else _averaged([_graph_numbers(season["stats"]) for season in seasons])})
    return averages


def _career_to_date(player, latest):
    """A player's career averages, as _fetch_player gives them, with the games since then. Those are in `latest`, their
    row in this season's table, which is refreshed more often."""
    if not player["career"] or not latest:
        return player["career"]
    known = next((row["stats"] for row in reversed(player["seasons"]) if row["season"] == Season.default), None)
    if latest["stats"]["Games"] <= (known["Games"] if known else 0):
        return player["career"]
    parts = [_graph_numbers(stats) for stats in (player["career"][0], latest["stats"], known) if stats]
    if known:  # Its games are in the career already, so they are taken out before the whole season goes in.
        parts[-1]["games"] *= -1
    return [_averaged(parts)]


def _averaged(parts):
    """The averages over several games or seasons, whose numbers are named as in GRAPH_STATS, as _average_stats shows
    them. Each stat is averaged over the parts it is known for."""

    def weight(part):
        return part.get("games") or 1

    def average(name, weight=weight):
        known = [part for part in parts if part.get(name) is not None]
        shares = sum(map(weight, known))
        return sum(part[name] * weight(part) for part in known) / shares if shares else None

    def rounded(name):
        value = average(name)
        return None if value is None else math.floor(value * 10 + 0.5) / 10

    ours = {label: name for name, label in GRAPH_STATS.items()}
    row = {label: rounded(ours[label]) for label in (*MAIN_STATS, "MIN")} | {
        # A rating per 100 possessions counts by the minutes played.
        "DEF_RATING": average("defense", lambda part: weight(part) * (part["minutes"] or 0)),
        "OPP_PTS_PAINT": average("paint_points_allowed"),
        "PLUS_MINUS": average("plus_minus"),
        "GP": round(sum(map(weight, parts))),  # Not "82.0".
    }
    for label, shot in SHOTS.items():
        made, tried, accuracy = (ours[f"{label}{part}"] for part in ("M", "A", "%"))
        share = average(accuracy, lambda part: weight(part) * (part[tried] or 0))
        row |= {f"{shot}M": average(made), f"{shot}A": average(tried), f"{shot}_PCT": None if share is None else share / 100}
    return _average_stats(row)


def _averaged_team(games):
    """A team's averages over several games, as _team_stats shows them."""
    # A team wins the games in which it outscored the other one.
    won = sum(game["plus_minus"] > 0 for game in games)
    return {name: value for name, value in _averaged(games).items() if name not in ("MIN", "Games")} | {"W-L": f"{won}-{len(games) - won}"}


def _box_score(game):
    """One number for a whole box score: the widely used "Game Score" formula.

    It adds up the good (points, rebounds, assists, steals, blocks) and takes away the bad
    (missed shots, fouls, turnovers).
    """
    game = {name: value or 0 for name, value in game.items()}  # Old seasons don't have every stat.
    return (
        game["PTS"]
        + 0.4 * game["FGM"]
        - 0.7 * game["FGA"]
        - 0.4 * (game["FTA"] - game["FTM"])
        + 0.7 * game["OREB"]
        + 0.3 * game["DREB"]
        + game["STL"]
        + 0.7 * game["AST"]
        + 0.7 * game["BLK"]
        - 0.4 * game["PF"]
        - game["TOV"]
    )


def _as_shown(stats):
    """Labelled stats in the order the pages show them, with the REBOUND_SPLIT right after the shooting."""
    if not stats.keys() >= {"FT%", *REBOUND_SPLIT}:
        return stats
    ordered = {}
    for name, value in stats.items():
        if name not in REBOUND_SPLIT:
            ordered[name] = value
        if name == "FT%":
            ordered |= {split: stats[split] for split in REBOUND_SPLIT}
    return ordered


def _main_stats(row):
    return {name: NO_RECORD if row[name] is None else row[name] for name in MAIN_STATS} | _defense_stats(row)


def _defense_stats(row):
    """The DEFENSE_STATS, which only some of NBA.com's tables have."""
    return {label: NO_RECORD if row.get(column) is None else f"{row[column]:.1f}" for label, (_, column) in DEFENSE_STATS.items()}


def _joined(fetch, key):
    """The rows of one of NBA.com's tables about players or teams, with the columns of its other tables that have
    DEFENSE_STATS added.

    `fetch` gets the table of a "measure", such as "Advanced", and `key` says which rows are about the same thing.
    """
    rows = _rows(fetch("Base"))
    for measure in dict.fromkeys(table for table, _ in DEFENSE_STATS.values()):
        others = {key(row): row for row in _rows(fetch(measure))}
        for row in rows:
            row |= {column: value for column, value in others.get(key(row), {}).items() if column not in row}
    return rows


def _plus_minus(average):
    """How much a team outscored its opponent by, per game. For a player, while they were playing."""
    return NO_RECORD if average is None else f"{average:+z.1f}"


def _game_stats(row):
    """One game's box score, labelled and in the order the page shows it.

    Old seasons are missing some stats, and have only whole minutes.
    """
    return _as_shown({
        **_main_stats(row),
        "+/-": NO_RECORD if row["PLUS_MINUS"] is None else f"{row['PLUS_MINUS']:+.0f}",
        "MIN": row.get("MIN_SEC") or f"{row['MIN']:.0f}",
        **_shooting_stats(row, decimals=0),
        "PF": NO_RECORD if row["PF"] is None else row["PF"],
    })


def _average_stats(row):
    """Per-game averages, labelled and in the order the page shows them."""
    return _as_shown({
        **_main_stats(row),
        "+/-": _plus_minus(row["PLUS_MINUS"]),
        "MIN": NO_RECORD if row["MIN"] is None else row["MIN"],
        **_shooting_stats(row, decimals=1),
        "Games": row["GP"],
    })


def _shooting_stats(row, decimals):
    """Shots made and tried, and how many out of 100 went in, for each of the SHOTS."""
    stats = {}
    for label, shot in SHOTS.items():
        made, tried, share = (row[f"{shot}{part}"] for part in ("M", "A", "_PCT"))
        stats[f"{label}M"] = NO_RECORD if made is None else f"{made:.{decimals}f}"
        stats[f"{label}A"] = NO_RECORD if tried is None else f"{tried:.{decimals}f}"
        # Rounded as NBA.com does, so that 9 out of 16 is 56.3.
        stats[f"{label}%"] = NO_RECORD if tried is None or share is None else f"{math.floor(share * 1000 + 0.5) / 10:.1f}"
    return stats


def _team_stats(seasons):
    """A team's per-game averages over one or more seasons, in the order the page shows them.

    Each stat is averaged over the seasons NBA.com has it for. Where it has no attempts for a
    season, it says 0%.
    """

    def average(column, seasons, weights=("GP",)):
        counted = [season for season in seasons if season[column]]
        if not counted:
            return None
        shares = [math.prod(season[weight] for weight in weights) for season in counted]
        return sum(season[column] * share for season, share in zip(counted, shares)) / sum(shares)

    main = {name: average(name, seasons) for name in MAIN_STATS}
    shooting = {}
    for shot in SHOTS.values():
        tracked = [season for season in seasons if season[f"{shot}_PCT"]]
        shooting[f"{shot}M"] = average(f"{shot}M", tracked or seasons)
        shooting[f"{shot}A"] = average(f"{shot}A", tracked)
        shooting[f"{shot}_PCT"] = average(f"{shot}_PCT", tracked, ("GP", f"{shot}A"))
    return _as_shown({
        **{name: NO_RECORD if value is None else f"{value:.1f}" for name, value in main.items()},
        # Not in the team history. Filled in where NBA.com has them.
        **dict.fromkeys(DEFENSE_STATS, NO_RECORD),
        "+/-": NO_RECORD,
        **_shooting_stats(shooting, decimals=1),
        "W-L": f"{sum(row['WINS'] for row in seasons)}-{sum(row['LOSSES'] for row in seasons)}",
    })


def player_page(player_id):
    """Return who a player is, their last game, and their averages in every season, their career and their last games,
    with their places in the league, plus status.

    Every player who ever played has one. Returns None if there is no such player.
    """
    player = _player_details(player_id)
    if not player:
        return None
    seasons = [*player["seasons"]]

    # The league's table is refreshed more often than a player's own page, so it wins for their latest season.
    # It can even have a season that isn't on their page yet, when they just played its first game.
    latest_status = None
    for season in dict.fromkeys((Season.default, *(row["season"] for row in seasons[-1:]))):
        latest, _, latest_status = _ranks("players", player_id, season)
        if latest:
            known = seasons.pop() if seasons and seasons[-1]["season"] == season else {"season": season, "team": latest["team"]}
            seasons.append(known | {"stats": latest["stats"]})
            break

    games, games_status = _games()
    if str(player_id) not in games and seasons:
        try:
            games, _ = _games(seasons[-1]["season"])
        except StatsUnavailable:
            pass  # The page still shows everything but their last game.
    last_game = games.get(str(player_id), {}).get("last_game")
    if last_game:
        last_game = last_game | {"date": datetime.fromisoformat(last_game["date"])}
    # Each stretch with one team, oldest first. Seasons with two teams also have a "Total" row.
    teams = [
        {"team": team, "first": stretch[0]["season"], "last": stretch[-1]["season"]}
        for team, stretch in groupby((row for row in seasons if row["team"] != "Total"), key=lambda row: row["team"])
        for stretch in [list(stretch)]
    ]
    return player | {
        "id": player_id,
        "facts": _facts(player, len({row["season"] for row in seasons})),
        "draft_class": _draft_class(player),
        **_by_span("players", player_id, seasons, _career_to_date(player, latest if season == Season.default else None)),
        "teams": teams,
        "contract": _contracts().get(player_id),
        "last_game": last_game,
    }, _combine(*filter(None, (games_status, latest_status)))


def _by_span(kind, id, seasons, totals):
    """Everything a table of someone's `seasons` shows: those, and as `others` their last games and `totals`, which is
    a list with their averages over everything, if known. Their `playoffs`, as {season: row}, can only be chosen.

    What can be chosen also has its "span", and the place in the league for each stat as `ranks`, which is empty if
    the league's table isn't saved.
    """
    saved = _spans(kind, _saved_spans(kind))

    def row_of(span, row):
        league, ranks, _ = _ranks(kind, id, span) if span in saved else (None, {}, None)
        if league and span == Season.default:  # Refreshed more often than their own history.
            row |= {"stats": league["stats"]}
        return row | {"span": span, "ranks": ranks}

    # A player with several teams in a season has a row for each, then the total, which is the one that counts.
    counts = {row["season"]: place for place, row in enumerate(seasons)}
    others = []
    for span in LAST_GAMES:
        average, *_ = _ranks(kind, id, span)
        if average:
            others.append(row_of(span, {"name": saved[span], "stats": average["stats"]}))
    playoffs = {}
    for season in counts:
        average = _ranks(kind, id, season + PLAYOFFS)[0] if season + PLAYOFFS in saved else None
        if average:
            playoffs[season] = row_of(season + PLAYOFFS, {"name": saved[season + PLAYOFFS], "stats": average["stats"]})
    others += [row_of(CAREER, {"name": CAREER_NAMES[kind], "stats": stats}) for stats in totals]
    return {
        "seasons": [row_of(row["season"], row) if counts[row["season"]] == place else row for place, row in enumerate(seasons)],
        "others": others,
        "playoffs": playoffs,
    }


def _facts(player, season_count):
    """What to know about a player, as {label: text}, leaving out what NBA.com has no record of."""
    born = date.fromisoformat(player["born"]) if player["born"] else None
    today = date.today()
    feet, _, inches = (player["height"] or "").partition("-")
    year, draft_round, pick = player["draft"]
    facts = {
        "Age": born and f"{today.year - born.year - ((today.month, today.day) < (born.month, born.day))}"
        f" (born {born.strftime('%b %-d, %Y')})",
        "Height": inches and f"{feet}′{inches}″",
        "Weight": player["weight"] and f"{player['weight']} lbs",
        "Position": player["position"],
        "From": player["country"],
        "Before the NBA": player["before_nba"],
        # The earliest drafts have no record of the round and pick.
        "Draft": "Undrafted" if year == "Undrafted" else year and ", ".join(
            filter(None, (year, draft_round and f"round {draft_round}", pick and f"pick {pick}"))
        ),
        "NBA seasons": season_count or "None yet",
    }
    return {label: text for label, text in facts.items() if text}


def _draft_class(player):
    """The year of the draft a player was in, if the Draft tab has it."""
    year = player["draft"][0]
    return int(year) if year and FIRST_SEASONS["players"][:4] <= year < "A" else None


def _number(stat, value):
    """The number a shown average is ranked by, or None if there is no record of it.

    A team's results count by the share of games it won.
    """
    if value == NO_RECORD:
        return None
    if stat == "W-L":
        won, lost = map(int, value.split("-"))
        return won / (won + lost)
    return float(re.match(r"[+-]?[\d.]+", str(value).replace("$", ""))[0])


def _season_total(player, stat):
    """How many games or minutes a player played, or shots they made, in a season."""
    games = player["stats"]["Games"]
    return games if stat == "Games" else games * _number(stat, player["stats"][stat])


def _rank(averages, stat, minimum=0, minimum_of=None):
    """Order players or teams by one average, best first, and say what place each is in.

    Returns them in order, and {id: place}. Those without a record of the stat, or with less than
    `minimum` of something, come last without a place. Those who are level share one.
    """
    numbers = {row["id"]: _number(stat, row["stats"][stat]) for row in averages}

    def qualifies(row):
        return numbers[row["id"]] is not None and (not minimum or _season_total(row, minimum_of) >= minimum)

    direction = 1 if stat in LOWER_IS_BETTER else -1
    ordered = sorted(
        averages, key=lambda row: (not qualifies(row), direction * (numbers[row["id"]] or 0))
    )
    first_places = {}
    places = {
        row["id"]: first_places.setdefault(numbers[row["id"]], place)
        for place, row in enumerate(ordered, start=1)
        if qualifies(row)
    }
    return ordered, places


def _needed_for_rank(averages, stat, span):
    """What a player needs for a rank in a span, as _rank takes it: how many games, minutes, or shots made."""
    share, of = _rank_rule(stat)
    if span == CAREER:
        return RANKED_IN_CAREER[of or "Games"], of or "Games"
    most_games = max(player["stats"]["Games"] for player in averages)
    if span.endswith(PLAYOFFS) and of:
        share, most_games = RANKED_IN_PLAYOFFS[of] / FEWEST_PLAYOFF_GAMES, min(most_games, FEWEST_PLAYOFF_GAMES)
    return math.ceil(round(share * most_games, 6)), of  # Rounded first, so that 300.00000000000006 isn't 301.


def _rank_rule(stat):
    """What a rank takes for each game of the season so far: how much, and of what."""
    if stat in ("Games", "Salary"):
        return 0, None
    if stat in RANKED_SHOTS_MADE:
        shot, shots_made = RANKED_SHOTS_MADE[stat]
        return shots_made / FULL_SEASON_GAMES, shot
    if stat in LOWER_IS_BETTER:
        return RANKED_MINUTES / FULL_SEASON_GAMES, "MIN"
    return RANKED_GAMES_SHARE, "Games"


def _ranks_like(name):
    """The stat whose rule for a rank goes for a graph's stat, or None if a rank takes nothing."""
    return GRAPH_RANKS_LIKE.get(name, GRAPH_STATS.get(name, "PTS"))


@lru_cache(4 * SAVED_IN_MEMORY)
def _places(kind, span, updated):
    """Everyone's place in a span for each stat, as {stat: {id: place}}.

    Kept until the stats are `updated`, because everyone's page needs it.
    """
    averages, _ = _all_averages(kind, span)
    return {
        stat: _rank(averages, stat, *(_needed_for_rank(averages, stat, span) if kind == "players" else ()))[1]
        for stat in averages[0]["stats"]
        if not (span in LAST_GAMES and stat == "Games")  # The same for nearly everyone.
    }


def _ranks(kind, id, span):
    """The row of a player or team in the league's table for a span, and their place for each stat, as
    {stat: place or None}, plus status.

    The row is None, and the places empty, if the table can't be reached or doesn't have them.
    """
    try:
        averages, status = _all_averages(kind, span)
    except StatsUnavailable:
        return None, {}, None
    row = next((row for row in averages if row["id"] == id), None)
    if not row:
        return None, {}, status
    return row, {stat: places.get(id) for stat, places in _places(kind, span, status["updated"]).items()}, status


def _add_salaries(averages):
    """Fill in this season's salaries in the players' averages."""
    contracts = _contracts()
    for player in averages:
        years = contracts.get(player["id"], {}).get("years")
        if years:
            player["stats"]["Salary"] = _millions(years[0]["salary"])


def _add_payrolls(averages):
    """Fill in this season's payrolls in the teams' averages."""
    try:
        sheets, _ = _cap_sheets()
    except StatsUnavailable:  # The rankings still show everything else.
        return
    for team in averages:
        sheet = sheets["teams"][str(team["id"])]
        team["stats"]["Payroll"] = _millions(sheet["payroll"])
        team["stats"]["Cap room"] = _millions(sheets["limits"]["Salary Cap"] - sheet["cap_payroll"])


def _millions(dollars):
    return f"{'-' if dollars < 0 else ''}${abs(dollars) / 1_000_000:.2f}M"


def rankings_page(kind, span, stat, selected_id=None):
    """Return all "players" or "teams" in a season or another span ranked by one average, plus status.

    `selected_id` is the player or team to point out. Returns None if there is no such stat or span.
    """
    spans = _spans(kind, _past_spans(kind))
    if span not in spans:
        return None
    averages, status = _all_averages(kind, span)
    extra = MONEY[kind] if kind == "players" else ("Offense", "Defense", *MONEY[kind])
    averages = [
        row | {"stats": row["stats"] | dict.fromkeys(extra, NO_RECORD) | row.get("ratings", {})} for row in averages
    ]
    if span == Season.default:
        (_add_salaries if kind == "players" else _add_payrolls)(averages)
    if not averages or stat not in averages[0]["stats"]:
        return None

    if kind == "players":
        have_pages, known_status = {row["id"] for row in averages}, status  # Every player has a page.
        minimum, minimum_of = _needed_for_rank(averages, stat, span)
    else:
        known, known_status = _standings()
        have_pages = {row["TeamID"] for row in known}
        minimum, minimum_of = 0, None

    recorded = [
        name for name in averages[0]["stats"] if any(row["stats"][name] != NO_RECORD for row in averages)
    ]
    if span in LAST_GAMES and "Games" in recorded:
        recorded.remove("Games")
    if kind == "teams":  # A team's page also links to the rankings of its other stats.
        others = () if stat in TEAM_RANKINGS else (stat,)
        recorded = [name for name in TEAM_RANKINGS + others if name in recorded]
    shot = [f"{stat[:2]}{part}" for part in ("M", "A", "%")]  # Such as 3PM, 3PA and 3P%, if it is about shots.
    ordered, places = _rank(averages, stat, minimum, minimum_of)
    rows = [
        row | {"rank": places.get(row["id"]), "has_page": row["id"] in have_pages} for row in ordered
        # Everyone who ever played is too many for a page, so there it takes a rank.
        if span != CAREER or row["id"] in places or row["id"] == selected_id
    ]
    return {
        "kind": kind,
        "span": span,
        "spans": spans,
        "last_games": LAST_GAMES.get(span),
        "whole_career": span == CAREER,
        "playoffs": span.endswith(PLAYOFFS),
        "first_seasons": FIRST_SEASONS,
        "stat": stat,
        "about_money": stat in MONEY[kind],
        # The other stats to choose from: early seasons don't have all of them.
        "stats": recorded,
        # The ranked stat comes first, so that it is in view on a phone.
        "columns": [stat] + [name for name in shot if stat in shot and name != stat],
        "rows": rows,
        "ranked": len(places),
        "lowest_first": stat in LOWER_IS_BETTER,
        "minimum": minimum,
        "minimum_of": MINIMUMS.get(minimum_of),
        "selected": next((row for row in rows if row["id"] == selected_id), None),
    }, _combine(status, known_status)


def _graph_numbers(stats):
    """The numbers the graphs use from a table's row: a season's averages, or one game. None where there is no record."""
    numbers = {name: _number(label, stats[label]) if label in stats else None for name, label in GRAPH_STATS.items()}
    for accuracy, tries in TRIES.items():
        if not numbers[tries]:
            numbers[accuracy] = None
    points, shots, free_throws = numbers["points"], numbers["shots"], numbers["free_throw_tries"]
    # Both are close to NBA.com's, which has them only from FIRST_TABLE on. Before 1979 there were no 3s.
    if shots and free_throws is not None:
        numbers["true_shooting"] = min(100 * points / (2 * (shots + 0.44 * free_throws)), 150)
        numbers["shooting"] = 100 * (numbers["shots_made"] + 0.5 * (numbers["threes_made"] or 0)) / shots
    return numbers


def _player_graph_numbers(season):
    """Every player's row for the graphs in a season or another span, and how much of something a rank takes for each
    stat."""
    averages, status = _averages(season)
    statuses = [status]
    now = season == Season.default
    past = not now and season not in (*LAST_GAMES, CAREER)  # Or this season's playoffs.
    details = {}
    if not past or season.startswith(Season.default) or _saved(_season_copy(DETAILS["players"][0], season)):
        try:
            details, status = _details("players", season if past else Season.default)
            statuses.append(status)
        except StatsUnavailable:
            pass  # The graphs do without them.
    if not now and not past:  # Those are about the season, except for how old someone is.
        details = {id: {"age": numbers.get("age")} for id, numbers in details.items()}
    games = {}
    if past and season >= FIRST_TABLE and _saved(_season_copy("games", season)):
        games, _ = _games(season)
    players, contracts, lately = {}, {}, {}
    if not past:
        contracts = _contracts()
        try:
            players = _players()[0]
            lately = _lately() if now else {}
        except StatsUnavailable:
            pass  # The graphs do without them.

    rows = []
    for row in averages:
        numbers = _graph_numbers(row["stats"])
        if numbers["minutes"]:
            for name in ("points", "rebounds", "assists"):
                if numbers[name] is not None:
                    numbers[f"{name}_36"] = 36 * numbers[name] / numbers["minutes"]
        numbers["game_score"] = games.get(str(row["id"]), {}).get("box_score", row.get("game_score"))
        player = players.get(str(row["id"]))
        if player:
            feet, _, inches = (player["height"] or "").partition("-")
            pick = player["draft"][2]
            numbers |= {
                "experience": int((season if past else Season.default)[:4]) - int(player["first_season"][:4]) + 1,
                "height": 12 * int(feet) + int(inches) if inches else None,
                "weight": int(player["weight"]) if player["weight"] else None,
                "draft_pick": int(pick) if pick.isdigit() and int(pick) else None,
            }
        years = contracts.get(row["id"], {}).get("years")
        if years:
            numbers["salary"] = years[0]["salary"] / 1_000_000
        numbers |= details.get(str(row["id"]), {}) | lately.get(row["id"], {})
        rows.append({"id": row["id"], "name": row["name"], "team": row["team"], "position": player["position"] if player else "", "numbers": numbers})

    our_names = {label: name for name, label in GRAPH_STATS.items()}
    minimums = {}
    for name in dict.fromkeys(name for row in rows for name in row["numbers"]):
        if label := _ranks_like(name):
            minimum, of = _needed_for_rank(averages, label, season)
            minimums[name] = [minimum, our_names[of]]
    return rows, minimums, _combine(*statuses)


def _team_graph_numbers(season):
    """Every team's row for the graphs in a season or another span. A number is None while a team hasn't played such a game yet."""
    averages, status = _team_averages(season)
    statuses = [status]
    now = season == Season.default
    details, records, sheets = {}, {}, None
    if season.startswith(Season.default) or _saved(_season_copy(DETAILS["teams"][0], season)):
        try:
            details, status = _details("teams", season)
            statuses.append(status)
        except StatsUnavailable:
            pass  # The graphs do without them.
    if now:
        standings, status = _standings()
        statuses.append(status)
        records = {row["TeamID"]: {name: _share_won(row[column]) for name, column in TEAM_RECORDS.items()} for row in standings}
        try:
            sheets, _ = _cap_sheets()
        except StatsUnavailable:
            pass

    rows = []
    for team in averages:
        numbers = _graph_numbers(team["stats"]) | {"wins": 100 * _number("W-L", team["stats"]["W-L"])}
        ratings = team.get("ratings", {})
        if None not in (ratings.get("Offense"), ratings.get("Defense")):
            numbers |= {"offense": ratings["Offense"], "net": ratings["Offense"] - ratings["Defense"]}
        numbers |= details.get(str(team["id"]), {}) | records.get(team["id"], {})
        for name in ("offense", "defense", "net"):
            if numbers.get(f"recent_{name}") is not None:
                numbers[f"{name}_change"] = numbers[f"recent_{name}"] - numbers[name]
        if sheets:
            numbers["payroll"] = sheets["teams"][str(team["id"])]["payroll"] / 1_000_000
        rows.append({"id": team["id"], "name": team["name"], "team": "", "position": "", "numbers": numbers})
    return rows, {}, _combine(*statuses)


def graph_numbers(kind, span):
    """Return the numbers of all "players" or "teams" in a season or another span for the graphs, plus status.

    To keep it small, `stats` has the names once, and each row has its values in that order after its id, name, team
    and position. `minimums` is what a rank takes: {stat: [how much, of which stat]}. Returns None if there is no such
    span.
    """
    spans = _spans(kind, _past_spans(kind))
    if span not in spans:
        return None
    rows, minimums, status = (_player_graph_numbers if kind == "players" else _team_graph_numbers)(span)
    stats = [
        name
        for name in dict.fromkeys(name for row in rows for name in row["numbers"])
        if any(row["numbers"].get(name) is not None for row in rows)
    ]
    return {
        "season": spans[span],
        "stats": stats,
        "minimums": {name: minimum for name, minimum in minimums.items() if name in stats and minimum[0]},
        "rows": [
            [row["id"], row["name"], row["team"], row["position"], *(_short(row["numbers"].get(name)) for name in stats)]
            for row in rows
        ],
    }, status


def graph_status(kind):
    """The status of this season's graph_numbers."""
    try:
        _, details_status = _details(kind)
    except StatsUnavailable:
        details_status = None
    _, status = (_averages if kind == "players" else _team_averages)()
    return _combine(*filter(None, (status, details_status)))


def _short(number):
    return None if number is None else round(number, 2)


@lru_cache(None)
def _game_numbers(game_id):
    """The numbers of both teams (the home team first) and their players in a finished game, for the graphs:
    for each team its own, and {player id: theirs}. Values are in the order of GAME_STATS.

    Kept from then on, because a finished game doesn't change and the graphs go through a whole season of them.
    """
    saved = _saved(f"game_{game_id}_final")
    if not saved:
        raise StatsUnavailable
    teams = list(saved["rows"]["teams"].values())
    sides = []
    for team, opponent in (teams, reversed(teams)):
        minutes = _team_minutes(team)
        ours, theirs = (_possessions(side["statistics"]) / minutes for side in (team, opponent))

        def numbers(stats):
            row = _box_score_row(stats, theirs)
            return _graph_numbers(_game_stats(row)) | {"minutes": row["MIN"], "game_score": _box_score(row)}

        of_team = numbers(team["statistics"])
        of_team["offense"] = 100 * of_team["points"] / (ours * minutes)
        of_team["net"] = of_team["offense"] - of_team["defense"]
        of_team["pace"] = 48 * (ours + theirs) / 2
        played = {player["personId"]: numbers(player["statistics"]) for player in team["players"] if player["played"] == "1"}
        sides.append(
            (
                _in_order(of_team),
                {id: _in_order(player) for id, player in played.items()},
            )
        )
    return sides


# The stats there are for each game, and those only a team has.
GAME_STATS = tuple(name for name in GRAPH_STATS if name not in ("games", "paint_points_allowed")) + ("true_shooting", "shooting", "game_score")
TEAM_GAME_STATS = ("offense", "net", "pace")


def _in_order(numbers):
    return tuple(_short(numbers.get(name)) for name in GAME_STATS + TEAM_GAME_STATS)


def _finished_games():
    """The regular-season games so far whose box score is saved, oldest first, with their numbers."""
    for game in _schedule()[0]:
        if game["status"] == FINISHED and game["id"].startswith(REGULAR_SEASON_GAMES):
            try:
                yield game, _game_numbers(game["id"])
            except StatsUnavailable:
                pass  # The graphs do without it.


def _played_games(kind):
    """The numbers of every player or team in each game they played this season, oldest first, as {id: games}."""
    games = {}
    for game, sides in _finished_games():
        for team, (of_team, players) in zip(game["teams"], sides):
            for id, numbers in players.items() if kind == "players" else [(int(team), of_team)]:
                games.setdefault(id, []).append(numbers)
    return games


def _lately():
    """What the season's games say about each player that averages don't: the last ones, and how much they differ."""
    column = {name: place for place, name in enumerate(GAME_STATS)}
    lately = {}
    for id, played in _played_games("players").items():
        points, scores = ([game[column[name]] for game in played] for name in ("points", "game_score"))
        tens = [
            sum((game[column[name]] or 0) >= 10 for name in ("points", "rebounds", "assists", "steals", "blocks"))
            for game in played
        ]
        lately[id] = {
            "game_score": statistics.mean(scores),
            "points_high": max(points),
            "double_doubles": sum(count >= 2 for count in tens),
        }
        if len(played) > RECENT_GAMES:  # Otherwise the last games are the whole season.
            recent = {"points": statistics.mean(points[-RECENT_GAMES:]), "game_score": statistics.mean(scores[-RECENT_GAMES:])}
            lately[id] |= {
                "recent_points": recent["points"],
                "recent_game_score": recent["game_score"],
                "points_change": recent["points"] - statistics.mean(points),
                "game_score_change": recent["game_score"] - statistics.mean(scores),
                "points_spread": statistics.pstdev(points),
            }
    return lately


def _game_stats_of(kind):
    """The stats of each game that a graph can follow."""
    if kind == "players":
        return GAME_STATS
    return tuple(name for name in GAME_STATS if name not in ("minutes", "game_score")) + TEAM_GAME_STATS


def graph_games(kind, stat):
    """Return one stat of every player or team in each game this season, for the graphs.

    `teams` is {id: name}. `games` has each game's date, teams (home first) and scores. `rows` is {id: values}, a flat
    list with for each game twice its place in `games`, plus one for the away team, and the value, and if `weighted`
    how much it counts in an average over several games. Returns None if there is no such stat.
    """
    if stat not in _game_stats_of(kind):
        return None
    names = GAME_STATS + TEAM_GAME_STATS
    column = names.index(stat)
    weight = names.index(TRIES.get(stat, "shots" if stat in ("true_shooting", "shooting") else "minutes"))
    weighted = stat in TRIES or stat in ("true_shooting", "shooting", "defense")
    games, rows, teams = [], {}, {}
    for game, sides in _finished_games():
        teams |= game["teams"]
        for side, (team, (of_team, players)) in enumerate(zip(game["teams"], sides)):
            for id, numbers in players.items() if kind == "players" else [(team, of_team)]:
                if numbers[column] is not None:
                    rows.setdefault(str(id), []).extend(
                        (2 * len(games) + side, numbers[column], *([numbers[weight]] if weighted else []))
                    )
        day = datetime.strptime(game["date"], GAME_DATE).date().isoformat()
        games.append([day, *map(int, game["teams"]), *game["scores"].values()])
    return {"teams": teams, "games": games, "weighted": weighted, "rows": rows}


def _saved_averages(kind, season):
    """The saved copies that the averages of a season, or of its playoffs, come from."""
    if kind == "players":
        return [_season_copy("averages" if season >= FIRST_TABLE else "early_averages", season)]
    if season >= FIRST_TABLE:
        return [_season_copy("team_table", season)]
    if season.endswith(PLAYOFFS):
        return [_season_copy("early_team_table", season)]
    team_ids = [row["TeamID"] for row in _standings()[0]]
    return [f"team_seasons_{id}" for id in (*team_ids, *(FOLDED_TEAMS if season <= LAST_FOLDED_TEAM else ()))]


def graph_seasons(kind, stat):
    """Return one stat of every player or team in each past season, for the graphs.

    `rows` is {id: values}, a flat list with for each season the year it began and the value. This season isn't in it,
    because it still changes: it is in graph_numbers. Returns None if there is no such stat.
    """
    names, stats = _past_numbers(kind, _past_changed_at(kind))
    if stat not in stats:
        return None
    rows = stats[stat]
    return {"names": {id: names[id] for id in rows}, "rows": rows}


def graph_choices(kind):
    """What there is to choose from: the `seasons` that are saved, newest first, so that no graph has to wait for one,
    the `spans`, which are those, the saved playoffs, the last games and careers, as {span: name}, and the names of the stats with a `history` of this season's "games", and of the "seasons"."""
    changed_at = _past_changed_at(kind)
    seasons = [Season.default, *_past_seasons(kind, changed_at)]
    return {
        "seasons": seasons,
        "spans": _spans(kind, _saved_spans(kind)),
        "history": {"games": _game_stats_of(kind), "seasons": tuple(_past_numbers(kind, changed_at)[1])},
    }


def _past_changed_at(kind, ending=""):
    """When the saved copies of the past seasons changed, or with PLAYOFFS as the `ending`, those of their playoffs. What is worked out from them is kept until this differs."""
    names = dict.fromkeys(
        name
        for season in _seasons(FIRST_SEASONS[kind])[1:]
        for name in (*_saved_averages(kind, season + ending), _season_copy(DETAILS[kind][0], season + ending))
    )
    # Every page with stats asks this, so it is done the fast way.
    files = [f"{SAVED_STATS}/{name}.json" for name in names]
    return tuple(os.stat(file).st_mtime_ns for file in files if os.path.exists(file))


@lru_cache(GRAPHS_IN_MEMORY)
def _past_seasons(kind, changed_at, ending=""):
    """The past seasons whose averages are saved, newest first. With PLAYOFFS as the `ending`, their playoffs."""
    return [season + ending for season in _seasons(FIRST_SEASONS[kind])[1:] if all(map(_saved, _saved_averages(kind, season + ending)))]


@lru_cache(GRAPHS_IN_MEMORY)
def _past_numbers(kind, changed_at):
    """Every name in the past seasons, as {id: name}, and every stat, as {stat: {id: values}}."""
    names, stats = {}, {}
    # Back to the first gap in what is saved, because a career with a hole in it would look wrong.
    every, saved = _seasons(FIRST_SEASONS[kind])[1:], _past_seasons(kind, changed_at)
    for season in reversed(list(takewhile(lambda season: season in saved, every))):
        numbers, _ = graph_numbers(kind, season)
        for id, name, _, _, *values in numbers["rows"]:
            names[str(id)] = name
            for stat, value in zip(numbers["stats"], values):
                if value is not None:
                    stats.setdefault(stat, {}).setdefault(str(id), []).extend((int(season[:4]), value))
    return names, stats


def _fetch_drafts():
    """Every pick of every draft, newest draft first, except for those before the first season with stats."""
    table = drafthistory.DraftHistory(league_id="00", timeout=NBA_TIMEOUT_SECONDS).draft_history
    picks = [
        {
            "year": int(row["SEASON"]),
            "round": row["ROUND_NUMBER"],
            "pick": row["OVERALL_PICK"],  # 0 for some of the earliest.
            "id": row["PERSON_ID"],
            "name": row["PLAYER_NAME"],
            "team_id": row["TEAM_ID"],
            "team": row["TEAM_ABBREVIATION"],
            "before_nba": row["ORGANIZATION"] or "",
        }
        for row in _rows(table)
        if row["SEASON"] >= FIRST_SEASONS["players"][:4]
    ]
    if not picks:
        raise ValueError("NBA.com's list of drafts is empty")
    return sorted(picks, key=lambda pick: (-pick["year"], pick["round"], pick["pick"] or math.inf))


def _drafts():
    return _load("drafts", _fetch_drafts, SAVE_AGAIN_AFTER_SECONDS)


def _graded_drafts():
    """Every draft as {year: picks}, newest first, each pick with the player's career and how it compares to the others
    of that draft, plus status."""
    picks, status = _drafts()
    players, players_status = _players()
    _, averages_status = _averages()
    return (
        _drafts_with_careers(_past_changed_at("players"), status["updated"], players_status["updated"], averages_status["updated"]),
        _combine(status, players_status, averages_status),
    )


def _career_worth(stats):
    """One number for a whole career, to compare those of one draft, from its averages.

    It is how good the games were, by their Game Score, times how many there were. Squared, so that a great career
    beats a long one.
    """
    numbers = {name: _number(name, value) for name, value in stats.items()}
    if numbers["DREB"] is None:  # The early seasons didn't tell the two kinds of rebounds apart.
        numbers["DREB"] = numbers["REB"]
    return stats["Games"] * max(_box_score(numbers | {"PF": 0}), 0) ** 2  # The averages have no fouls.


@lru_cache(1)
def _drafts_with_careers(past_changed_at, *updated):
    """What _graded_drafts gives. Kept until one of the stats it is made from is `updated`."""
    players, updated = _players()[0], updated[-1]
    averages = {row["id"]: row for row in _career_averages(past_changed_at, updated)}
    careers = _careers(past_changed_at, updated)
    teams = {team["id"]: team["abbreviation"] for team in team_names.get_teams()}

    def with_career(pick):
        player, career = players.get(str(pick["id"])), careers.get(pick["id"])
        stats = averages[pick["id"]]["stats"] if career else dict.fromkeys(DRAFT_STATS, NO_RECORD)
        return pick | {
            "stats": {name: stats[name] for name in DRAFT_STATS},
            "games": stats["Games"] if career else 0,
            "points": career and _number("PTS", stats["PTS"]) or 0,
            "total": _career_worth(stats) if career else 0,
            # Where they play now, or played last.
            "last_team": teams.get(player["team_id"]) if player and player["team_id"] else career and career["teams"][-1],
            "playing": bool(player),
            "has_page": bool(career or player),
        }

    return {year: draft.graded(list(map(with_career, picks))) for year, picks in groupby(_drafts()[0], key=lambda pick: pick["year"])}


def draft_page(year=None):
    """Return one year's draft, the latest unless another is given, plus status. None if there wasn't one."""
    drafts, status = _graded_drafts()
    latest = next(iter(drafts))
    year = year or latest
    if year not in drafts:
        return None
    picks = drafts[year]
    return {
        "year": year,
        "years": list(drafts),
        "lottery_year": _lottery_year(latest),
        "highlights": draft.highlights(picks, latest - year),
        "picks": [pick for pick in picks if pick["round"] <= DRAFT_ROUNDS or pick["place"]],
        "count": len(picks),
        "played": sum(pick["place"] is not None for pick in picks),
    }, status


def draft_team_page(team_id=None):
    """Return everyone a team has drafted, newest first, plus status. Without a team, it is the first in the alphabet.
    None if there is no such team."""
    drafts, status = _graded_drafts()
    teams = sorted((f"{row['TeamCity']} {row['TeamName']}", row["TeamID"]) for row in _standings()[0])
    team_id = team_id or teams[0][1]
    name = next((name for name, id in teams if id == team_id), None)
    if not name:
        return None
    picks = [pick for picks in drafts.values() for pick in picks if pick["team_id"] == team_id]
    return {
        "team": name,
        "teams": teams,
        "lottery_year": _lottery_year(next(iter(drafts))),
        "best": sorted((pick for pick in picks if pick["total"]), key=lambda pick: -pick["total"])[:2 * draft.HIGHLIGHTS],
        "picks": [pick for pick in picks if pick["round"] <= DRAFT_ROUNDS or pick["place"]],
    }, status


def draft_worth_page():
    """Return what came of each place in the draft, plus status."""
    drafts, status = _graded_drafts()
    latest = next(iter(drafts))
    rows, years = draft.worth([pick for picks in drafts.values() for pick in picks], latest)
    return {
        "rows": rows,
        "first": years[0],
        "last": years[-1],
        "lottery_year": _lottery_year(latest),
        "long_career": draft.LONG_CAREER_GAMES,
        "star_points": draft.STAR_POINTS,
    }, status


def _lottery_year(latest):
    """The year of the draft after this season, or None when it is over already or its lottery's rules aren't known."""
    year = int(Season.default[:4]) + 1
    return year if year > latest and year in draft.LOTTERY_YEARS else None


def lottery_page():
    """Return every team's chances in the next draft lottery if the season ended today, plus status.
    None when there is no lottery to look forward to."""
    drafts, drafts_status = _drafts()
    year = _lottery_year(drafts[0]["year"])
    if not year:
        return None
    standings, status = _standings()
    conferences = [
        [
            {
                "id": row["TeamID"],
                "city": row["TeamCity"],
                "name": row["TeamName"],
                "record": f"{row['WINS']}-{row['LOSSES']}",
                "won": row["WinPCT"],
            }
            for row in sorted(standings, key=lambda row: row["PlayoffRank"])
            if row["Conference"] == conference
        ]
        for conference in ("West", "East")
    ]
    chances, others = draft.lottery(conferences, year)
    return {"lottery_year": year, "chances": chances, "others": others, "top": draft.TOP, "worst": draft.WORST}, _combine(status, drafts_status)


def search_status():
    """The status of what search_names is made from."""
    return _combine(*(load()[1] for load in (_standings, _players, _averages)))


def search_names():
    """Everyone the Search tab can find: the `playing`, the `teams` and the `past` players, best known first.

    Each is [id, name, what to show under it], then for a player of now the facts that aren't stats, for a team its
    abbreviation, conference and division, and for a past player whether their page can be opened: the online copy
    only has the pages that are saved.
    """
    players, (_, averages_status) = _players()[0], _averages()
    careers = _careers(_past_changed_at("players"), averages_status["updated"])
    unknown = {"recent_points": 0, "points": 0}  # Hasn't played a regular season game yet.

    def by_fame(id):
        career = careers.get(id, unknown)
        return career["recent_points"], career["points"]

    playing = sorted((player["id"] for player in players.values()), key=by_fame, reverse=True)
    past = sorted((id for id in careers if str(id) not in players), key=by_fame, reverse=True)
    return {
        "playing": [
            [
                id,
                player["name"],
                " · ".join(filter(None, (player["team"] or "No team", player["position"]))),
                {fact: player[fact] for fact in ("country", "before_nba", "number")} | {"draft": player["draft"][0]},
            ]
            for id in playing
            for player in [players[str(id)]]
        ],
        "teams": [
            [
                row["TeamID"],
                f"{row['TeamCity']} {row['TeamName']}",
                f"{row['WINS']}-{row['LOSSES']} · {row['Conference']}ern Conference",
                team_names.find_team_name_by_id(row["TeamID"])["abbreviation"],
                [f"{row['Conference']}ern", row["Division"]],
            ]
            for row in _standings()[0]
        ],
        "past": [
            [
                id,
                career["name"],
                f"{career['first']}–{career['last']} · {', '.join(career['teams'])}",
                not saved_only or bool(_saved(f"player_{id}")),
            ]
            for id in past
            for career in [careers[id]]
        ],
    }


def search_rules(names):
    """What a rank takes for each game of a season, for the Search tab, as {stat: [how much, of which stat]}."""
    our_names = {label: name for name, label in GRAPH_STATS.items()}
    rules = {name: _rank_rule(label) for name in names if (label := _ranks_like(name))}
    return {name: [share, our_names[of]] for name, (share, of) in rules.items() if share}


@lru_cache(1)
def _careers(past_changed_at, updated):
    """Everyone who has played, as {id: career}, from the seasons that are saved: from which year to which, for which
    teams, and how many points they scored, in all and since last season."""
    careers = {}
    seasons = [Season.default, *_past_seasons("players", past_changed_at)]
    for season in reversed(seasons):
        for row in _averages(season)[0]:
            career = careers.setdefault(row["id"], {"first": int(season[:4]), "teams": [], "points": 0, "recent_points": 0})
            career |= {"name": row["name"], "last": int(season[:4]) + 1}
            if row["team"] not in career["teams"]:
                career["teams"].append(row["team"])
            points = _season_total(row, "PTS")
            career["points"] += points
            if season in seasons[:2]:
                career["recent_points"] += points
    return careers


def _player(id, name, number):
    return {"id": id, "name": name, "number": number}


def _reason(text):
    """Tidy the NBA's wording for why someone is out."""
    text = text.removeprefix("Injury/Illness - ").strip(" -")
    return {"NWT": "Not with team"}.get(text, text) or "No reason given"


@lru_cache(4096)  # The same names are compared for every page.
def _name_key(name):
    """Make names match across NBA.com, which writes both "Luka Dončić" and "Doncic, Luka".

    The order of the words is ignored, because Yang Hansen's family name comes first.
    """
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    words = re.sub("[^a-z ]", "", plain.replace(",", " ")).split()
    return " ".join(sorted(words))
