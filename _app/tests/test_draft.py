"""Whether the players of a draft are compared fairly, and the lottery's chances follow its rules."""

import unittest

import draft

JAZZ, WIZARDS = 1610612762, 1610612764


def pick(number, total, games=100, year=2000, points=0):
    return {"id": number, "pick": number, "year": year, "total": total, "games": games if total else 0, "points": points}


def standings(west=range(1, 16), east=range(101, 116)):
    """Two conferences, best first, in which every team in the East is a little better than the same place in the West."""
    return [
        [{"id": id, "won": 0.9 - place * 0.05 + better} for place, id in enumerate(teams)]
        for teams, better in ((west, 0), (east, 0.01))
    ]


class DraftTest(unittest.TestCase):
    def test_places_follow_careers_and_who_never_played_has_none(self):
        graded = draft.graded([pick(1, 50), pick(2, 0), pick(3, 90)])
        self.assertEqual([(row["place"], row["gain"]) for row in graded], [(2, -1), (None, None), (1, 2)])

    def test_a_pick_without_a_number_has_a_place_but_no_gain(self):
        graded = draft.graded([pick(0, 50)])
        self.assertEqual((graded[0]["place"], graded[0]["gain"]), (1, None))

    def test_highlights_name_steals_and_only_judge_after_some_years(self):
        graded = draft.graded([pick(1, 0), *(pick(number, 100 + number) for number in range(2, 21))])
        found = draft.highlights(graded, years_ago=5)
        self.assertEqual(found["Biggest steals"][0]["pick"], 20)
        self.assertEqual(found["Picked too early"][0]["pick"], 1)
        self.assertNotIn("Picked too early", draft.highlights(graded, years_ago=1))

    def test_a_pick_is_worth_what_came_of_it(self):
        rows, years = draft.worth([pick(1, 9, games=500, points=20), pick(1, 5, games=100, year=2001), pick(1, 99, year=1970)], 2026)
        self.assertEqual((years[0], years[-1]), (1989, 2018))
        self.assertEqual((rows[0]["long_career"], rows[0]["star"], rows[0]["games"], rows[0]["best"]["year"]), (50, 50, 300, 1970))

    def test_lottery_without_barred_teams_has_the_nbas_own_chances(self):
        chances, others = draft.lottery(standings(), 2029)
        self.assertEqual((len(chances), len(others), sum(team["balls"] for team in chances)), (16, 14, 37))
        first = [round(team["first"], 1) for team in chances]
        self.assertEqual(first[:4], [5.4, 5.4, 5.4, 8.1])
        self.assertEqual(min(first), 2.7)
        self.assertEqual([team["lowest"] for team in chances[:4]], [12, 12, 12, 16])

    def test_lottery_bars_teams_that_just_won(self):
        chances, _ = draft.lottery(standings(west=[*range(1, 14), JAZZ, WIZARDS]), 2027)
        teams = {team["id"]: team for team in chances}
        self.assertEqual((teams[JAZZ]["first"], teams[JAZZ]["top"]), (0, 0))
        self.assertEqual(teams[WIZARDS]["first"], 0)
        self.assertGreater(teams[WIZARDS]["top"], 0)
        self.assertAlmostEqual(sum(team["first"] for team in chances), 100)
        self.assertAlmostEqual(sum(team["top"] for team in chances), 500)
