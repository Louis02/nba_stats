"""The team graphs: which ones there are, what each one says, and where everything goes on it.

To add a graph, add it to a group in GROUPS. Its stats are named as in nba_data.team_numbers.
"""

# The stats that are on more than one graph.
OFFENSE = {"stat": "offense", "label": "Points scored per 100 possessions"}
NET = {"stat": "net", "label": "Net rating (points ahead per 100 possessions)"}
WINS = {"stat": "wins", "label": "Games won (%)", "limits": (0, 100)}
SHOOTING = {"stat": "shooting", "label": "Shooting accuracy, with 3s counting extra (%)"}
SHOOTING_ALLOWED = {
    "stat": "shooting_allowed",
    "label": "Opponent shooting accuracy, with 3s counting extra (%, lower is better)",
    "less_is_better": True,
}
TURNOVERS_FORCED = {"stat": "turnovers_forced", "label": "Opponent possessions ended by a turnover (%)"}
TURNOVER_SHARE = {
    "stat": "turnover_share",
    "label": "Own possessions ended by a turnover (%, fewer is better)",
    "less_is_better": True,
}

# The graphs, in groups that each answer one question. A graph's `related` ones are in other groups.
# A graph with `x` and `y` has every team's logo placed by two stats. Its `corners` describe the teams
# at the top left, top right, bottom left and bottom right. The other graphs have a bar for every team,
# which starts at zero, or at the league average when the stat is never below zero.
GROUPS = (
    {
        "title": "Winning",
        "note": "Who is good, and when do they win?",
        "graphs": {
            "offense-defense": {
                "title": "Offense vs. defense",
                "note": "The best teams are at the top right.",
                "x": OFFENSE,
                "y": {
                    "stat": "defense",
                    "label": "Points allowed per 100 possessions (fewer is better)",
                    "less_is_better": True,
                },
                "corners": ("Good defense only", "Good at both", "Struggling at both", "Good offense only"),
                "related": ("best-offenses", "best-defenses", "lately"),
            },
            "net-rating": {
                "title": "Net rating",
                "note": "How much each team outscores its opponents by, per 100 possessions.",
                "stat": "net",
                "format": "%+.1f",
                "related": ("heating-up", "season-lately"),
            },
            "wins": {
                "title": "Wins vs. net rating",
                "note": "Which teams win more, or less, than their scoring says they should?",
                "x": NET,
                "y": WINS,
                "corners": ("Lucky wins", "Winning a lot", "Losing a lot", "Unlucky losses"),
                "related": ("season-lately",),
            },
            "close-games": {
                "title": "Close games",
                "note": "Who wins the games decided by 3 points or fewer?",
                "x": WINS,
                "y": {"stat": "close_wins", "label": "Close games won (%)", "limits": (0, 100)},
                "corners": (
                    "Better when it's close",
                    "Winning, close or not",
                    "Losing, close or not",
                    "Worse when it's close",
                ),
                "related": ("free-throws", "turnover-battle"),
            },
            "home-road": {
                "title": "Home vs. road",
                "note": "Who needs their own fans, and who wins anywhere?",
                "x": {"stat": "home_wins", "label": "Home games won (%)", "limits": (0, 100)},
                "y": {"stat": "road_wins", "label": "Road games won (%)", "limits": (0, 100)},
                "corners": ("Better on the road", "Good anywhere", "Struggling anywhere", "Better at home"),
                "related": ("season-lately",),
            },
            "against-winners": {
                "title": "Against good teams",
                "note": "Games won against teams with a winning record. Bars start at the league average.",
                "stat": "wins_against_winners",
                "format": "%.0f%%",
                "from_average": True,
                "related": ("best-defenses", "shooting-battle"),
            },
        },
    },
    {
        "title": "Offense",
        "note": "Who scores best, and how?",
        "graphs": {
            "best-offenses": {
                "title": "Best offenses",
                "note": "Points scored per 100 possessions. Bars start at the league average.",
                "stat": "offense",
                "format": "%.1f",
                "from_average": True,
                "related": ("offense-defense", "true-shooting", "pace"),
            },
            "shots-turnovers": {
                "title": "Shooting vs. turnovers",
                "note": "The two biggest parts of a good offense: making shots, and not losing the ball first.",
                "x": SHOOTING,
                "y": TURNOVER_SHARE,
                "corners": ("Careful, shoots badly", "Careful, shoots well", "Careless, shoots badly", "Careless, shoots well"),
                "related": ("shooting-battle", "turnover-battle"),
            },
            "ball-control": {
                "title": "Assists vs. turnovers",
                "note": "Who shares the ball without losing it?",
                "x": {"stat": "assists", "label": "Assists per game"},
                "y": {"stat": "turnovers", "label": "Turnovers per game (fewer is better)", "less_is_better": True},
                "corners": ("Careful, few assists", "Careful, many assists", "Careless, few assists", "Careless, many assists"),
                "related": ("passing", "turnover-battle"),
            },
            "easy-points": {
                "title": "Easy points",
                "note": "Who scores close to the basket, and who scores before the defense is ready?",
                "x": {"stat": "paint_points", "label": "Points in the paint per game"},
                "y": {"stat": "fast_break_points", "label": "Fast-break points per game"},
                "corners": ("Fast breaks only", "Plenty of both", "Few of either", "Paint only"),
                "related": ("easy-points-allowed", "paint-threes", "pace"),
            },
        },
    },
    {
        "title": "Defense",
        "note": "Who stops opponents, and how?",
        "graphs": {
            "best-defenses": {
                "title": "Best defenses",
                "note": "Points allowed per 100 possessions, fewest first. Bars start at the league average.",
                "stat": "defense",
                "format": "%.1f",
                "from_average": True,
                "less_is_better": True,
                "related": ("offense-defense", "lately"),
            },
            "stops": {
                "title": "Bad shots vs. turnovers",
                "note": "Does a defense force misses, take the ball away, or both?",
                "x": TURNOVERS_FORCED,
                "y": SHOOTING_ALLOWED,
                "corners": ("Forces misses", "Does both", "Does neither", "Forces turnovers"),
                "related": ("shooting-battle", "turnover-battle"),
            },
            "steals-blocks": {
                "title": "Steals vs. blocks",
                "note": "Who takes the ball, and who protects the basket?",
                "x": {"stat": "steals", "label": "Steals per game"},
                "y": {"stat": "blocks", "label": "Blocks per game"},
                "corners": ("Blocks only", "Plenty of both", "Few of either", "Steals only"),
                "related": ("turnover-points",),
            },
            "threes-allowed": {
                "title": "3s allowed",
                "note": "Who lets opponents shoot 3s, and do those go in?",
                "x": {
                    "stat": "threes_allowed",
                    "label": "Opponent 3-pointers tried per game (fewer is better)",
                    "less_is_better": True,
                },
                "y": {
                    "stat": "three_percent_allowed",
                    "label": "Opponent 3-pointers made (%, lower is better)",
                    "less_is_better": True,
                },
                "corners": ("Many, but they miss", "Few, and they miss", "Many, and they go in", "Few, but they go in"),
                "related": ("threes",),
            },
            "easy-points-allowed": {
                "title": "Easy points allowed",
                "note": "Who guards the basket, and who gets back in time?",
                "x": {
                    "stat": "paint_points_allowed",
                    "label": "Points allowed in the paint per game (fewer is better)",
                    "less_is_better": True,
                },
                "y": {
                    "stat": "fast_break_points_allowed",
                    "label": "Fast-break points allowed per game (fewer is better)",
                    "less_is_better": True,
                },
                "corners": ("Gets back in time", "Good at both", "Struggling at both", "Guards the paint"),
                "related": ("easy-points", "second-chances"),
            },
            "free-throws-allowed": {
                "title": "Free throws allowed",
                "note": "Opponent free throws for every 100 shots they take, fewest first. Bars start at the league average.",
                "stat": "free_throws_allowed",
                "format": "%.1f",
                "from_average": True,
                "less_is_better": True,
                "related": ("free-throws",),
            },
        },
    },
    {
        "title": "Shooting",
        "note": "Who makes their shots?",
        "graphs": {
            "true-shooting": {
                "title": "True shooting",
                "note": "Shooting accuracy that counts 2s, 3s and free throws. Bars start at the league average.",
                "stat": "true_shooting",
                "format": "%.1f%%",
                "from_average": True,
                "related": ("best-offenses", "shots-turnovers"),
            },
            "threes": {
                "title": "3-point shooting",
                "note": "Who shoots the most 3s, and who makes them?",
                "x": {"stat": "threes", "label": "3-pointers tried per game"},
                "y": {"stat": "three_percent", "label": "3-pointers made (%)"},
                "corners": ("Few, but accurate", "Many, and accurate", "Few, and inaccurate", "Many, but inaccurate"),
                "related": ("threes-allowed", "paint-threes"),
            },
            "free-throws": {
                "title": "Free throws",
                "note": "Who gets to the line, and who makes them?",
                "x": {"stat": "free_throws", "label": "Free throws tried for every 100 shots"},
                "y": {"stat": "free_throw_percent", "label": "Free throws made (%)"},
                "corners": ("Few, but accurate", "Many, and accurate", "Few, and inaccurate", "Many, but inaccurate"),
                "related": ("free-throws-allowed", "close-games"),
            },
            "shooting-battle": {
                "title": "Own vs. opponent shooting",
                "note": "Who shoots better than the teams they play?",
                "x": SHOOTING,
                "y": SHOOTING_ALLOWED,
                "corners": ("Opponents miss", "Wins the battle", "Loses the battle", "Shoots well"),
                "related": ("offense-defense", "stops"),
            },
        },
    },
    {
        "title": "Rebounds and turnovers",
        "note": "Who gets extra chances to score?",
        "graphs": {
            "rebounding": {
                "title": "Rebounding",
                "note": "Who gets the ball back after a miss, at each end of the court?",
                "x": {"stat": "offensive_rebounds", "label": "Own misses rebounded (%)"},
                "y": {"stat": "defensive_rebounds", "label": "Opponent misses rebounded (%)"},
                "corners": ("Good on defense only", "Good at both", "Struggling at both", "Good on offense only"),
                "related": ("easy-points", "easy-points-allowed"),
            },
            "best-rebounders": {
                "title": "Best rebounding teams",
                "note": "How many of all the rebounds in its games a team gets. Bars start at the league average.",
                "stat": "all_rebounds",
                "format": "%.1f%%",
                "from_average": True,
                "related": ("net-rating",),
            },
            "second-chances": {
                "title": "Second chances",
                "note": "Points right after an offensive rebound: who scores them, and who gives them up?",
                "x": {"stat": "second_chance_points", "label": "Second-chance points per game"},
                "y": {
                    "stat": "second_chance_points_allowed",
                    "label": "Second-chance points allowed per game (fewer is better)",
                    "less_is_better": True,
                },
                "corners": ("Gives up few", "Good at both", "Struggling at both", "Scores many"),
                "related": ("easy-points", "easy-points-allowed"),
            },
            "turnover-battle": {
                "title": "Turnover battle",
                "note": "Who takes the ball away more than they lose it?",
                "x": TURNOVERS_FORCED,
                "y": TURNOVER_SHARE,
                "corners": ("Careful only", "Wins the battle", "Loses the battle", "Forces many only"),
                "related": ("ball-control", "stops"),
            },
            "turnover-points": {
                "title": "Points from turnovers",
                "note": "Who makes opponents pay for mistakes, and who pays for their own?",
                "x": {"stat": "turnover_points", "label": "Points after opponent turnovers per game"},
                "y": {
                    "stat": "turnover_points_allowed",
                    "label": "Points allowed after own turnovers per game (fewer is better)",
                    "less_is_better": True,
                },
                "corners": ("Gives up few", "Good at both", "Struggling at both", "Scores many"),
                "related": ("steals-blocks", "easy-points"),
            },
        },
    },
    {
        "title": "Pace and style",
        "note": "How does each team like to play?",
        "graphs": {
            "pace": {
                "title": "Pace vs. offense",
                "note": "Does playing fast help a team score?",
                "x": {"stat": "pace", "label": "Possessions per game"},
                "y": OFFENSE,
                "corners": (
                    "Slow, scores well",
                    "Fast, scores well",
                    "Slow, struggles to score",
                    "Fast, struggles to score",
                ),
                "related": ("best-offenses", "easy-points"),
            },
            "paint-threes": {
                "title": "Paint vs. 3s",
                "note": "Where do a team's points come from?",
                "x": {"stat": "three_share", "label": "Points from 3s (%)"},
                "y": {"stat": "paint_share", "label": "Points from the paint (%)"},
                "corners": ("Lives in the paint", "Both", "Other ways to score", "Lives by the 3"),
                "related": ("threes", "easy-points"),
            },
            "mid-range": {
                "title": "Mid-range",
                "note": "Points from 2s outside the paint, as a share of all points. Bars start at the league average.",
                "stat": "mid_range_share",
                "format": "%.1f%%",
                "from_average": True,
                "related": ("true-shooting", "best-offenses"),
            },
            "passing": {
                "title": "Passing",
                "note": "Made shots that came from an assist. Bars start at the league average.",
                "stat": "assisted_share",
                "format": "%.1f%%",
                "from_average": True,
                "related": ("ball-control",),
            },
        },
    },
    {
        "title": "Trends",
        "note": "Who is getting better or worse? Compares the last 10 games with the whole season.",
        "graphs": {
            "heating-up": {
                "title": "Heating up, cooling off",
                "note": "How much a team's net rating in its last 10 games is above or below its whole season's.",
                "stat": "net_change",
                "format": "%+.1f",
                "related": ("net-rating",),
            },
            "season-lately": {
                "title": "Season vs. last 10",
                "note": "Who is good now, whatever their season looks like?",
                "x": NET,
                "y": {"stat": "recent_net", "label": "Net rating in the last 10 games"},
                "corners": ("Turning it around", "Good all season", "Struggling all season", "In a slump"),
                "related": ("net-rating", "wins"),
            },
            "lately": {
                "title": "Last 10: offense vs. defense",
                "note": "The best teams right now are at the top right.",
                "x": {"stat": "recent_offense", "label": "Points scored per 100 possessions, last 10 games"},
                "y": {
                    "stat": "recent_defense",
                    "label": "Points allowed per 100 possessions, last 10 games (fewer is better)",
                    "less_is_better": True,
                },
                "corners": ("Good defense only", "Good at both", "Struggling at both", "Good offense only"),
                "related": ("offense-defense",),
            },
            "what-changed": {
                "title": "What changed",
                "note": "Is it the offense or the defense that got better or worse?",
                "x": {"stat": "offense_change", "label": "Change in points scored per 100 possessions"},
                "y": {
                    "stat": "defense_change",
                    "label": "Change in points allowed per 100 possessions (fewer is better)",
                    "less_is_better": True,
                },
                "corners": ("Better defense", "Better at both", "Worse at both", "Better offense"),
                "related": ("best-offenses", "best-defenses"),
            },
        },
    },
)
GRAPHS = {name: graph | {"group": group} for group in GROUPS for name, graph in group["graphs"].items()}

# The steps there can be between the numbers on an axis. The smallest that needs this few is used.
STEPS = (1, 2, 5, 10, 20, 50)
MOST_STEPS = 10


def draw(name, teams):
    """Return a graph from GRAPHS with everything the page needs to show it for these teams.

    Teams that don't have its stats yet are listed as `missing`. With no teams left, there is nothing to draw.
    """
    graph = GRAPHS[name]
    stats = [graph["stat"]] if "stat" in graph else [graph["x"]["stat"], graph["y"]["stat"]]
    shown = [team for team in teams if all(team[stat] is not None for stat in stats)]
    graph = graph | {"teams": shown, "missing": [team["name"] for team in teams if team not in shown]}
    if not shown:
        return graph
    if "stat" in graph:
        return graph | {"bars": _bars(graph, shown)}
    return graph | {"x": _axis(graph["x"], shown), "y": _axis(graph["y"], shown)}


def _axis(axis, teams):
    """Add an axis's numbers, its ends and the league average. `low` is its left or bottom end."""
    values = [team[axis["stat"]] for team in teams]
    least, most = min(values), max(values)
    step = next((step for step in STEPS if (most - least) / step <= MOST_STEPS), STEPS[-1])
    # With a little room at the ends, so that no logo sits right on the edge.
    start = int((least - step / 4) // step) * step
    end = -int((-most - step / 4) // step) * step
    if "limits" in axis:
        start, end = max(start, axis["limits"][0]), min(end, axis["limits"][1])
    low, high = (end, start) if axis.get("less_is_better") else (start, end)
    return axis | {
        "ticks": range(start, end + 1, step),
        "low": low,
        "high": high,
        "average": _average(values),
    }


def _bars(graph, teams):
    """Every team's bar, best first. `length` is a share of the longest bar, below zero if it points left."""
    stat = graph["stat"]
    middle = _average([team[stat] for team in teams]) if graph.get("from_average") else 0
    better = -1 if graph.get("less_is_better") else 1
    longest = max(abs(team[stat] - middle) for team in teams) or 1
    return [
        {"team": team, "length": better * (team[stat] - middle) / longest, "value": graph["format"] % team[stat]}
        for team in sorted(teams, key=lambda team: better * team[stat], reverse=True)
    ]


def _average(values):
    return sum(values) / len(values)
