"""Compares the players of each draft, and works out the chances in the draft lottery, for nba_data.

Only nba_data uses this file. It is separate because the NBA's lottery has rules of its own.
"""

from collections import defaultdict

LOTTERY_PICKS = 14  # For as long as most drafts on record: the picks a team hopes to get a star with.
STEAL = 5  # How many places better than picked makes a steal.
HIGHLIGHTS = 3
JUDGED_AFTER_YEARS = 3  # Before that, it is too early to call a high pick a disappointment.

# What a pick is worth is worked out from the drafts with two rounds, as they have been since 1989, whose players have
# had the time for a long career.
TWO_ROUNDS_SINCE = 1989
PICKS = 60
LONG_CAREER_GAMES, LONG_CAREER_YEARS = 400, 8
STAR_POINTS = 15

# The lottery's rules for the drafts of these years. Nobody knows the next ones yet.
LOTTERY_YEARS = range(2027, 2030)
WORST = 3  # So many of the worst teams get fewer balls, so that nobody loses on purpose.
WORST_BALLS, BALLS, PLAY_IN_BALLS, LAST_BALLS = 2, 3, 2, 1
WORST_LOWEST_PICK, LOWEST_PICK = 12, 16
TOP = 5
# Whose own pick, also when it was traded, came out first to fifth. It can't be first twice in a row, or in the top five
# three times in a row. Add each year's after its lottery.
TOP_FIVE = {
    2025: (1610612742, 1610612759, 1610612755, 1610612766, 1610612762),
    2026: (1610612764, 1610612762, 1610612763, 1610612741, 1610612754),
}


def graded(picks):
    """One draft's picks, each with its `place` in that draft by the "total" of the player's career, and the `gain`,
    which is how many places better than picked that is. Both are None for who never played."""
    played = sorted((pick for pick in picks if pick["games"]), key=lambda pick: -pick["total"])
    places = {pick["id"]: place for place, pick in enumerate(played, start=1)}

    def gain(pick):
        place = places.get(pick["id"])
        return pick["pick"] - place if place and pick["pick"] else None

    return [pick | {"place": places.get(pick["id"]), "gain": gain(pick)} for pick in picks]


def highlights(picks, years_ago):
    """The picks of one draft that stand out, as {title: picks}."""
    played = sorted((pick for pick in picks if pick["place"]), key=lambda pick: pick["place"])
    steals = [pick for pick in played if pick["place"] <= LOTTERY_PICKS and (pick["gain"] or 0) >= STEAL]
    # Who never played comes after everyone who did.
    lost = {pick["id"]: (pick["place"] or len(played) + 1) - pick["pick"] for pick in picks if 0 < pick["pick"] <= LOTTERY_PICKS}
    too_early = [pick for pick in picks if years_ago >= JUDGED_AFTER_YEARS and lost.get(pick["id"], 0) >= STEAL]
    found = {
        "Best so far": played,
        "Biggest steals": sorted(steals, key=lambda pick: -pick["gain"]),
        "Picked too early": sorted(too_early, key=lambda pick: -lost[pick["id"]]),
    }
    return {title: picks[:HIGHLIGHTS] for title, picks in found.items() if picks}


def worth(picks, this_year):
    """What came of each place in the draft, first to last, and the years that the shares and averages are about.
    The `best` player is from any draft."""
    years = range(TWO_ROUNDS_SINCE, this_year - LONG_CAREER_YEARS + 1)
    by_place = defaultdict(list)
    for pick in picks:
        by_place[pick["pick"]].append(pick)

    def share(drafted, enough):
        return 100 * sum(map(enough, drafted)) / len(drafted)

    rows = []
    for place in range(1, PICKS + 1):
        drafted = [pick for pick in by_place[place] if pick["year"] in years]
        if drafted:
            rows.append({
                "pick": place,
                "long_career": share(drafted, lambda pick: pick["games"] >= LONG_CAREER_GAMES),
                "star": share(drafted, lambda pick: pick["points"] >= STAR_POINTS),
                "games": sum(pick["games"] for pick in drafted) / len(drafted),
                "best": max(by_place[place], key=lambda pick: pick["total"]),
            })
    return rows, years


def lottery(conferences, year):
    """The chances in the lottery if the season ended today, and the other teams in the order they pick, both worst first.

    `conferences` has each conference's teams in order of their place, with "id" and "won", the share of games they won.
    The teams in places 9 and 10 go to the play-in and stay in the lottery. So does who loses between places 7 and 8,
    which is taken to be the one in place 8.
    """
    balls, others = {}, []
    for teams in conferences:
        others += teams[:7]
        balls |= {teams[7]["id"]: LAST_BALLS} | dict.fromkeys((team["id"] for team in teams[8:10]), PLAY_IN_BALLS)
    out = sorted((team for teams in conferences for team in teams[10:]), key=lambda team: team["won"])
    balls |= {team["id"]: WORST_BALLS if place < WORST else BALLS for place, team in enumerate(out)}
    worst = {team["id"] for team in out[:WORST]}

    last, before = TOP_FIVE.get(year - 1, ()), TOP_FIVE.get(year - 2, ())
    not_top = set(last) & set(before)
    not_first = not_top | set(last[:1])
    # A team that may not have the pick it wins moves down, and the next one drawn gets it. So the chances are the
    # same as when only the others take part.
    may_be_first = {id: count for id, count in balls.items() if id not in not_first}
    top = _chances_to_be_drawn({id: count for id, count in balls.items() if id not in not_top}, TOP)
    chances = [
        team | {
            "balls": balls[team["id"]],
            "first": 100 * may_be_first.get(team["id"], 0) / sum(may_be_first.values()),
            "top": 100 * top.get(team["id"], 0),
            "lowest": WORST_LOWEST_PICK if team["id"] in worst else LOWEST_PICK,
            "barred": f"top {TOP}" if team["id"] in not_top else "No. 1" if team["id"] in not_first else None,
        }
        for teams in conferences
        for team in teams
        if team["id"] in balls
    ]
    return sorted(chances, key=lambda team: team["won"]), sorted(others, key=lambda team: team["won"])


def _chances_to_be_drawn(balls, draws):
    """Each team's chance to be among the first `draws` drawn. A team that was drawn isn't drawn again."""
    drawn = {frozenset(): 1.0}  # How likely each group of teams is to be the ones drawn so far.
    for _ in range(draws):
        after = defaultdict(float)
        for teams, chance in drawn.items():
            left = {id: count for id, count in balls.items() if id not in teams}
            for id, count in left.items():
                after[teams | {id}] += chance * count / sum(left.values())
        drawn = after
    return {id: sum(chance for teams, chance in drawn.items() if id in teams) for id in balls}
