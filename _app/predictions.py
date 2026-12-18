"""Reads what is expected of each game from ESPN: its own prediction, the betting odds, and when players who are hurt return.

Only nba_data uses this file. It is separate because making sense of odds is a job of its own.
"""

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import requests

SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
REQUESTS_AT_ONCE = 6


def fetch(day, timeout):
    """Return the games of a day that haven't started, as {home team: what is expected}.

    "ESPN" and "Betting odds" are the home team's chance to win, in percent. The rest comes from the odds too:
    "spread" is how many points the home team is expected to lose by, so below 0 when it is the favorite, "total" is
    how many both teams score together, the ones with "first_" are from when the odds came out, and "moneylines" is
    what a bet pays on the home team and on the visitors. ESPN's prediction is there long before a game, the odds
    mostly from the day of the game. What isn't there yet is left out.
    """

    def read(page, **choices):
        answer = requests.get(f"{SITE}/{page}", params=choices, timeout=timeout)
        answer.raise_for_status()
        return answer.json()

    def expected(game):
        details = read("summary", event=game["id"])
        found = {"ESPN": details.get("predictor", {}).get("homeTeam", {}).get("gameProjection")} | _odds(details)
        return {name: value if name == "moneylines" else float(value) for name, value in found.items() if value is not None}

    games = [game for game in read("scoreboard", dates=f"{day:%Y%m%d}")["events"] if game["status"]["type"]["state"] == "pre"]
    with ThreadPoolExecutor(REQUESTS_AT_ONCE) as at_once:
        return dict(zip(map(_home_team, games), at_once.map(expected, games)))


def fetch_returns(timeout):
    """Return when each player who is hurt is expected back, as {player: day}. ESPN has a guess for everyone."""
    answer = requests.get(f"{SITE}/injuries", timeout=timeout)
    answer.raise_for_status()
    return {
        player["athlete"]["displayName"]: date.fromisoformat(player["details"]["returnDate"])
        for team in answer.json()["injuries"]
        for player in team["injuries"]
        if player.get("details", {}).get("returnDate")
    }


def _home_team(game):
    teams = game["competitions"][0]["competitors"]
    return next(team["team"]["displayName"] for team in teams if team["homeAway"] == "home")


def _odds(details):
    """What the bookmaker that ESPN lists first expects, or nothing when it has no odds yet."""
    odds = next(iter(details.get("pickcenter") or []), None)
    if not odds:
        return {}
    moneylines = [odds.get(f"{side}TeamOdds", {}).get("moneyLine") for side in ("home", "away")]
    return {
        "Betting odds": _chance_to_win(*moneylines) if all(moneylines) else None,
        "moneylines": moneylines if all(moneylines) else None,
        "spread": odds.get("spread"),
        "total": odds.get("overUnder"),
        "first_spread": _first_line(odds, "pointSpread", "home"),
        "first_total": _first_line(odds, "total", "over"),
    }


def _first_line(odds, kind, side):
    """The line a kind of bet started at, which ESPN writes as "-11.5", or "o227.5" for a total."""
    line = odds.get(kind, {}).get(side, {}).get("open", {}).get("line", "")
    number = re.search(r"[+-]?[\d.]+", line)
    return number and number[0]


def _chance_to_win(home, away):
    """The home team's chance to win in percent, from the moneylines.

    Together the two chances come to a little over 100%, which is what the bookmaker earns, so that is taken out.
    """
    home, away = _share_needed(home), _share_needed(away)
    return 100 * home / (home + away)


def _share_needed(money_line):
    """How often a bet has to win to break even. -150 means betting 150 to win 100, and +150 the other way around."""
    return 100 / (100 + money_line) if money_line > 0 else -money_line / (100 - money_line)
