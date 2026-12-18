"""The Graphs tab: the stats there are to choose from, and the ready-made graphs.

static/graphs.js draws them, in any of the VIEWS, with the numbers from the graph functions in nba_data.py.
To add a stat, add it to STATS, named as in nba_data. To add a ready-made graph, add it to a group in GROUPS.
"""

from nba_data import GRAPH_STATS

VIEWS = {
    "map": "Two stats",
    "rank": "Ranking",
    "time": "Over time",
    "duel": "Side by side",
}

BOTH, PLAYERS, TEAMS = ("players", "teams"), ("players",), ("teams",)


def _stat(label, kinds=BOTH, **details):
    """`label` is its name in the menus, and `details` are how to show it:

    `about` says more than the label, on the graph itself, and can differ for "players" and "teams".
    `unit` is "%", "$" (in millions), "height" (in inches) or nothing.
    `decimals` is how many to show, one unless given.
    `signed` shows a plus as well.
    `less_is_better` puts the lowest first, and on the good side of a graph.
    `from_average` starts its bars at the average, because it is never near zero.
    """
    return {"label": label, "kinds": kinds, **details}


# The stats to choose from, as in the menus: {group: {our name in nba_data: how to show it}}.
STATS = {
    "Scoring": {
        "points": _stat("Points", about="Points per game"),
        "points_36": _stat("Points per 36 minutes", PLAYERS),
        "usage": _stat("Usage", PLAYERS, unit="%", about="Usage: team plays they finish while on the floor"),
        "offense": _stat("Offense", about="Points the team scores per 100 possessions", from_average=True),
        "paint_points": _stat("Points in the paint", about="Points in the paint per game"),
        "fast_break_points": _stat("Fast-break points", about="Fast-break points per game"),
        "second_chance_points": _stat("Second-chance points", about="Second-chance points per game"),
        "turnover_points": _stat("Points off turnovers", about="Points after opponent turnovers per game"),
    },
    "Shooting": {
        "true_shooting": _stat("True shooting", unit="%", about="True shooting: accuracy that counts 2s, 3s and free throws", from_average=True),
        "shooting": _stat("Shooting, 3s count extra", unit="%", about="Shooting accuracy, with 3s counting extra", from_average=True),
        "shots": _stat("Shots tried", about="Shots tried per game"),
        "shots_made": _stat("Shots made", about="Shots made per game"),
        "shot_percent": _stat("Field goal accuracy", unit="%", about="Shots that go in", from_average=True),
        "threes": _stat("3-pointers tried", about="3-pointers tried per game"),
        "threes_made": _stat("3-pointers made", about="3-pointers made per game"),
        "three_percent": _stat("3-point accuracy", unit="%", about="3-pointers that go in", from_average=True),
        "free_throw_tries": _stat("Free throws tried", about="Free throws tried per game"),
        "free_throws_made": _stat("Free throws made", about="Free throws made per game"),
        "free_throw_percent": _stat("Free throw accuracy", unit="%", about="Free throws that go in", from_average=True),
        "free_throws": _stat("Free throws per 100 shots", TEAMS, about="Free throws tried for every 100 shots", from_average=True),
        "fouls_drawn": _stat("Fouls drawn", PLAYERS, about="Fouls drawn per game"),
    },
    "Passing and ball control": {
        "assists": _stat("Assists", about="Assists per game"),
        "assists_36": _stat("Assists per 36 minutes", PLAYERS),
        "assist_share": _stat("Assist share", PLAYERS, unit="%", about="Teammates' baskets they assist while on the floor"),
        "turnovers": _stat("Turnovers", about="Turnovers per game", less_is_better=True),
        "turnover_share": _stat("Turnover rate", TEAMS, unit="%", about="Own possessions ended by a turnover", less_is_better=True, from_average=True),
    },
    "Rebounds": {
        "rebounds": _stat("Rebounds", about="Rebounds per game"),
        "offensive_boards": _stat("Offensive rebounds", about="Offensive rebounds per game"),
        "defensive_boards": _stat("Defensive rebounds", about="Defensive rebounds per game"),
        "rebounds_36": _stat("Rebounds per 36 minutes", PLAYERS),
        "offensive_rebounds": _stat("Own misses rebounded", unit="%", from_average=True),
        "defensive_rebounds": _stat("Opponent misses rebounded", unit="%", from_average=True),
        "all_rebounds": _stat("Share of all rebounds", unit="%", from_average=True),
    },
    "Defense": {
        "steals": _stat("Steals", about="Steals per game"),
        "blocks": _stat("Blocks", about="Blocks per game"),
        "defense": _stat("Defense", about="Points the team allows per 100 possessions", less_is_better=True, from_average=True),
        "shooting_allowed": _stat("Opponent shooting", TEAMS, unit="%", about="Opponent shooting accuracy, with 3s counting extra", less_is_better=True, from_average=True),
        "turnovers_forced": _stat("Turnovers forced", TEAMS, unit="%", about="Opponent possessions ended by a turnover", from_average=True),
        "threes_allowed": _stat("Opponent 3s tried", TEAMS, about="Opponent 3-pointers tried per game", less_is_better=True, from_average=True),
        "three_percent_allowed": _stat("Opponent 3-point accuracy", TEAMS, unit="%", about="Opponent 3-pointers that go in", less_is_better=True, from_average=True),
        "free_throws_allowed": _stat("Opponent free throws per 100 shots", TEAMS, about="Opponent free throws for every 100 shots", less_is_better=True, from_average=True),
        "paint_points_allowed": _stat("Paint points allowed", about="Points the team allows in the paint", less_is_better=True, from_average=True),
        "fast_break_points_allowed": _stat("Fast-break points allowed", TEAMS, about="Fast-break points allowed per game", less_is_better=True),
        "second_chance_points_allowed": _stat("Second-chance points allowed", TEAMS, about="Second-chance points allowed per game", less_is_better=True),
        "turnover_points_allowed": _stat("Points allowed off turnovers", TEAMS, about="Points allowed after own turnovers per game", less_is_better=True),
    },
    "Winning and impact": {
        "wins": _stat("Games won", TEAMS, unit="%"),
        "net": _stat("Net rating", about="Net rating: how far the team is ahead per 100 possessions", signed=True),
        "plus_minus": _stat("Plus-minus", about="Plus-minus: how far the team is ahead per game", signed=True),
        "game_score": _stat("Game Score", PLAYERS, about="Game Score: the whole box score in one number"),
        "double_doubles": _stat("Double-doubles", PLAYERS, decimals=0, about="Double-doubles this season"),
        "home_wins": _stat("Home games won", TEAMS, unit="%"),
        "road_wins": _stat("Road games won", TEAMS, unit="%"),
        "close_wins": _stat("Close games won", TEAMS, unit="%", about="Games won that were decided by 3 points or fewer"),
        "wins_against_winners": _stat("Games won against good teams", TEAMS, unit="%", about="Games won against teams with a winning record"),
    },
    "Style": {
        "pace": _stat("Pace", TEAMS, about="Possessions per game", from_average=True),
        "paint_share": _stat("Points from the paint", unit="%", about="Share of points from the paint", from_average=True),
        "three_share": _stat("Points from 3s", unit="%", about="Share of points from 3s", from_average=True),
        "mid_range_share": _stat("Points from mid-range", unit="%", about="Share of points from 2s outside the paint", from_average=True),
        "assisted_share": _stat("Assisted baskets", unit="%", about="Made shots that came from an assist", from_average=True),
    },
    "Lately": {
        "recent_points": _stat("Points, last 10", PLAYERS, about="Points per game in their last 10 games"),
        "points_change": _stat("Points, last 10 vs. season", PLAYERS, about="Points per game in their last 10 games, against their whole season", signed=True),
        "recent_game_score": _stat("Game Score, last 10", PLAYERS, about="Game Score in their last 10 games"),
        "game_score_change": _stat("Game Score, last 10 vs. season", PLAYERS, about="Game Score in their last 10 games, against their whole season", signed=True),
        "points_high": _stat("Best scoring game", PLAYERS, decimals=0, about="Most points in a game this season"),
        "points_spread": _stat("Ups and downs in scoring", PLAYERS, about="How much their points go up and down from game to game"),
        "recent_net": _stat("Net rating, last 10", TEAMS, about="Net rating in the last 10 games", signed=True),
        "recent_offense": _stat("Offense, last 10", TEAMS, about="Points scored per 100 possessions, last 10 games", from_average=True),
        "recent_defense": _stat("Defense, last 10", TEAMS, about="Points allowed per 100 possessions, last 10 games", less_is_better=True, from_average=True),
        "net_change": _stat("Net rating, last 10 vs. season", TEAMS, about="Net rating in the last 10 games, against the whole season", signed=True),
        "offense_change": _stat("Offense, last 10 vs. season", TEAMS, about="Change in points scored per 100 possessions", signed=True),
        "defense_change": _stat("Defense, last 10 vs. season", TEAMS, about="Change in points allowed per 100 possessions", signed=True, less_is_better=True),
    },
    "Playing time, age and money": {
        "minutes": _stat("Minutes", PLAYERS, about="Minutes per game"),
        "games": _stat("Games played", PLAYERS, decimals=0),
        "age": _stat("Age", PLAYERS, decimals=0),
        "experience": _stat("NBA season", PLAYERS, decimals=0, about="Which season since they came into the NBA"),
        "height": _stat("Height", PLAYERS, unit="height", decimals=0),
        "draft_pick": _stat("Draft pick", PLAYERS, decimals=0, about="Draft pick (1 is the first)", less_is_better=True),
        "salary": _stat("Salary", PLAYERS, unit="$", about="Salary this season, in millions"),
        "payroll": _stat("Payroll", TEAMS, unit="$", about="Payroll this season, in millions", from_average=True),
    },
}

# What else people call the stats of players, for the Search tab. It also knows their labels above, and the short names
# from nba_data, such as "3P%".
ALSO_CALLED = {
    "points": "point, ppg, score, scores, scored, scoring, scorer, scorers",
    "points_36": "points per 36",
    "usage": "usage rate, usg",
    "offense": "offensive rating, ortg",
    "paint_points": "paint points",
    "fast_break_points": "fastbreak points, transition points",
    "true_shooting": "true shooting percentage, ts",
    "shooting": "effective field goal percentage, effective shooting, efg, efg%",
    "shots": "shots, shot attempts, field goal attempts",
    "shots_made": "field goals, field goals made, baskets",
    "shot_percent": "shooting, shooting percentage, field goal percentage, field goal %, from the field",
    "threes": "threes tried, 3s tried, 3-point attempts, three point attempts, threes attempted",
    "threes_made": "3s, threes, 3pt, 3pts, 3-pointer, three pointer, three pointers, 3-pointers, 3s made, threes made, from 3, from three, from deep, on threes, on 3s",
    "three_percent": "3pt%, 3-point, three point, 3-point %, 3-point percentage, three point percentage, three point accuracy, 3-point shooting, three point shooting, 3-point shooter, 3-point shooters, three point shooter, three point shooters",
    "free_throw_tries": "free throw attempts",
    "free_throws_made": "free throws",
    "free_throw_percent": "free throw percentage, free throw %, free throw shooting, free throw shooter, free throw shooters, from the line",
    "assists": "assist, asts, apg, passing, passer, passers, dimes",
    "assists_36": "assists per 36",
    "turnovers": "turnover",
    "rebounds": "rebound, rebs, rpg, boards, rebounding, rebounder, rebounders",
    "offensive_boards": "offensive rebound, offensive boards",
    "defensive_boards": "defensive rebound, defensive boards",
    "rebounds_36": "rebounds per 36",
    "steals": "steal, stls, spg",
    "blocks": "block, blks, bpg, blocked shots, shot blocking, shot blocker, shot blockers",
    "defense": "defensive rating, defender, defenders",
    "net": "net",
    "double_doubles": "double-double",
    "minutes": "minute, mins, mpg",
    "games": "gp",
    "age": "years old, year old, year olds, years, aged",
    "height": "feet, foot, footer, footers",
    "draft_pick": "pick, picks, draft picks, drafted",
    "salary": "salaries, paid, contract",
}

# What the side-by-side view compares.
DUEL_STATS = {
    "players": ("points", "true_shooting", "threes_made", "assists", "turnovers", "rebounds", "steals", "blocks", "plus_minus", "game_score"),
    "teams": ("offense", "defense", "true_shooting", "threes_made", "assists", "turnovers", "rebounds", "steals", "blocks", "pace", "wins"),
}


def _map(title, note, x, y, corners):
    """A graph of two stats. `corners` describe who is at the top left, top right, bottom left and bottom right."""
    return {"title": title, "note": note, "view": "map", "x": x, "y": y, "corners": corners}


def _rank(title, note, stat):
    return {"title": title, "note": note, "view": "rank", "stat": stat}


def _time(title, note, stat, span, smooth="10"):
    """A graph over time: this season's "games", or the "seasons", by year or, for a "career", from everyone's first.
    `smooth` is how many games each point is the average of, or "season" for all so far."""
    return {"title": title, "note": note, "view": "time", "stat": stat, "span": span, "smooth": smooth}


# The ready-made graphs, in groups that each answer one question. The first one is what the tab opens with.
GROUPS = {
    "players": (
        {
            "title": "Scoring",
            "note": "Who scores, and how well?",
            "graphs": {
                "stars": _map("Scoring vs. accuracy", "The best scorers are at the top right: many points without wasting shots.", "points", "true_shooting", ("Few points, accurate", "Many points, accurate", "Few points, misses a lot", "Many points, misses a lot")),
                "top-scorers": _rank("Top scorers", "Points per game.", "points"),
                "workload": _map("Workload vs. accuracy", "Who stays accurate with the ball in their hands all the time?", "usage", "true_shooting", ("Small role, accurate", "Carries the team well", "Small role, misses a lot", "Carries too much")),
                "sparks": _map("Scoring in few minutes", "The top left scores a lot in little time. Would they do it with more?", "minutes", "points_36", ("Quick scorers", "Stars", "Small roles", "On the floor for other things")),
                "inside-outside": _map("Paint vs. 3s", "Where do a player's points come from?", "three_share", "paint_share", ("Lives in the paint", "Both", "Mid-range and free throws", "Lives by the 3")),
                "self-made": _map("Who makes their own shots?", "At the bottom are players who score without a teammate's pass.", "points", "assisted_share", ("Few points, set up by others", "Many points, set up by others", "Few points, on their own", "Many points, on their own")),
            },
        },
        {
            "title": "Shooting",
            "note": "Who makes their shots?",
            "graphs": {
                "player-threes": _map("3-point shooters", "Who shoots the most 3s, and who makes them?", "threes", "three_percent", ("Few, but accurate", "Many, and accurate", "Few, and inaccurate", "Many, but inaccurate")),
                "sharpest": _rank("Most accurate scorers", "True shooting counts 2s, 3s and free throws. Bars start at the average.", "true_shooting"),
                "player-free-throws": _map("Free throws", "Who gets to the line, and who makes them?", "free_throw_tries", "free_throw_percent", ("Few, but accurate", "Many, and accurate", "Few, and inaccurate", "Many, but inaccurate")),
                "touch": _map("Free throws vs. 3s", "Good free throw shooters usually make 3s too. Who doesn't fit?", "free_throw_percent", "three_percent", ("Only makes 3s", "Pure shooters", "Struggling shooters", "Should make more 3s")),
            },
        },
        {
            "title": "Passing and all-round",
            "note": "Who does more than score?",
            "graphs": {
                "scorer-passer": _map("Points vs. assists", "Who scores, who passes, and who does both?", "points", "assists", ("Passers", "Do it all", "Other jobs", "Scorers")),
                "ball-security": _map("Assists vs. turnovers", "Who finds teammates without losing the ball?", "assists", "turnovers", ("Careful, few assists", "Careful, many assists", "Careless, few assists", "Many of both")),
                "all-round": _rank("Best all-round", "Game Score puts the whole box score in one number. About 10 is average for a starter.", "game_score"),
                "doubles": _rank("Double-doubles", "Games with 10 or more in two stats.", "double_doubles"),
            },
        },
        {
            "title": "Defense and rebounds",
            "note": "Who gets the ball back?",
            "graphs": {
                "player-steals-blocks": _map("Steals vs. blocks", "Who takes the ball, and who protects the basket?", "steals", "blocks", ("Blocks only", "Plenty of both", "Few of either", "Steals only")),
                "glass": _map("Rebounding at both ends", "Shares of the misses they rebound while on the floor.", "offensive_rebounds", "defensive_rebounds", ("Defense only", "Good at both", "Few of either", "Offense only")),
                "tall": _map("Height vs. rebounds", "Tall players get more rebounds. Who gets more than their height says?", "height", "rebounds_36", ("Rebounds bigger than they are", "Tall, and rebounds", "Small, few rebounds", "Tall, few rebounds")),
            },
        },
        {
            "title": "Impact",
            "note": "Is the team better with them on the floor?",
            "graphs": {
                "both-ends": _map("Offense vs. defense", "How the team does at each end while they play. The best are at the top right.", "offense", "defense", ("Defense only", "Good at both", "Struggling at both", "Offense only")),
                "most-ahead": _rank("Biggest plus-minus", "How far their team is ahead while they play, per game.", "plus_minus"),
                "numbers-winning": _map("Good numbers, winning numbers", "Who has a big box score, and does it help the team?", "game_score", "net", ("Helps without the numbers", "Big numbers that help", "Few of either", "Big numbers, team behind")),
            },
        },
        {
            "title": "Hot and cold",
            "note": "Who is on a run, and who is steady?",
            "graphs": {
                "hot": _rank("Heating up", "Points per game in their last 10 games, against their whole season.", "points_change"),
                "scoring-race": _time("Scoring race", "Season averages after each game.", "points", "games", smooth="season"),
                "steady": _map("Steady or streaky", "The bottom right scores a lot, and does it every night.", "points", "points_spread", ("Few points, streaky", "Many points, streaky", "Few points, steady", "Many points, steady")),
                "best-game": _rank("Best game this season", "Most points in one game.", "points_high"),
            },
        },
        {
            "title": "Money, age and careers",
            "note": "Who is worth it, and who is on the way up?",
            "graphs": {
                "worth-it": _map("Salary vs. play", "The top left plays better than they are paid.", "salary", "game_score", ("Bargains", "Paid like stars, play like stars", "Paid little, plays little", "Overpaid")),
                "young-old": _map("Age vs. points", "Who is young and already scoring, and who is still going?", "age", "points", ("Young stars", "Still going strong", "Young, still learning", "Older, smaller role")),
                "draft": _map("Draft pick vs. play", "The top left was picked late and plays well.", "draft_pick", "game_score", ("Steals of the draft", "Good high picks", "Late picks, small roles", "High picks still to show it")),
                "careers": _time("Careers compared", "Points per game, from everyone's first season on.", "points", "career"),
            },
        },
    ),
    "teams": (
        {
            "title": "Winning",
            "note": "Who is good, and when do they win?",
            "graphs": {
                "offense-defense": _map("Offense vs. defense", "The best teams are at the top right.", "offense", "defense", ("Good defense only", "Good at both", "Struggling at both", "Good offense only")),
                "net-rating": _rank("Net rating", "How much each team outscores its opponents by, per 100 possessions.", "net"),
                "wins": _map("Wins vs. net rating", "Which teams win more, or less, than their scoring says they should?", "net", "wins", ("Lucky wins", "Winning a lot", "Losing a lot", "Unlucky losses")),
                "close-games": _map("Close games", "Who wins the games decided by 3 points or fewer?", "wins", "close_wins", ("Better when it's close", "Winning, close or not", "Losing, close or not", "Worse when it's close")),
                "home-road": _map("Home vs. road", "Who needs their own fans, and who wins anywhere?", "home_wins", "road_wins", ("Better on the road", "Good anywhere", "Struggling anywhere", "Better at home")),
                "against-winners": _rank("Against good teams", "Games won against teams with a winning record.", "wins_against_winners"),
                "money-wins": _map("Payroll vs. wins", "Who gets the most out of their money? The top left wins without spending much.", "payroll", "wins", ("Winning on a budget", "Paying to win", "Cheap, and losing", "Expensive, and losing")),
            },
        },
        {
            "title": "Over time",
            "note": "Who is getting better or worse, this season and through history?",
            "graphs": {
                "season-so-far": _time("The season so far", "Net rating over every 10 games. Search for any team to follow it.", "net", "games"),
                "history": _time("Through the years", "Games won in every season. Search for any team to see its history.", "wins", "seasons"),
                "threes-history": _time("How 3s took over", "3-pointers tried per game, season by season.", "threes", "seasons"),
                "heating-up": _rank("Heating up, cooling off", "Net rating in the last 10 games, against the whole season.", "net_change"),
                "season-lately": _map("Season vs. last 10", "Who is good now, whatever their season looks like?", "net", "recent_net", ("Turning it around", "Good all season", "Struggling all season", "In a slump")),
                "lately": _map("Last 10: offense vs. defense", "The best teams right now are at the top right.", "recent_offense", "recent_defense", ("Good defense only", "Good at both", "Struggling at both", "Good offense only")),
                "what-changed": _map("What changed", "Is it the offense or the defense that got better or worse?", "offense_change", "defense_change", ("Better defense", "Better at both", "Worse at both", "Better offense")),
            },
        },
        {
            "title": "Offense",
            "note": "Who scores best, and how?",
            "graphs": {
                "best-offenses": _rank("Best offenses", "Points scored per 100 possessions. Bars start at the average.", "offense"),
                "shots-turnovers": _map("Shooting vs. turnovers", "The two biggest parts of a good offense: making shots, and not losing the ball first.", "shooting", "turnover_share", ("Careful, shoots badly", "Careful, shoots well", "Careless, shoots badly", "Careless, shoots well")),
                "ball-control": _map("Assists vs. turnovers", "Who shares the ball without losing it?", "assists", "turnovers", ("Careful, few assists", "Careful, many assists", "Careless, few assists", "Careless, many assists")),
                "easy-points": _map("Easy points", "Who scores close to the basket, and who scores before the defense is ready?", "paint_points", "fast_break_points", ("Fast breaks only", "Plenty of both", "Few of either", "Paint only")),
            },
        },
        {
            "title": "Defense",
            "note": "Who stops opponents, and how?",
            "graphs": {
                "best-defenses": _rank("Best defenses", "Points allowed per 100 possessions, fewest first. Bars start at the average.", "defense"),
                "stops": _map("Bad shots vs. turnovers", "Does a defense force misses, take the ball away, or both?", "turnovers_forced", "shooting_allowed", ("Forces misses", "Does both", "Does neither", "Forces turnovers")),
                "steals-blocks": _map("Steals vs. blocks", "Who takes the ball, and who protects the basket?", "steals", "blocks", ("Blocks only", "Plenty of both", "Few of either", "Steals only")),
                "threes-allowed": _map("3s allowed", "Who lets opponents shoot 3s, and do those go in?", "threes_allowed", "three_percent_allowed", ("Many, but they miss", "Few, and they miss", "Many, and they go in", "Few, but they go in")),
                "easy-points-allowed": _map("Easy points allowed", "Who guards the basket, and who gets back in time?", "paint_points_allowed", "fast_break_points_allowed", ("Gets back in time", "Good at both", "Struggling at both", "Guards the paint")),
                "free-throws-allowed": _rank("Free throws allowed", "Opponent free throws for every 100 shots they take, fewest first.", "free_throws_allowed"),
            },
        },
        {
            "title": "Shooting",
            "note": "Who makes their shots?",
            "graphs": {
                "true-shooting": _rank("True shooting", "Shooting accuracy that counts 2s, 3s and free throws. Bars start at the average.", "true_shooting"),
                "threes": _map("3-point shooting", "Who shoots the most 3s, and who makes them?", "threes", "three_percent", ("Few, but accurate", "Many, and accurate", "Few, and inaccurate", "Many, but inaccurate")),
                "free-throws": _map("Free throws", "Who gets to the line, and who makes them?", "free_throws", "free_throw_percent", ("Few, but accurate", "Many, and accurate", "Few, and inaccurate", "Many, but inaccurate")),
                "shooting-battle": _map("Own vs. opponent shooting", "Who shoots better than the teams they play?", "shooting", "shooting_allowed", ("Opponents miss", "Wins the battle", "Loses the battle", "Shoots well")),
            },
        },
        {
            "title": "Rebounds and turnovers",
            "note": "Who gets extra chances to score?",
            "graphs": {
                "rebounding": _map("Rebounding", "Who gets the ball back after a miss, at each end of the court?", "offensive_rebounds", "defensive_rebounds", ("Good on defense only", "Good at both", "Struggling at both", "Good on offense only")),
                "best-rebounders": _rank("Best rebounding teams", "How many of all the rebounds in its games a team gets. Bars start at the average.", "all_rebounds"),
                "second-chances": _map("Second chances", "Points right after an offensive rebound: who scores them, and who gives them up?", "second_chance_points", "second_chance_points_allowed", ("Gives up few", "Good at both", "Struggling at both", "Scores many")),
                "turnover-battle": _map("Turnover battle", "Who takes the ball away more than they lose it?", "turnovers_forced", "turnover_share", ("Careful only", "Wins the battle", "Loses the battle", "Forces many only")),
                "turnover-points": _map("Points from turnovers", "Who makes opponents pay for mistakes, and who pays for their own?", "turnover_points", "turnover_points_allowed", ("Gives up few", "Good at both", "Struggling at both", "Scores many")),
            },
        },
        {
            "title": "Pace and style",
            "note": "How does each team like to play?",
            "graphs": {
                "pace": _map("Pace vs. offense", "Does playing fast help a team score?", "pace", "offense", ("Slow, scores well", "Fast, scores well", "Slow, struggles to score", "Fast, struggles to score")),
                "paint-threes": _map("Paint vs. 3s", "Where do a team's points come from?", "three_share", "paint_share", ("Lives in the paint", "Both", "Other ways to score", "Lives by the 3")),
                "mid-range": _rank("Mid-range", "Points from 2s outside the paint, as a share of all points. Bars start at the average.", "mid_range_share"),
                "passing": _rank("Passing", "Made shots that came from an assist. Bars start at the average.", "assisted_share"),
            },
        },
    ),
}


def stats_of(kind):
    """The STATS there are for "players" or "teams", without the groups that are empty."""
    groups = {group: {name: stat for name, stat in stats.items() if kind in stat["kinds"]} for group, stats in STATS.items()}
    return {group: stats for group, stats in groups.items() if stats}


def for_script(kind):
    """What static/graphs.js needs to know, besides the numbers."""
    return {
        "kind": kind,
        "stats": {name: stat for stats in stats_of(kind).values() for name, stat in stats.items()},
        "graphs": {name: graph for group in GROUPS[kind] for name, graph in group["graphs"].items()},
        "first": next(iter(GROUPS[kind][0]["graphs"])),
        "duel": DUEL_STATS[kind],
    }


def for_search():
    """What static/search.js needs to know about the stats of players, besides the numbers."""
    stats = {name: stat for stats in stats_of("players").values() for name, stat in stats.items()}
    return {
        "stats": {
            name: stat
            | {
                "short": GRAPH_STATS.get(name, stat["label"]),
                "words": [stat["label"], *filter(None, (GRAPH_STATS.get(name), *ALSO_CALLED.get(name, "").split(", ")))],
            }
            for name, stat in stats.items()
        }
    }
