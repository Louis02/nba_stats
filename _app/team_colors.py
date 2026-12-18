"""Picks the colors of two teams in a game, so that everyone can tell them apart and see them on the page.

Only nba_data uses this file. It is separate because telling colors apart is a job of its own.
"""

# Each team's main color, and the one it uses when its opponent's looks too much like that.
COLORS = {
    1610612737: ("#e03a3e", "#c1d32f"),  # Hawks
    1610612738: ("#007a33", "#ba9653"),  # Celtics
    1610612739: ("#860038", "#fdbb30"),  # Cavaliers
    1610612740: ("#0c2340", "#c8102e"),  # Pelicans
    1610612741: ("#ce1141", "#000000"),  # Bulls
    1610612742: ("#00538c", "#b8c4ca"),  # Mavericks
    1610612743: ("#0e2240", "#fec524"),  # Nuggets
    1610612744: ("#1d428a", "#ffc72c"),  # Warriors
    1610612745: ("#ce1141", "#c4ced4"),  # Rockets
    1610612746: ("#c8102e", "#1d428a"),  # Clippers
    1610612747: ("#552583", "#fdb927"),  # Lakers
    1610612748: ("#98002e", "#f9a01b"),  # Heat
    1610612749: ("#00471b", "#eee1c6"),  # Bucks
    1610612750: ("#236192", "#78be20"),  # Timberwolves
    1610612751: ("#000000", "#a1a1a4"),  # Nets
    1610612752: ("#006bb6", "#f58426"),  # Knicks
    1610612753: ("#0077c0", "#c4ced4"),  # Magic
    1610612754: ("#002d62", "#fdbb30"),  # Pacers
    1610612755: ("#006bb6", "#ed174c"),  # 76ers
    1610612756: ("#1d1160", "#e56020"),  # Suns
    1610612757: ("#e03a3e", "#000000"),  # Trail Blazers
    1610612758: ("#5a2d81", "#63727a"),  # Kings
    1610612759: ("#c4ced4", "#000000"),  # Spurs
    1610612760: ("#007ac1", "#ef3b24"),  # Thunder
    1610612761: ("#ce1141", "#a1a1a4"),  # Raptors
    1610612762: ("#4e008e", "#79a3dc"),  # Jazz
    1610612763: ("#5d76a9", "#f5b112"),  # Grizzlies
    1610612764: ("#002b5c", "#e31837"),  # Wizards
    1610612765: ("#c8102e", "#1d42ba"),  # Pistons
    1610612766: ("#00788c", "#1d1160"),  # Hornets
}
ANOTHER_TEAM = ("#5a9ae6", "#e08548")  # Such as a visitor from abroad.

BACKGROUNDS = {"dark": "#1b1f27", "light": "#ffffff"}  # What the bars are drawn on: --card in style.css.
ENOUGH_CONTRAST = 3
FAR_APART = 0.2  # In the OKLab color space, where black and white are 1 apart.


def of_game(away_id, home_id):
    """Return the visitors' and the home team's color for each background, as {"dark": (away, home), "light": ...}.

    Both use their main color, or if those look alike, first the visitors change to their other one.
    """
    away, home = (COLORS.get(id, ANOTHER_TEAM) for id in (away_id, home_id))
    choices = [
        {name: (_visible(away[a], background), _visible(home[h], background)) for name, background in BACKGROUNDS.items()}
        for a, h in ((0, 0), (1, 0), (0, 1), (1, 1))
    ]

    def distance(choice):
        return min(_distance(*pair) for pair in choice.values())

    return next((choice for choice in choices if distance(choice) >= FAR_APART), max(choices, key=distance))


def of_schedule(team_id):
    """Return a team's main color and the one for all its opponents, as {"dark": (team, opponents), "light": ...}.

    That is one of ANOTHER_TEAM, which are each other's opposites: the one that looks the least like the team's.
    """
    main = COLORS[team_id][0]
    opposite = max(ANOTHER_TEAM, key=lambda color: min(
        _distance(_visible(main, background), _visible(color, background)) for background in BACKGROUNDS.values()))
    return {name: (_visible(main, background), _visible(opposite, background)) for name, background in BACKGROUNDS.items()}


def _visible(color, background):
    """The color, made just light or dark enough to be seen on a background."""
    start = _parts(color)
    end = [0, 0, 0]
    if _brightness(background) < 0.5:  # Towards a light tint of itself, because with only white added, navy turns grey.
        end = [(part / max(start) + 1) / 2 for part in start] if any(start) else [1, 1, 1]
    for step in range(101):
        moved = "#" + "".join(f"{round(255 * (a + (b - a) * step / 100)):02x}" for a, b in zip(start, end))
        dim, bright = sorted((_brightness(moved), _brightness(background)))
        if (bright + 0.05) / (dim + 0.05) >= ENOUGH_CONTRAST:
            return moved


def _distance(one, other):
    return sum((a - b) ** 2 for a, b in zip(_oklab(one), _oklab(other))) ** 0.5


def _oklab(color):
    red, green, blue = _light(color)
    long = (0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue) ** (1 / 3)
    medium = (0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue) ** (1 / 3)
    short = (0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue) ** (1 / 3)
    return (
        0.2104542553 * long + 0.7936177850 * medium - 0.0040720468 * short,
        1.9779984951 * long - 2.4285922050 * medium + 0.4505937099 * short,
        0.0259040371 * long + 0.7827717662 * medium - 0.8086757660 * short,
    )


def _brightness(color):
    red, green, blue = _light(color)
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def _light(color):
    """How much light each part of a color gives, which isn't in step with its number."""
    return [part / 12.92 if part <= 0.04045 else ((part + 0.055) / 1.055) ** 2.4 for part in _parts(color)]


def _parts(color):
    return [int(color[at : at + 2], 16) / 255 for at in (1, 3, 5)]
