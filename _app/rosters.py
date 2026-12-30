"""Reads who is on each team from ESPN, which knows about a trade days before NBA.com lists it.

Only nba_data uses this file. It is separate because ESPN's teams and players are a job of their own.
"""

from concurrent.futures import ThreadPoolExecutor

import requests

from predictions import REQUESTS_AT_ONCE, SITE

TEAMS = 30


def fetch(timeout):
    """Return every team's players and their numbers, as {team: {player: number}}. A new player may not have one yet."""

    def read(page):
        answer = requests.get(f"{SITE}/{page}", timeout=timeout)
        answer.raise_for_status()
        return answer.json()

    teams = [entry["team"] for entry in read("teams")["sports"][0]["leagues"][0]["teams"]]
    with ThreadPoolExecutor(REQUESTS_AT_ONCE) as at_once:
        answers = list(at_once.map(lambda team: read(f"teams/{team['id']}/roster"), teams))
    rosters = {
        team["displayName"]: {player["fullName"]: player.get("jersey") for player in answer["athletes"]}
        for team, answer in zip(teams, answers)
    }
    if len(rosters) != TEAMS or not all(rosters.values()):
        raise ValueError("ESPN's teams look different from before")
    return rosters
