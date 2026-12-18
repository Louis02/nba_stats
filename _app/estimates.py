"""Estimates by how much each coming game will be won, from who can play in it, and how likely that makes a win.

Only nba_data uses this file. It is separate because rating players is a job of its own.
"""

from statistics import NormalDist

import numpy  # Comes along with nba_api.

HOME_ADVANTAGE = 2  # In points.
COURT = 5  # Players of a team at a time.
GAME_MINUTES = 48
ROTATION = 10  # How many players a team is expected to use.

# These came closest to the results of 2026-27, when each game was estimated from only the games before it.
POINTS_PER_GAME_SCORE = 0.5  # What a point more of Game Score than an average player is worth on the scoreboard.
PAST_SHARE = 0.5  # How much a minute of last season counts, next to one of this season.
# Every player starts with this many minutes a bit below average, because who hardly plays isn't average.
FIRST_MINUTES = 200
FIRST_BELOW_AVERAGE = 0.1  # In Game Score per minute.
TRUST_IN_BOX_SCORES = 40  # The higher, the less the margins of the games with and without a player change a rating.
# How far results land from what was expected, as a standard deviation in points.
SURPRISE = 14


def win_chance(margin):
    """The chance, from 0 to 1, that a team wins a game it is expected to win by this many points."""
    return NormalDist(sigma=SURPRISE).cdf(margin)


def spreads(played, past, coming):
    """Return a rough spread for each coming game, as {game: spread}: how much the home team should lose by, in whole points.

    `played` are the games so far, as (how much the home team won by, home team, visitors), and each team as
    {player: (minutes, Game Score)}. `past` is last season, as {player: (games, minutes per game, Game Score per
    game)}. `coming` is {game: (home team, visitors)}, each team as the players who can play.
    """
    ratings, minutes = _players(played, past)

    def strength(players):
        """How many points better than an average team this one is, with these players."""
        rotation = sorted(((minutes[player], ratings[player]) for player in players if player in ratings), reverse=True)[:ROTATION]
        total = sum(time for time, _ in rotation)
        return COURT * sum(time * rating for time, rating in rotation) / total if total else 0

    return {game: round(strength(away) - strength(home) - HOME_ADVANTAGE) for game, (home, away) in coming.items()}


def _players(played, past):
    """Everyone's rating, which is how many points they are worth in a whole game, and their minutes per game."""
    so_far = {}
    for _, *teams in played:
        for team in teams:
            for player, stats in team.items():
                so_far.setdefault(player, []).append(stats)
    minutes = {player: time for player, (_, time, _) in past.items()}
    totals = {player: (PAST_SHARE * games * time, PAST_SHARE * games * score) for player, (games, time, score) in past.items()}
    for player, games in so_far.items():
        times, scores = map(sum, zip(*games))
        minutes[player] = times / len(games)
        before = totals.get(player, (0, 0))
        totals[player] = (before[0] + times, before[1] + scores)
    if not totals:
        return {}, {}

    # First by their box scores.
    all_minutes, all_scores = map(sum, zip(*totals.values()))
    average = all_scores / all_minutes
    first_score = FIRST_MINUTES * (average - FIRST_BELOW_AVERAGE)
    ratings = {
        player: POINTS_PER_GAME_SCORE * GAME_MINUTES * ((score + first_score) / (time + FIRST_MINUTES) - average)
        for player, (time, score) in totals.items()
    }

    # Then changed as little as it takes to explain who won, and by how much, with whom (a ridge regression). That
    # finds what isn't in a box score, such as good defense.
    place = {player: number for number, player in enumerate(so_far)}
    shares = numpy.zeros((len(played), len(place)))
    for row, (_, *teams) in zip(shares, played):
        for team, side in zip(teams, (1, -1)):
            total = sum(time for time, _ in team.values())
            for player, (time, _) in team.items():
                row[place[player]] = side * COURT * time / total
    first = numpy.array([ratings[player] for player in place])
    unexplained = numpy.array([margin - HOME_ADVANTAGE for margin, *_ in played]) - shares @ first
    change = numpy.linalg.solve(shares.T @ shares + TRUST_IN_BOX_SCORES * numpy.eye(len(place)), shares.T @ unexplained)
    return ratings | {player: ratings[player] + float(change[number]) for player, number in place.items()}, minutes
