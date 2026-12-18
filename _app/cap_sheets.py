"""Reads every team's salaries and contracts from JJNBA, which anyone may reuse when naming it (CC BY 4.0).

Only nba_data uses this file. It is separate because reading web pages is a job of its own.
"""

import re
from html import unescape

import requests

SITE = "https://jjnba.com"
TEAMS = 30

TEAM_LINK = re.compile(r'href="(/team/[^"]+)"')
LIMIT = re.compile(r'threshold-label">([^<]+)</div><div class="threshold-val[^>]*>([^<]+)<')
TEAM_ID = re.compile(r'src="/logos/(\d+)\.svg"')
ROSTER = re.compile(r"Active Roster<.*?</table>", re.DOTALL)
SEASON = re.compile(r">(\d{4}-\d{2})</th>")
PLAYER = re.compile(r'260x190/(\d+)\.png".*?class="player-name[^>]*>([^<]+)<(.*)', re.DOTALL)
YEAR = re.compile(r'<td class="r ?(?:sal-[^"]*)?"([^>]*)>([^<]*)</td>')
# What a year says besides its salary, such as "Player option", and what it says when there is none.
REMARK = re.compile(r'data-tag="\w+" title="([^"]+)"')
TWO_WAY, FREE_AGENT = "Two-Way", ("UFA", "RFA")


def fetch(timeout):
    """Return the league's limits, and every team's payroll and players with their contracts."""
    with requests.Session() as site:

        def read(page):
            answer = site.get(SITE + page, timeout=timeout)
            answer.raise_for_status()
            return unescape(answer.content.decode())

        home = read("/")
        teams = dict(_team(read(page)) for page in dict.fromkeys(TEAM_LINK.findall(home)))
    limits = {label: _dollars(amount) for label, amount in LIMIT.findall(home)}
    if len(teams) != TEAMS or not limits:
        raise ValueError("JJNBA's pages look different from before")
    return {"limits": limits, "teams": teams}


def _team(page):
    """One team's id and its cap sheet. Amounts are in dollars."""
    roster = ROSTER.search(page)[0]
    seasons = SEASON.findall(roster)
    players = [_player(*PLAYER.search(row).groups(), seasons) for row in roster.split("<tr>") if PLAYER.search(row)]
    if not players:
        raise ValueError("A team without players")
    return TEAM_ID.search(page)[1], {
        "season": seasons[0],
        "players": players,
        "active": _total(page, "Active Salary"),
        "cap_payroll": _total(page, "Active Salary") + _total(page, "Dead Money"),
        "payroll": _total(page, "Luxury Tax Total"),
        "apron_payroll": _total(page, "Apron Total"),
    }


def _player(id, name, cells, seasons):
    """A player's contract: each season under it, then whether they become a free agent."""
    years = []
    free_agent = None
    two_way = False
    for season, (details, text) in zip(seasons, YEAR.findall(cells)):
        if text == TWO_WAY:
            two_way = True
        elif text.startswith(FREE_AGENT):
            free_agent = season
            break
        elif text.startswith("$"):
            remark = REMARK.search(details)
            years.append({"season": season, "salary": _dollars(text), "remark": remark and remark[1].lower()})
    return {"id": int(id), "name": name, "years": years, "free_agent": free_agent, "two_way": two_way}


def _total(page, label):
    """This season's amount in the summary of a team's page, which leaves out a zero."""
    return _dollars(re.search(rf'<td>{label}</td><td class="r"[^>]*>([^<]*)<', page)[1] or "$0")


def _dollars(text):
    """Turn "$59.03M" or "$666,667" into a number."""
    number = float(text.strip("$M").replace(",", ""))
    return round(number * 1_000_000 if text.endswith("M") else number)
