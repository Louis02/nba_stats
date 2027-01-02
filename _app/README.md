# NBA Stats

A personal NBA stats app. It runs on your Mac and opens in your browser.

**Start:** double-click `Start NBA Stats.command` once. The Mac then keeps the app running, also after a restart.
**Stop:** double-click `Stop NBA Stats.command`. It stays off until you start it again.
**On your phone:** open the link shown by Start in Safari, on the same Wi-Fi, and add it to the Home Screen.
The Mac has to be on and awake. Start keeps it awake while it is plugged in and its lid is open.

## How it's organized

| File | Job |
|---|---|
| `nba_data.py` | Gets stats from NBA.com and saves a copy (pages show it right away, and it is refreshed when over 15 minutes old) |
| `injury_report.py` | Reads the NBA's official injury report (a PDF) for `nba_data.py` |
| `cap_sheets.py` | Reads every team's salaries and contracts from JJNBA's web pages for `nba_data.py` |
| `predictions.py` | What is expected of each game, for `nba_data.py`: reads ESPN's own prediction, the betting odds, and when players who are hurt should be back |
| `estimates.py` | Rates every player, and estimates from who can play by how much each coming game will be won, for `nba_data.py` |
| `rosters.py` | Reads who is on each team from ESPN for `nba_data.py`, because NBA.com lists a trade only once it is official |
| `team_colors.py` | Picks two teams' colors for `nba_data.py`, so that they show up and can be told apart, also when both teams are red |
| `draft.py` | Compares the players of each draft by their careers, and works out the chances in the draft lottery, for `nba_data.py` |
| `graphs.py` | The ready-made graphs of players and teams, in groups, and the stats that can be put on a graph |
| `app.py` | One short function per page |
| `online_copy.py` | Puts a copy of every page online (GitHub Pages) every 15 minutes while the app runs, and right after a change to the app is committed, so a phone can open it when the Mac is off. The code and saved stats go along, so that GitHub renews the scores, schedule, injury report, trades, and the game, team and player pages by itself (`online_scores.yml`) while the Mac is off, all day: each of its runs starts the next |
| `templates/` | What each page shows; every page builds on `base.html`, the team page's tabs (Players, Stats, Schedule and Salary cap) on `team_tabs.html`, and the player page's tabs (Profile and Stats) on `player_tabs.html`. `teams.html` is the first page: the standings by conference, division or for the whole league. `players.html` shows players as cards, on team and game pages. `search.html` is the Search tab, and `choices.html` has the lists of stats and seasons that it shares with the Graphs tab. `team_schedule.html` is all of a team's games. `spans.html` is the choice of a season, its playoffs, the last games or a whole career, above the averages of a player or team and the rankings. `schedule.html` shows one day's games (each a card from `game_card.html`, with where to watch it), the tabs of one game's page are on `game_tabs.html`: `game.html` for its box score, or before tip-off a preview, `game_stats.html` for the two teams' stats and `game_odds.html` for the predictions and odds, with `compare.html` for two teams next to each other, as numbers or as bars in their colors, `rankings.html` ranks players or teams by one stat, which is the Stats tab, `stats_tabs.html` is the choice between the two, `graphs.html` is the Graphs tab, for players and for teams, and the Draft tab has `draft.html` for one year, `draft_team.html`, `draft_worth.html` for what each pick is worth and `draft_lottery.html`, which share `draft_tabs.html` and `draft_picks.html` |
| `static/style.css` | All colors (a dark and a light set at the top), spacing and layout |
| `static/tables.js` | Sorts any stats table when a column header is clicked, highlights a clicked row, and opens a season's rankings when a stat is double-clicked or double-tapped |
| `static/spans.js` | Shows the season, playoffs or last games that was chosen on a player's or team's Stats page, from the table on that page |
| `static/graphs.js` | Draws the graphs, from the numbers it gets as JSON files (`/graphs/players/2026-27.json` for a season, `/graphs/players/games/points.json` for a stat game by game, `seasons` for one season by season) |
| `static/search.js` | The Search tab: finds players and teams by name in one file (`/search/names.json`), also with a spelling mistake, and lists the players who fit a description, such as "guards over 20 points" or "most blocks in the 1990s", from the numbers of the graphs. The filters only write in the search box. Remembers what was opened last, on that device |
| `static/search_words.js` | Understands such a description, by fixed rules |
| `static/search_vocabulary.js` | The words and phrases it knows: nicknames, kinds of players such as "young" or "stretch big" with the numbers they stand for, times, and what the app has no numbers for |
| `static/shared.js` | What the scripts of the Graphs and Search tabs both use |
| `static/theme.js` | Dark by default, and the button that switches to light and remembers it |
| `static/touch.js` | What a phone needs instead of a mouse: showing the chosen stat, and getting the latest whenever the app is opened |
| `static/manifest.json` | Makes the Home Screen icon open like an app, on the Teams page |
| `static/icon.png` | The app's icon on an iPhone's Home Screen |
| `tests/` | Checks the app with real NBA.com answers saved in `tests/samples/`, without going online |

The app's folder is `~/NBA_stats`, and saved stats and the tools the app runs on are in
`~/Library/Application Support/NBA Stats/`. Keep both off the Desktop and out of Documents: iCloud moves
files there off the Mac when its disk is full, and has damaged the app's history. The "Start NBA Stats"
icon on the Desktop is only a shortcut.

Contracts and payrolls come from JJNBA, once a day. It may be reused for free when credited (CC BY 4.0), so keep the
credit from `salary.html` on every page that shows them. Don't switch to Basketball-Reference, ShamSports or Spotrac,
which don't want apps to use their pages without permission or payment.

Predictions come from ESPN, which has no official way to ask for them, so they may stop working one day. It only gives
its own prediction until a game starts, so `_fetch_predictions` keeps what was saved before. The
odds' chance to win is next to ESPN's on the game's Odds tab, with the rest of the odds.

A team's schedule (`team_schedule.html`) shows the spread from the odds for the games to come. Those without odds get an
estimate (`estimates.py`), worked out for all games at once and only once a day, on the Mac. It rates the players by their
box scores of this and last season and by who won with them, and leaves out who is hurt until the day ESPN expects them back.
The projected record adds up the chances to win the games to come, which follow from the same numbers.

NBA.com blocks anyone who asks too fast. Use one request for the whole league where there is one,
and always go through `_load` in `nba_data.py`. Pages share what it returns, so build on it and never change it. When what is saved changes, raise `SAVED_FORMAT` there,
or if it's only one kind of stats, save it under a new name, so that the rest isn't fetched again.

The online copy is made by following links from the first page, using saved stats only. So every page needs a link
to it, with its choices in the address's path: what follows a `?` is only seen by scripts there. Templates can check
`online` where the copy must differ. `save_everything` in `nba_data.py` slowly saves what nobody has opened yet;
add new kinds of stats there. A player whose own stats aren't saved yet gets a shorter page, made from the league's
tables (`_player_from_tables`). The copy is in `online_copy`, next to the saved stats folder, and nothing is uploaded
until that folder is a git repository connected to GitHub.

To add a graph: add it to a group in `graphs.py`, as one of its four kinds: two stats against each other (`_map`),
a ranking (`_rank`), over time (`_time`), or side by side. If it needs a new stat, describe that in `STATS` there, and
get it from NBA.com's tables in `PLAYER_TABLES` or `TEAM_TABLES` in `nba_data.py`, or work it out in
`_player_graph_numbers` or `_team_graph_numbers`. A stat for each game comes from the saved box scores, through
`_game_numbers`. Each ready-made graph has its own address, so the Back button and shared links work.

Averages cover a "span": a season, its playoffs (`PLAYOFFS`), the last 5, 10 or 20 games (`LAST_GAMES`), or a whole career. `_averages` and
`_team_averages` take any of them, and so do the rankings, graphs and search, so another span only has to be added there
and in `_spans`. The last games come from the saved box scores, and careers from the saved seasons, so neither asks
NBA.com for more. Seasons and careers never include playoffs. Those can be chosen wherever a season can, but aren't
in the table with every season, where their rows are hidden for `spans.js`. NBA.com's points allowed in the paint isn't in a box score, so the last games don't have it, and
a player's DRTG there is an estimate (see `PLAYER_POSSESSIONS`). NBA.com's own careers are a few days old, so
`_career_to_date` adds the games since then.

Every stats table shows `MAIN_STATS` first, then the `DEFENSE_STATS`, both in `nba_data.py`. Only the split of the
rebounds (`REBOUND_SPLIT`) waits until after the shooting: `_as_shown` sees to that, also for stats saved before. The
`DEFENSE_STATS` come from NBA.com's other tables ("Advanced", "Misc"), which `_joined` adds to the main one; a box
score works out its own.
Shooting always shows as made, tried and accuracy (3PM, 3PA, 3P%), for each of the `SHOTS`, through `_shooting_stats`.

A stat that is added there can also be searched for. How else people call it goes in `ALSO_CALLED` in `graphs.py`. Any other word or phrase goes in a list in `static/search_vocabulary.js`.

The Draft tab gets every pick from NBA.com with one request a day, and the careers from the saved seasons. Players of one
draft are compared by `_career_worth`. NBA.com doesn't say who owns a traded pick, so the
lottery shows each team's own. Each summer, add the lottery's first five to `TOP_FIVE` in `draft.py`, because a team can't win
again and again. The lottery's rules there are for the drafts of 2027 to 2029.

To add a page: add its stats to `nba_data.py`, a page function to `app.py`, and a template that
extends `base.html`. The main tabs come with `base.html`. Phone-only styles are at the end of `style.css`.

The running app notices changed files and restarts itself, so never start a second copy on its port. Only a change
to `requirements.txt` or `Start NBA Stats.command` needs Start to be double-clicked again. If the app doesn't
answer, the reason is in `app.log`, next to the saved stats folder.

After any change, run the tests from this folder, and add one for anything new or fixed:
`~/"Library/Application Support/NBA Stats/venv/bin/python" -m unittest`

The app has to run at home, because NBA.com blocks cloud servers.
