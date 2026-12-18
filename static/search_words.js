// Understands what is typed in the Search tab, by fixed rules: understand() cuts it into pieces, such as "over 20
// points" or "lakers". Each piece says what it means, how to name it on its chip, and which letters it came from,
// so that search.js can take it out again or put another in its place. What means nothing is in `unknown`.

import { plain, seasonName, showNumber } from "shared";

const COMPARISONS = {
  ">": ["over", "above", "more than", "greater than", ">"],
  ">=": ["at least", "minimum", "minimum of", ">="],
  "<": ["under", "below", "less than", "fewer than", "<"],
  "<=": ["at most", "up to", "maximum", "maximum of", "<="],
};
// The same, but these say which stat they are about.
const COMPARED = { older: ["age", ">"], younger: ["age", "<"], taller: ["height", ">"], shorter: ["height", "<"] };
export const COMPARED_AS = { ">": "over", ">=": "at least", "<": "under", "<=": "at most", "=": "" };

const ORDERS = {
  best: ["best", "top", "leading"], worst: ["worst"],
  high: ["most", "highest", "biggest"], low: ["fewest", "lowest", "least"],
};
const SUPERLATIVES = {
  oldest: ["age", "high"], youngest: ["age", "low"], tallest: ["height", "high"], shortest: ["height", "low"],
  "highest paid": ["salary", "high"], "best paid": ["salary", "high"], "lowest paid": ["salary", "low"],
};
const POSITIONS = {
  Guard: ["guard", "guards", "point guard", "point guards", "shooting guard", "shooting guards", "pg", "sg"],
  Forward: ["forward", "forwards", "small forward", "small forwards", "power forward", "power forwards", "sf", "pf"],
  Center: ["center", "centers", "big", "bigs", "big man", "big men"],
};
const ANY_SEASON = ["any season", "any year", "every season", "all seasons", "in a season", "single season", "in a year", "ever", "all time", "of all time", "in history"];
const PLAYOFFS = ["playoffs", "playoff", "postseason", "post season", "last playoffs", "latest playoffs"];
const EVERYONE = ["everyone", "including everyone"];
const FILLERS = ("a an and the of in on at with who whom that which what is are was were have has had average averages averaging averaged "
  + "per game season seasons year by from for to his their all me show find list get player players nba stat stats number numbers "
  + "leader leaders league old tall make makes making made during regular but also").split(" ");

// With a percentage, "from three" is about the accuracy.
const ACCURACY = { threes_made: "three_percent", threes: "three_percent", shots_made: "shot_percent", shots: "shot_percent", free_throws_made: "free_throw_percent", free_throw_tries: "free_throw_percent" };
const EXACT = ["age", "experience"];  // "23 years old" means just that, while "20 points" means at least that.
const FIRST_YEAR = 1951;
const AGES = [18, 45];  // "Under 23", without saying of what, is an age.
const FEET = 9;  // Up to here, a height is in feet.

const WORD = /\d['′’]\d{1,2}["″”]?(?!\w)|\d{4}[-–]\d{2}(?:\d{2})?(?!\d)|\+\/-|[<>]=?|(?:(?<![\d\p{L}])[-−])?\$?\d+(?:\.\d+)?[%+]?|(?:\p{L}|\p{M}|['’.])+%?|[%–-]/gu;

/** The words in a text, with where each is. Dashes only count between two numbers, as in "20-25". */
function wordsIn(text) {
  const words = [...text.matchAll(WORD)].map(({ 0: found, index }) => ({
    word: /^[\p{L}'’.]/u.test(found) ? plain(found) + (found.endsWith("%") ? "%" : "") : found,
    start: index, end: index + found.length,
  }));
  return words.filter(({ word, start, end }) => word && (!/^[–-]$/.test(word) || (/\d/.test(text[start - 1]) && /\d/.test(text[end]))));
}

/** Everything that has a name: the stats, teams and players. Made once, for understand(). */
export function vocabularyOf(stats, teams, players) {
  const kinds = {};
  const add = (kind, phrases, meaning) => {
    const known = (kinds[kind] ??= { longest: 1, meanings: new Map() });
    for (const phrase of phrases) {
      const words = wordsIn(phrase.toLowerCase()).map(({ word }) => word);
      known.longest = Math.max(known.longest, words.length);
      if (!known.meanings.has(words.join(" "))) known.meanings.set(words.join(" "), meaning);
    }
  };
  for (const [name, { words }] of Object.entries(stats)) add("stat", words, name);
  for (const [position, words] of Object.entries(POSITIONS)) add("position", words, position);
  for (const [sign, words] of Object.entries(COMPARISONS)) add("comparison", words, { sign });
  for (const [word, [stat, sign]] of Object.entries(COMPARED)) add("comparison", [`${word} than`], { sign, stat });
  for (const [direction, words] of Object.entries(ORDERS)) add("order", words, direction);
  for (const [words, [stat, direction]] of Object.entries(SUPERLATIVES)) add("superlative", [words], { stat, direction });
  add("any", ANY_SEASON, true);
  add("playoffs", PLAYOFFS, true);
  add("everyone", EVERYONE, true);
  add("filler", FILLERS, true);
  for (const team of teams) add("team", team.called, team);
  for (const player of players) if (player.name.includes(" ")) add("player", [player.name], player);
  return { kinds, stats };
}

/** `playoffsYear` is when the season of the latest playoffs began. */
export function understand(text, { kinds, stats }, thisYear, playoffsYear) {
  const words = wordsIn(text.toLowerCase());
  const at = (i) => words[i]?.word;

  /** The longest phrase of a kind that starts at word i, as {meaning, next}, with `next` the word after it. */
  function phrase(kind, i) {
    const { longest, meanings } = kinds[kind];
    for (let next = Math.min(words.length, i + longest); next > i; next--) {
      const meaning = meanings.get(words.slice(i, next).map(({ word }) => word).join(" "));
      if (meaning !== undefined) return { meaning, next };
    }
    return null;
  }

  function number(i) {
    const height = /^(\d)['′’](\d+)/.exec(at(i));
    if (height) return { value: 12 * height[1] + Number(height[2]), stat: "height", next: i + 1 };
    const found = /^([-−]?)(\$?)(\d+(?:\.\d+)?)([%+]?)$/.exec(at(i));
    if (!found) return null;
    const [, minus, money, digits, after] = found;
    let next = i + 1;
    const percent = after === "%" || ["%", "percent"].includes(at(next));
    if (percent && after !== "%") next++;
    const millions = ["m", "mil", "million"].includes(at(next));
    if (millions) next++;
    const year = !money && !after && !percent && !millions && digits >= FIRST_YEAR && digits <= thisYear + 1;
    return { value: minus ? -digits : Number(digits), percent, year, sign: after === "+" && ">=", stat: (money || millions) && "salary", next };
  }

  // --- When

  /** A season, a decade or a year, as {from, to, next}: the years in which its first and last season began. */
  function time(i) {
    const season = /^(\d{4})[-–](\d{2,4})$/.exec(at(i));
    if (season) {
      const from = Number(season[1]);
      const until = season[2].length === 4 ? Number(season[2]) : Number(season[1].slice(0, 2) + season[2]);
      return until > from + 1 ? { from: from - 1, to: until - 1, next: i + 1 } : { from, to: from, next: i + 1 };
    }
    if (["this", "last"].includes(at(i)) && ["season", "year"].includes(at(i + 1))) {
      const year = thisYear - (at(i) === "last");
      return { from: year, to: year, next: i + 2 };
    }
    if (/^\d+$/.test(at(i)) && at(i + 1) === "s") {
      const year = Number(at(i)) + (at(i).length === 2 ? 1900 : 0);
      if (year % 10 === 0 && year >= FIRST_YEAR - 1 && year <= thisYear) return { from: year, to: year + 9, label: `${year}s`, next: i + 2 };
    }
    // "2016" is the season that ended then.
    return number(i)?.year ? { from: Number(at(i)) - 1, to: Number(at(i)) - 1, next: i + 1 } : null;
  }

  /** Past the small words in "2016 in the playoffs". */
  const skipped = (i) => (["in", "of", "the", "season"].includes(at(i)) ? skipped(i + 1) : i);

  /** "2016 playoffs", "playoffs 2016", or just "playoffs", which are the latest. Otherwise what time it is about. */
  function when(i) {
    const before = phrase("playoffs", i);
    const about = seasons(before ? skipped(before.next) : i);
    const after = about && !before && phrase("playoffs", skipped(about.next));
    if (about && (before || after)) return { ...about, playoffs: true, label: `${about.label} playoffs`, next: after ? after.next : about.next };
    return before ? { when: true, from: playoffsYear, to: playoffsYear, playoffs: true, latest: true, label: "Playoffs", next: before.next } : about;
  }

  function seasons(i) {
    if (at(i) === "last" && /^\d+$/.test(at(i + 1)) && ["game", "games"].includes(at(i + 2))) {
      return { when: true, from: thisYear, to: thisYear, games: Number(at(i + 1)), label: `Last ${at(i + 1)} games`, next: i + 3 };
    }
    const any = phrase("any", i);
    if (any) return { when: true, from: -Infinity, to: Infinity, label: "Any season", any: true, next: any.next };
    const word = at(i);
    const joined = ["since", "after", "before", "until", "from", "between"].includes(word);
    const first = time(joined ? i + 1 : i);
    if (!first) return null;
    let { from, to, next } = first;
    const last = ["to", "and", "until", "through", "-", "–"].includes(at(next)) && !["before", "until"].includes(word) && time(next + 1);
    if (last && last.to > to) ({ to, next } = last);
    else if (word === "since") to = Infinity;
    else if (word === "after") [from, to] = [to + 1, Infinity];
    else if (word === "before") [from, to] = [-Infinity, from - 1];
    else if (word === "until") from = -Infinity;
    const label = !joined && next === first.next && first.label ? first.label
      : from === to ? (from === thisYear ? "This season" : seasonName(from))
      : to === Infinity ? `Since ${seasonName(from)}`
      : from === -Infinity ? `Until ${seasonName(to)}`
      : `${seasonName(from)} to ${seasonName(to)}`;
    return { when: true, from, to, label, next };
  }

  // --- Stats

  function condition(stat, sign, { value, percent }, next, most) {
    if (percent) stat = ACCURACY[stat] ?? stat;
    if (stat === "height" && value <= FEET) [value, most] = [value * 12, most && most * 12];
    sign ||= EXACT.includes(stat) && !most ? "=" : stats[stat].less_is_better ? "<=" : ">=";
    const show = (number) => showNumber(number, { ...stats[stat], signed: false, decimals: Number.isInteger(number) ? 0 : 1 });
    const label = most ? `${stats[stat].label} ${show(value)} to ${show(most)}` : `${stats[stat].label} ${COMPARED_AS[sign]} ${show(value)}`.replace("  ", " ");
    return { stat, sign, value, most, label, next };
  }

  /** "Over 20 points", "20-25 points", "$20M" or just "under 23". */
  function numberFirst(i) {
    if (phrase("stat", i)) return null;  // "3-point accuracy" isn't 3 of something.
    const compared = phrase("comparison", i);
    const between = at(i) === "between";
    const first = number(compared?.next ?? (between ? i + 1 : i));
    if (!first || (first.year && !compared)) return null;
    let { next } = first;
    let sign = compared?.meaning.sign || first.sign;
    const last = ["to", "-", "–", ...(between ? ["and"] : [])].includes(at(next)) && number(next + 1);
    if (last) next = last.next;
    const orMore = () => {
      if (at(next) !== "or" || !["more", "less", "fewer", "older", "younger", "better", "higher"].includes(at(next + 1))) return;
      sign = ["less", "fewer", "younger"].includes(at(next + 1)) ? "<=" : ">=";
      next += 2;
    };
    orMore();  // "10 or more points", and below "10 points or more".
    const stat = phrase("stat", next) ?? (["of", "in"].includes(at(next)) && phrase("stat", next + 1));
    if (stat) next = stat.next;
    orMore();
    const about = stat ? stat.meaning : first.stat || compared?.meaning.stat
      || (compared && !first.percent && first.value >= AGES[0] && first.value <= AGES[1] && "age");
    return about ? condition(about, sign, { ...first, percent: first.percent || last?.percent }, next, last?.value) : null;
  }

  /** "Points over 20" or "points 20". Not in "most points under 23", which is about their age. */
  function statFirst(i) {
    const stat = phrase("stat", i);
    if (!stat || (i > 0 && phrase("order", i - 1))) return null;
    const compared = phrase("comparison", stat.next);
    const value = number(compared?.next ?? stat.next);
    if (!value || (!compared && (value.year || time(stat.next)))) return null;
    // In "points 25 assists 5" each number goes with the stat before it, in "points 5 assists" with the one after it.
    const other = phrase("stat", value.next);
    if (other && (compared || !number(other.next))) return null;
    return condition(stat.meaning, compared?.meaning.sign || value.sign, value, value.next);
  }

  /** "Most points", "top 10 in assists", "by steals", "youngest" or just "points". */
  function order(i) {
    const superlative = phrase("superlative", i);
    if (superlative) return ordered(superlative.meaning.stat, superlative.meaning.direction, superlative.next);
    const by = at(i) === "by";
    const direction = phrase("order", by ? i + 1 : i);
    let next = direction?.next ?? (by ? i + 1 : i);
    const limit = direction && !phrase("stat", next) && number(next);  // Not in "best 3-point accuracy".
    if (limit) next = limit.next;
    const stat = phrase("stat", next) ?? (direction && ["in", "at", "by"].includes(at(next)) ? phrase("stat", next + 1) : null);
    if (stat && limit && stat.meaning === "draft_pick") return condition(stat.meaning, "<=", limit, stat.next);
    if (stat) {
      const list = ordered(stat.meaning, direction?.meaning ?? "best", stat.next);
      return limit ? { ...list, by, limit: limit.value, label: `Top ${limit.value}: ${stats[stat.meaning].label}` } : { ...list, by };
    }
    return limit ? { limit: limit.value, label: `Top ${limit.value}`, next } : null;
  }

  function ordered(stat, direction, next) {
    const { less_is_better: less, label } = stats[stat];
    const low = direction === "low" || (direction === "best" && less) || (direction === "worst" && !less);
    return { order: stat, low, label: `${low ? "Lowest" : "Highest"} first: ${label}`, next };
  }

  // --- Everything else

  function other(i) {
    if (["rookie", "rookies"].includes(at(i))) return { stat: "experience", sign: "<=", value: 1, label: "Rookies", next: i + 1 };
    const everyone = phrase("everyone", i);
    if (everyone) return { everyone: true, label: "Also with few games", next: everyone.next };
    const position = phrase("position", i);
    if (position) return { position: position.meaning, label: position.meaning, next: position.next };
    if (phrase("filler", i)) return null;
    const team = phrase("team", i);
    return team && { team: team.meaning, label: team.meaning.name, next: team.next };
  }

  function player(i) {
    const found = phrase("player", i);
    return found && { player: found.meaning, label: found.meaning.name, next: found.next };
  }

  const pieces = [];
  const unknown = [];
  for (let i = 0; i < words.length;) {
    const piece = player(i) ?? when(i) ?? numberFirst(i) ?? statFirst(i) ?? (order(i)?.by || phrase("order", i) || phrase("superlative", i) ? order(i) : null) ?? other(i) ?? order(i);
    if (piece) {
      pieces.push({ ...piece, start: words[i].start, end: words[piece.next - 1].end });
      i = piece.next;
    } else {
      if (!phrase("filler", i) && !phrase("order", i)) unknown.push(words[i]);
      i++;
    }
  }
  // "Most points in a season since 2000": what is said about the seasons goes for "in a season" too.
  return { pieces: pieces.filter((piece) => !piece.any || !pieces.some((other) => other.when && !other.any)), unknown };
}
