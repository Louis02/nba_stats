"""Puts a copy of the app online, so that a phone can open it anywhere, also when the Mac is off.

The copy is every page whose stats are saved, as plain files in FOLDER. Git uploads them to GitHub Pages.
Nothing happens until FOLDER is connected to a GitHub repository.

The app's code and saved stats go along in CODE, so that GitHub's computers can renew the scores and the
schedule, and the teams after a trade, while the Mac is off (see online_scores.yml). NBA.com blocks them from everything else.
"""

import fcntl
import logging
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime
from html import unescape
from pathlib import Path
from threading import Thread
from urllib.parse import unquote, urlsplit

import nba_data

FOLDER = nba_data.SAVED_STATS.parent / "online_copy"
FIRST_COPY_AFTER_SECONDS = 60  # Leaves time to get the latest stats first.
COPY_EVERY_SECONDS = 15 * 60
LOOK_FOR_CHANGES_EVERY_SECONDS = 10
CODE = "_app"  # Where the code and saved stats are, in the copy.
VERSION = f"{CODE}/version"  # Which version of the app made the copy.
GIT_GIVES_UP_AFTER_SECONDS = 10 * 60  # A connection that was lost can otherwise keep an upload waiting forever.
MAC_COPY, SCORES_COPY = "Newest stats", "Newest scores"  # How each kind of upload is labelled.
# GitHub leaves the scores alone for this long after the Mac's upload, since the Mac renews them itself.
MAC_COPY_FRESH_SECONDS = 2 * COPY_EVERY_SECONDS

# A link to another page or file of the app, or a choice in a list of pages: which kind, the path, and what follows it.
LINK = re.compile(r' (href|src|data-rankings|data-games|data-seasons|data-names|value)="(/[^"?#]*)([^"]*)"')


def keep_online():
    """Renew the online copy for as long as the app is open, and right away when the app itself was changed."""
    copied = (FOLDER / VERSION).read_text() if (FOLDER / VERSION).exists() else None
    if copied == _version():
        nba_data.pause(FIRST_COPY_AFTER_SECONDS)
    saving = None
    while True:
        changed, copied = copied != _version(), _version()
        if (FOLDER / ".git").exists():
            if not changed:  # A change doesn't wait for newer stats. Those follow in the next copy.
                if not (saving and saving.is_alive()):
                    saving = Thread(target=nba_data.save_everything, daemon=True)
                    saving.start()
                nba_data.refresh_league()  # After the Mac was asleep, those are old.
                try:  # Every time, because saving everything takes hours and games finish in the meantime.
                    nba_data.save_scores()
                except nba_data.StatsUnavailable:
                    pass  # The copy is made with the scores there are.
            # A separate program, because it uses saved stats only while the app keeps getting new ones.
            if subprocess.run([sys.executable, __file__]).returncode:
                logging.warning("Couldn't renew the online copy. Trying again later.")
        until = time.time() + (FIRST_COPY_AFTER_SECONDS if changed else COPY_EVERY_SECONDS)
        while time.time() < until and copied == _version():
            nba_data.pause(LOOK_FOR_CHANGES_EVERY_SECONDS)


def _version():
    """The app's last commit, so that a change only counts once it is finished."""
    return _git(Path(__file__).parent, "rev-parse", "HEAD").strip()


def make(folder, address, only=None):
    """Write every page that links lead to into `folder`, for a site that will be at `address`.

    `only` limits it to the pages whose path starts with one of these. The rest stay as they are.
    """
    from app import app  # Not at the top, because app.py imports this file.

    nba_data.saved_only = True
    app.jinja_env.globals["online"] = True
    app.testing = True  # A page that doesn't work stops the copy, so the last good one stays online.
    browser = app.test_client()
    start = urlsplit(address).path.rstrip("/")

    def path_of(link):
        return unquote(unescape(link)).removeprefix(start)

    def file_of(path):
        return folder / path[1:] if is_file(path) else folder / path[1:] / "index.html"

    def is_file(path):
        """Whether a path is a file by itself, such as a picture or the numbers for the graphs, and not a page."""
        return path.startswith("/static/") or path.endswith(".json")

    pages = {} if only else {"/404": browser.get("/404", base_url=address).text}  # Shown by GitHub for a missing page.
    waiting = list(only or ["/"])
    seen = set(waiting)
    while waiting:
        path = waiting.pop()
        with browser.get(path, base_url=address) as answer:
            if answer.status_code != 200:
                continue  # Its stats aren't saved yet.
            if answer.mimetype != "text/html":
                _write(file_of(path), answer.data)
                continue
            pages[path] = answer.text
        links = {path_of(link) for _, link, _ in LINK.findall(pages[path])} - seen
        if only:
            links = {link for link in links if link.startswith(only)}
        seen |= links
        waiting += links

    def finish(link):
        """Point a link at its file, or make it plain text when there is no such page."""
        kind, target, rest = link.groups()
        path = path_of(target)
        if path.startswith("/static/"):
            return link[0]
        if path not in pages and not file_of(path).exists():
            return ""
        if is_file(path):
            return link[0]
        return f' {kind}="{target.rstrip("/")}/{rest}"'

    for path, page in pages.items():
        file = folder / "404.html" if path == "/404" else file_of(path)
        _write(file, LINK.sub(finish, page).encode())
    _write(folder / ".nojekyll", b"")  # Tells GitHub to use the files as they are.


def _updated(status):
    return status["updated"].strftime("%b %-d, %-I:%M %p")


def _add_code(folder):
    """Put the app's code and saved stats in the copy, for GitHub's computers."""
    code = Path(__file__).parent
    # Starts over, so that files the app no longer has, such as an old .gitignore, don't stay behind.
    shutil.rmtree(folder / CODE, ignore_errors=True)
    for name in subprocess.run(["git", "-C", code, "ls-files"], check=True, capture_output=True, text=True).stdout.split("\n"):
        # Leaves out the tests, and .gitignore, which would keep the saved stats from being uploaded.
        if name and not name.startswith(("tests/", ".")) and (code / name).is_file():
            _write(folder / CODE / name, (code / name).read_bytes())
    for file in nba_data.SAVED_STATS.glob("*.json"):
        _write(folder / CODE / "saved_stats" / file.name, file.read_bytes())
    _write(folder / ".github/workflows/scores.yml", (code / "online_scores.yml").read_bytes())
    # Times are shown in the Mac's time zone, such as America/New_York.
    _write(folder / CODE / "time_zone", Path("/etc/localtime").resolve().as_posix().partition("zoneinfo/")[2].encode())


def make_mac_copy(folder, address):
    """On the Mac: every page, plus what GitHub's computers need to renew the scores."""
    version = _version()  # Before the pages, so that a change made in the meantime isn't taken for copied.
    make(folder, address)
    _, status = nba_data.standings_page("conference")
    _write(folder / "static/updated.txt", f"Updated {_updated(status)}".encode())
    _add_code(folder)
    _write(folder / VERSION, version.encode())


def make_scores(folder, address):
    """On GitHub's computers: renew the schedule, the games, and who is on which team in a copy the Mac made."""
    nba_data.save_scores()
    make(folder, address, only=("/schedule", "/game/", "/team/", "/player/", "/search/names.json"))
    _, status = nba_data.standings_page("conference")
    scores = f"Scores updated {datetime.now():%b %-d, %-I:%M %p}"
    _write(folder / "static/updated.txt", f"{scores} · Other stats {_updated(status)}".encode())


def _write(file, content):
    if not file.exists() or file.read_bytes() != content:
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(content)


def _git(folder, *command):
    return subprocess.run(["git", "-C", folder, *command], check=True, capture_output=True, text=True,
                          timeout=GIT_GIVES_UP_AFTER_SECONDS).stdout


def upload(folder, label):
    """Send what changed to GitHub. Only the newest copy is kept there, so it doesn't grow.

    The Mac's copy replaces anything GitHub's computers sent. Theirs is only sent if the Mac's didn't
    arrive in the meantime.
    """
    _git(folder, "add", "--all")
    first = not _git(folder, "for-each-ref", "refs/heads")
    was = None if first else _git(folder, "rev-parse", "HEAD").strip()
    if _git(folder, "status", "--porcelain"):
        _git(folder, "commit", "--quiet", "--message", label, *([] if first else ["--amend"]))
    force = "--force" if label == MAC_COPY else f"--force-with-lease=main:{was}"
    _git(folder, "push", "--quiet", force, "origin", "HEAD:main")


def _address(folder):
    """Such as git@github.com:name/nba-stats.git, which GitHub shows at https://name.github.io/nba-stats."""
    owner, repository = re.search(r"([^/:]+)/([^/]+?)(?:\.git)?$", _git(folder, "remote", "get-url", "origin").strip()).groups()
    return f"https://{owner.lower()}.github.io/{repository}"


if __name__ == "__main__":
    if sys.argv[1:]:  # On GitHub's computers, in the copy itself.
        folder = Path(__file__).parents[1]
        nba_data.SAVED_STATS = folder / CODE / "saved_stats"
        if sys.argv[1] == "games-on":  # Asks whether to renew the scores again soon.
            nba_data.saved_only = True
            sys.exit(0 if nba_data.games_on() else 1)
        made_at, label = _git(folder, "log", "-1", "--format=%ct %s").strip().split(" ", 1)
        if label == MAC_COPY and time.time() - int(made_at) < MAC_COPY_FRESH_SECONDS:
            sys.exit()
        make_scores(folder, _address(folder))
        upload(folder, SCORES_COPY)
    else:
        # After a change the app restarts, and the copy it was making goes on. This one waits for that, to be the last.
        with open(FOLDER / ".git/copying", "w") as copying:
            fcntl.flock(copying, fcntl.LOCK_EX)
            make_mac_copy(FOLDER, _address(FOLDER))
            upload(FOLDER, MAC_COPY)
