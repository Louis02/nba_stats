"""The app's pages. Each page gets its stats from nba_data and shows them with a template."""

import hashlib
import logging
from datetime import date
from pathlib import Path
from threading import Thread

from flask import Flask, abort, render_template, request
from werkzeug.serving import is_running_from_reloader

import graphs
import nba_data
import online_copy

PORT = 8230

app = Flask(__name__)


@app.url_defaults
def name_the_version(endpoint, values):
    """Give a file's address its version, so that a phone never uses an old one it kept with a newer page."""
    if endpoint == "static" and (file := Path(app.static_folder, values["filename"])).exists():  # Some are only online.
        values["v"] = hashlib.md5(file.read_bytes()).hexdigest()[:8]


@app.route("/")
def teams():
    return standings("conference")


@app.route("/standings/division")
def teams_by_division():
    return standings("division")


@app.route("/standings/league")
def teams_in_league():
    return standings("league")


def standings(by):
    conferences, status = nba_data.standings_page(by)
    return render_template("teams.html", by=by, conferences=conferences, status=status)


@app.route("/search")
def search():
    # The searching itself happens in static/search.js, with the names from the file below and the graphs' numbers.
    stats, choices = graphs.stats_of("players"), nba_data.graph_choices("players")
    return render_template(
        "search.html",
        stats=stats,
        teams=sorted(name for _, name, *_ in nba_data.search_names()["teams"]),
        for_script=graphs.for_search() | {"rules": nba_data.search_rules(name for group in stats.values() for name in group)},
        status=nba_data.search_status(),
        **choices,
    )


@app.route("/search/names.json")
def search_names():
    return nba_data.search_names()


@app.route("/schedule")
@app.route("/schedule/<day>")
def schedule(day=None):
    try:
        details, status = nba_data.schedule_page(day and date.fromisoformat(day))
    except ValueError:  # Not a date.
        abort(404)
    return render_template("schedule.html", schedule=details, status=status)


@app.route("/game/<game_id>")
def game(game_id):
    page = nba_data.game_page(game_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("game.html", game=details, status=status)


@app.route("/game/<game_id>/stats")
def game_stats(game_id):
    page = nba_data.game_page(game_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("game_stats.html", game=details, status=status)


@app.route("/game/<game_id>/odds")
def game_odds(game_id):
    page = nba_data.game_page(game_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("game_odds.html", game=details, status=status)


@app.route("/team/<int:team_id>")
def team(team_id):
    page = nba_data.team_page(team_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("team.html", team=details, status=status)


@app.route("/team/<int:team_id>/stats")
def team_stats(team_id):
    page = nba_data.team_stats_page(team_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("team_stats.html", team=details, status=status)


@app.route("/team/<int:team_id>/schedule")
def team_schedule(team_id):
    page = nba_data.team_schedule_page(team_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("team_schedule.html", team=details, status=status)


@app.route("/team/<int:team_id>/salaries")
def team_salaries(team_id):
    page = nba_data.team_salaries_page(team_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("team_salaries.html", team=details, status=status)


@app.route("/player/<int:player_id>")
def player(player_id):
    page = nba_data.player_page(player_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("player.html", player=details, status=status)


@app.route("/player/<int:player_id>/stats")
def player_seasons(player_id):
    page = nba_data.player_page(player_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("player_seasons.html", player=details, status=status)


@app.route("/players")
def player_stats():
    return rankings("players", nba_data.Season.default, "PTS")


@app.route("/stats/teams")
def all_team_stats():
    return rankings("teams", nba_data.Season.default, "PTS")


@app.route("/graphs")
def player_graphs():
    return graphs_page("players")


@app.route("/graphs/teams")
def team_graphs():
    return graphs_page("teams")


def graphs_page(kind):
    # The choices are in what follows the ? in the address, which static/graphs.js reads.
    return render_template(
        "graphs.html",
        kind=kind,
        views=graphs.VIEWS,
        stats=graphs.stats_of(kind),
        groups=graphs.GROUPS[kind],
        for_script=graphs.for_script(kind),
        status=nba_data.graph_status(kind),
        **nba_data.graph_choices(kind),
    )


@app.route("/graphs/<any(players, teams):kind>/<span>.json")
def graph_numbers(kind, span):
    page = nba_data.graph_numbers(kind, span)
    if not page:
        abort(404)
    return page[0]


@app.route("/graphs/<any(players, teams):kind>/<any(games, seasons):span>/<stat>.json")
def graph_history(kind, span, stat):
    numbers = (nba_data.graph_games if span == "games" else nba_data.graph_seasons)(kind, stat)
    if not numbers:
        abort(404)
    return numbers


@app.route("/draft")
@app.route("/draft/<int:year>")
def draft(year=None):
    page = nba_data.draft_page(year)
    if not page:
        abort(404)
    details, status = page
    return render_template("draft.html", draft=details, status=status)


@app.route("/draft/teams")
@app.route("/draft/teams/<int:team_id>")
def draft_team(team_id=None):
    page = nba_data.draft_team_page(team_id)
    if not page:
        abort(404)
    details, status = page
    return render_template("draft_team.html", draft=details, status=status)


@app.route("/draft/picks")
def draft_worth():
    details, status = nba_data.draft_worth_page()
    return render_template("draft_worth.html", draft=details, status=status)


@app.route("/draft/lottery")
def draft_lottery():
    page = nba_data.lottery_page()
    if not page:
        abort(404)
    details, status = page
    return render_template("draft_lottery.html", draft=details, status=status)


@app.route("/rankings/<any(players, teams):kind>/<span>/<path:stat>")  # A path, because of the slash in "+/-".
def rankings(kind, span, stat):
    page = nba_data.rankings_page(kind, span, stat, request.args.get("selected", type=int))
    if not page:
        abort(404)
    details, status = page
    return render_template("rankings.html", rankings=details, status=status)


@app.errorhandler(404)
def not_found(error):
    return render_template("not_found.html"), 404


@app.errorhandler(nba_data.StatsUnavailable)
def stats_unavailable(error):
    return render_template("unavailable.html"), 503


if __name__ == "__main__":
    logging.basicConfig(format="%(asctime)s %(message)s", datefmt="%b %-d %H:%M:%S")  # For app.log.
    # The app picks up changes to its own files by restarting itself, so it can be left running.
    app.config["TEMPLATES_AUTO_RELOAD"] = True
    if is_running_from_reloader():  # Not in the second copy, which only watches the files.
        Thread(target=nba_data.keep_fresh, daemon=True).start()
        Thread(target=online_copy.keep_online, daemon=True).start()
    # 0.0.0.0 lets other devices on the home Wi-Fi, like a phone, open the app too.
    app.run(host="0.0.0.0", port=PORT, use_reloader=True)
