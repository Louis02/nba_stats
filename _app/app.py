"""The app's pages. Each page gets its stats from nba_data and shows them with a template."""

import logging
from datetime import date
from threading import Thread

from flask import Flask, abort, render_template, request
from werkzeug.serving import is_running_from_reloader

import nba_data
import online_copy
import team_graphs

PORT = 8230

app = Flask(__name__)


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
def graphs():
    return render_template("graphs.html", season=nba_data.Season.default, groups=team_graphs.GROUPS)


@app.route("/graphs/<name>")
def graph(name):
    if name not in team_graphs.GRAPHS:
        abort(404)
    teams, status = nba_data.team_numbers()
    return render_template(
        "graph.html", name=name, graphs=team_graphs.GRAPHS, graph=team_graphs.draw(name, teams), status=status
    )


@app.route("/rankings/<any(players, teams):kind>/<season>/<path:stat>")  # A path, because of the slash in "+/-".
def rankings(kind, season, stat):
    page = nba_data.rankings_page(kind, season, stat, request.args.get("selected", type=int))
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
