"""Reads the NBA's official injury report, a PDF the league republishes every 15 minutes.

Only nba_data uses this file. It is separate because reading a PDF table is a job of its own.
"""

import re
from datetime import timedelta
from io import BytesIO
from zoneinfo import ZoneInfo

import requests
from pypdf import PdfReader

REPORT_URL = "https://ak-static.cms.nba.com/referee/injury/Injury-Report_{:%Y-%m-%d_%I_%M%p}.pdf"
MINUTES_BETWEEN_REPORTS = 15
REPORTS_TO_TRY = 8

# The first word of each column's heading, left to right, and what we call that column.
COLUMNS = {
    "Date": "date",
    "Time": "time",
    "Matchup": "matchup",
    "Team": "team",
    "Player": "player",
    "Current": "status",
    "Reason": "reason",
}
TITLE_WORDS = 9  # "Injury Report: 12/13/26 11:00 PM" and "Page 1 of 9" start every page
HEADING_WORDS = 11  # "Game Date Game Time Matchup ..." follows on the first page only


def fetch(as_of, timeout):
    """Return the report in force at a given time as rows of date, team, player, status, reason."""
    words = _words(PdfReader(BytesIO(_download(as_of, timeout))))
    headings, words = words[:HEADING_WORDS], words[HEADING_WORDS:]
    # "Game Date" and "Game Time" begin with the word "Game", so those columns start there.
    starts = {}
    previous = None
    for x, word in headings:
        if word in COLUMNS:
            starts[COLUMNS[word]] = previous[0] if word in ("Date", "Time") else x
        previous = (x, word)
    order = list(COLUMNS.values())

    rows = []
    current = None
    for x, word in words:
        column = max((name for name in order if starts[name] <= x + 1), key=order.index)
        # Words arrive row by row, left to right, so moving back left means a new row.
        if current is None or order.index(column) < order.index(current):
            rows.append({name: [] for name in order})
        rows[-1][column].append(word)
        current = column

    return _fill_down([{name: _join(row[name]) for name in order} for row in rows])


def _download(as_of, timeout):
    as_of = as_of.astimezone(ZoneInfo("America/New_York"))
    report_time = as_of - timedelta(minutes=as_of.minute % MINUTES_BETWEEN_REPORTS)
    for _ in range(REPORTS_TO_TRY):
        response = requests.get(REPORT_URL.format(report_time), timeout=timeout)
        if response.ok:
            return response.content
        report_time -= timedelta(minutes=MINUTES_BETWEEN_REPORTS)
    response.raise_for_status()


def _words(pdf):
    """Return every word in the table as (distance from the left edge, word)."""
    words = []
    for page in pdf.pages:
        page_words = []

        def collect(text, _, position, *__):
            if text.strip():
                page_words.append((position[4], text.strip()))

        page.extract_text(visitor_text=collect)
        words += page_words[TITLE_WORDS:]
    return words


def _join(words):
    """Join words into text, closing the gap in names split at a hyphen ("Jackson- Davis")."""
    return re.sub(r"(\w)- ", r"\1-", " ".join(words))


def _fill_down(rows):
    """The report prints a date or team once, above all of its rows. Repeat it on every row."""
    for above, row in zip(rows, rows[1:]):
        row["date"] = row["date"] or above["date"]
        row["team"] = row["team"] or above["team"]
    return rows
