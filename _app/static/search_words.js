// Understands what is typed in the Search tab, by fixed rules: understand() cuts it into pieces, such as "over 20
// points" or "lakers". Each piece says what it means, how to name it on its chip, and which letters it came from,
// so that search.js can take it out again or put another in its place. What means nothing is in `unknown`, and what is
// understood but not in the app is in `asides`. The words themselves are in search_vocabulary.js.
//
// What a piece can mean, alone or as several `parts`:
//   {stat, sign, value, most}  a stat that is over, under or between something, or that of someone (`than`)
//   {tens}                     at least 10 of this many stats, as in a double-double
//   {order, low, by, limit}    which stat the list is in order of, and how many it shows
//   {position}, {team}, {player}, {fact}  who, or with `not`, who not
//   {when, from, to, games, playoffs, career}  the years in which the first and last season began, or a part of those
//   {active}                   whether they still play
//   {everyone}                 also those who hardly played

import { plain, seasonName, showNumber } from "shared";
import * as WORDS from "search_vocabulary";

export const COMPARED_AS = { ">": "over", ">=": "at least", "<": "under", "<=": "at most", "=": "" };
// With a percentage, "from three" is about the accuracy, and "ft" isn't feet.
const ACCURACY = { height: "free_throw_percent", threes_made: "three_percent", threes: "three_percent", shots_made: "shot_percent", shots: "shot_percent", free_throws_made: "free_throw_percent", free_throw_tries: "free_throw_percent" };
const TRIES = { three_percent: "threes", free_throw_percent: "free_throw_tries", shot_percent: "shots" };
const EXACT = ["age", "experience"];  // "23 years old" means just that, while "20 points" means at least that.
const FIRST_YEAR = 1951;
const AGES = [18, 45];  // "Under 23", without saying of what, is an age.
const FEET = 9;  // Up to here, a height is in feet.
const AROUND = 0.1;  // "Around 20" is from 18 to 22.
const LAST_GAMES = [5, 10, 20];  // As in nba_data.py. Another number goes to the nearest.
const LATELY_GAMES = 10;
const NOTHING_ELSE = "game_score";  // What "best players" are best at, if nothing else is said.
const SLASHED = ["points", "rebounds", "assists"];  // The order in "25/10/5".
const SHOOTING = ["shot_percent", "three_percent", "free_throw_percent"];  // And in "50/40/90".
const LIMITED = { top: "Top", best: "Top", worst: "Bottom", high: "Highest", low: "Lowest" };
const CM = 2.54;  // In an inch.
const POUNDS = 2.2046;  // In a kilo.
const SHORTEST_TO_CORRECT = 5;
const SHORTEST_TO_FINISH = 2;
const LONG_WORD = 9;  // From here on, two letters may be wrong.

const WORD = /\d['′’]\d{1,2}["″”]?(?!\w)|\d{4}[-–/]\d{2}(?:\d{2})?(?!\d)|\+\/-|[<>]=?|[=~&]|\d+(?:st|nd|rd|th)\b|(?:(?<![\d\p{L}])[-−])?\$?\d+(?:\.\d+)?[%+]?|(?:\p{L}|\p{M}|['’.])+%?|[%/–-]/gu;

/** The words in a text, with where each is. Dashes and slashes only count between two numbers, as in "20-25". */
function wordsIn(text) {
  const words = [];
  for (const { 0: found, index } of text.matchAll(WORD)) {
    const spelled = /^[\p{L}'’.]/u.test(found) ? plain(found) + (found.endsWith("%") ? "%" : "") : found;
    const word = { word: WORDS.NUMBERS[spelled] ?? spelled, spelled, start: index, end: index + found.length };
    if (!word.word || (/^[/–-]$/.test(found) && !(/\d/.test(text[index - 1]) && /\d/.test(text[word.end])))) continue;
    const before = words.at(-1);
    if (before?.end === index && /^\d+$/.test(before.word)) word.word = WORDS.SHORT_STATS[spelled] ?? word.word;
    // "Twenty five" is one number.
    if (before && before.spelled !== before.word && /^[2-9]0$/.test(before.word) && spelled !== word.word && /^[1-9]$/.test(word.word)) {
      Object.assign(before, { word: String(Number(before.word) + Number(word.word)), end: word.end });
    } else words.push(word);
  }
  return words;
}

/** Whether a word becomes another by at most `most` letters that are wrong, missing, extra or swapped. */
export function nearly(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return false;
  let [before, row] = [null, [...Array(b.length + 1).keys()]];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return row[b.length] <= most;
}

/** Everything that has a name: the stats, teams and players. Made once, for understand(). */
export function vocabularyOf(stats, teams, players) {
  const kinds = {};
  const words = new Set();
  const telling = new Set();  // Those that say something, so that nothing is corrected into a word that is ignored.
  const add = (kind, phrases, meaning) => {
    const known = (kinds[kind] ??= { longest: 1, meanings: new Map() });
    for (const phrase of phrases) {
      const parts = wordsIn(phrase.toLowerCase()).map(({ word }) => word);
      if (!parts.length) continue;
      known.longest = Math.max(known.longest, parts.length);
      if (!known.meanings.has(parts.join(" "))) known.meanings.set(parts.join(" "), meaning);
      if (kind !== "player" && kind !== "college") parts.forEach((part) => { words.add(part); if (kind !== "filler") telling.add(part); });
    }
  };
  for (const [name, { words }] of Object.entries(stats)) add("stat", words, name);
  for (const [stat, shots] of Object.entries(WORDS.SHOTS)) add("stat", shots.flatMap((shot) => WORDS.ACCURACY_WORDS.map((word) => `${shot} ${word}`)), stat);
  for (const [position, words] of Object.entries(WORDS.POSITIONS)) add("position", words, position);
  for (const [sign, words] of Object.entries(WORDS.COMPARISONS)) add("comparison", words, { sign });
  for (const [phrase, [stat, sign]] of Object.entries(WORDS.COMPARED)) add("comparison", [phrase], { sign, stat });
  for (const [direction, words] of Object.entries(WORDS.ORDERS)) add("order", words, direction);
  for (const [phrase, [stat, direction]] of WORDS.SUPERLATIVES) add("superlative", [phrase], { stat, direction });
  for (const kind of WORDS.KINDS_OF_PLAYERS) add("kind", kind.words, kind);
  for (const [phrases, reason] of WORDS.NOT_HERE) add("not here", phrases, reason);
  add("any", WORDS.ANY_SEASON, true);
  add("career", WORDS.CAREER, true);
  add("playoffs", WORDS.PLAYOFFS, true);
  add("lately", WORDS.LATELY, true);
  add("now", WORDS.NOW, 0);
  add("now", WORDS.LAST_SEASON, 1);
  add("now", WORDS.SEASON_BEFORE, 2);
  add("active", WORDS.ACTIVE, true);
  add("active", WORDS.RETIRED, false);
  add("everyone", WORDS.EVERYONE, true);
  add("everybody", WORDS.EVERYBODY, true);
  add("not", WORDS.NOT, true);
  add("versus", WORDS.VERSUS, true);
  add("joiner", WORDS.JOINERS, true);
  add("college cue", WORDS.COLLEGE_CUES, true);
  add("college after", WORDS.COLLEGE_AFTER, true);
  add("filler", WORDS.FILLERS, true);

  for (const [name, [codes, phrases]] of Object.entries(WORDS.TEAM_PLACES)) add("team", phrases.split(", "), { name, codes: codes.split(", ") });
  for (const team of teams) {
    const codes = [team.team, ...(WORDS.TEAM_WAS[team.team]?.split(", ") ?? [])];
    add("team", [...team.called.filter((name) => !WORDS.FILLERS.includes(name.toLowerCase())), ...(WORDS.TEAM_NICKNAMES[team.team] ?? "").split(", ").filter(Boolean)], { id: team.id, name: team.name, codes });
  }
  for (const [name, [codes, phrases, from, to]] of Object.entries(WORDS.FORMER_TEAMS)) add("team", phrases.split(", "), { name, codes: codes.split(", "), former: { from, to } });
  for (const [name, phrases] of Object.entries(WORDS.TEAM_GROUPS)) {
    const [group] = name.split(" ");
    const codes = teams.filter(({ groups }) => groups.includes(group)).flatMap(({ team }) => [team, ...(WORDS.TEAM_WAS[team]?.split(", ") ?? [])]);
    add("team", phrases, { name, codes, group: true });
  }
  for (const [phrases, fact, label] of WORDS.originsOf(players)) add("origin", phrases, { fact, label });
  for (const [phrases, fact, label] of WORDS.collegesOf(players)) add("college", phrases, { fact, label });
  for (const player of players) if (player.name.includes(" ")) add("player", [player.name], player);
  const byName = new Map(players.toReversed().map((player) => [player.name, player]));
  for (const [name, phrases] of Object.entries(WORDS.PLAYER_NICKNAMES)) {
    if (byName.has(name)) add("player", phrases.split(", "), byName.get(name));
  }

  const names = [...new Set(players.flatMap(({ name }) => plain(name).split(" ")))];
  const corrected = new Map();
  /** A word that nearly is one of those above, as that word. Not when someone may be typing a name. */
  function correct(word) {
    if (word.length < SHORTEST_TO_CORRECT || !/^[a-z]+$/.test(word) || words.has(word)) return word;
    if (!corrected.has(word)) {
      if (word.endsWith("s") && (names.includes(word.slice(0, -1)) || kinds.player.meanings.has(word.slice(0, -1)))) return word.slice(0, -1);  // "Curry's threes"
      const near = names.some((name) => name.startsWith(word)) ? undefined
        : [1, 2].slice(0, word.length < LONG_WORD ? 1 : 2).map((most) => [...telling].find((other) => other.length >= SHORTEST_TO_CORRECT - 1 && (other[0] === word[0] || (most === 1 && word.length > SHORTEST_TO_CORRECT && other.length > SHORTEST_TO_CORRECT)) && nearly(word, other, most))).find(Boolean);
      corrected.set(word, near ?? word);
    }
    return corrected.get(word);
  }
  const surnames = new Set(players.filter(({ group }) => group === "playing").map(({ name }) => plain(name).replace(/ (jr|sr|i+|iv)$/, "").split(" ").at(-1)));
  const isCalled = (phrase, among = Object.keys(kinds)) => among.some((kind) => kinds[kind].meanings.has(phrase));

  /** Completes the name of a stat while it is typed: "most ass", "best field goal perc". */
  function finish(typed) {
    const last = typed.at(-1);
    if (!last || last.word.length < SHORTEST_TO_FINISH || !/^[a-z]+$/.test(last.word)) return;
    for (let start = Math.max(0, typed.length - kinds.stat.longest); start < typed.length; start++) {
      const begun = typed.slice(start).map(({ word }) => word).join(" ");
      if (isCalled(begun)) return;
      // One word alone may be the start of a name, unless it follows something that stats go with.
      if (start === typed.length - 1 && !/^\d+$/.test(typed[start - 1]?.word) && !isCalled(typed[start - 1]?.word, ["order", "player", "team", "position"])) return;
      const phrase = [...kinds.stat.meanings.keys()].filter((name) => name.startsWith(begun) && name.split(" ").length === typed.length - start).sort((a, b) => a.length - b.length)[0];
      if (phrase) {
        last.word = phrase.split(" ").at(-1);
        return;
      }
    }
  }
  return { kinds, stats, correct, finish, surnames };
}

/** `playoffsYear` is when the season of the latest playoffs began. */
export function understand(text, { kinds, stats, correct, finish, surnames }, thisYear, playoffsYear) {
  const words = wordsIn(text.toLowerCase());
  for (const word of words) word.word = correct(word.word);
  finish(words);
  const at = (i) => words[i]?.word;

  /** The longest phrase of a kind that starts at word i, as {meaning, next}, with `next` the word after it. */
  function phrase(kind, i) {
    const { longest, meanings } = kinds[kind] ?? { longest: 0 };
    for (let next = Math.min(words.length, i + longest); next > i; next--) {
      const meaning = meanings.get(words.slice(i, next).map(({ word }) => word).join(" "));
      if (meaning !== undefined) return { meaning, next };
    }
    return null;
  }
  const isAny = (i, ...options) => options.includes(at(i));

  function number(i) {
    const joined = isAny(i - 1, "-", "/");  // As in "27-7-7".
    const height = /^(\d)['′’](\d+)/.exec(at(i));
    if (height) return { value: 12 * height[1] + Number(height[2]), stat: "height", next: i + 1 };
    if (isAny(i, "double", "2x") && isAny(i + 1, "digit", "digits", "figure", "figures")) return { value: 10, sign: ">=", next: i + 2 };
    const found = /^([-−]?)(\$?)(\d+(?:\.\d+)?)([%+]?)$/.exec(at(i));
    if (!found) return null;
    const [, minus, money, digits, after] = found;
    let next = i + 1;
    const meters = /^[12]\.\d\d$/.test(digits) && !money && isAny(next, "m", "meter", "meters", "metres");
    if (meters || isAny(next, "cm")) return { value: Math.round(digits * (meters ? 100 : 1) / CM), stat: "height", times: 1 / CM, next: next + 1 };
    // "6 foot 10", "6 ft 10 in"
    if (!joined && digits >= 5 && digits <= FEET && isAny(next, "foot", "feet", "ft", "-") && /^(\d|1[01])$/.test(at(next + 1)) && (at(next) !== "-" || (!phrase("stat", next + 2) && !isAny(next + 2, "-", "/") && digits <= 7))) {
      const inches = Number(at(next + 1));
      next += isAny(next + 2, "in", "inch", "inches") ? 3 : 2;
      return { value: 12 * digits + inches, stat: "height", next };
    }
    const percent = after === "%" || isAny(next, "%", "percent", "pct");
    if (percent && after !== "%") next++;
    const millions = isAny(next, "m", "mil", "mill", "million", "millions");
    if (millions) next++;
    if (millions && isAny(next, "dollar", "dollars", "bucks")) next++;
    if (isAny(next, "kg", "kgs", "kilo", "kilos", "kilograms")) return { value: Math.round(digits * POUNDS), stat: "weight", times: POUNDS, next: next + 1 };
    const pounds = isAny(next, "lb", "lbs", "pound", "pounds", "pounders", "pounder");
    if (pounds) next++;
    const plus = after === "+" || (isAny(next, "plus", "+") && !phrase("stat", next));  // Not in "5 plus-minus".
    if (plus && after !== "+") next++;
    const about = isAny(next, "ish");
    if (about) next++;
    const year = !money && !after && !percent && !millions && !pounds && digits >= FIRST_YEAR && digits <= thisYear + 1;
    return { value: minus ? -digits : Number(digits), percent, year, sign: plus ? ">=" : about ? "~" : undefined, stat: (money || millions) ? "salary" : pounds ? "weight" : undefined, next };
  }

  // --- When

  /** A season, a decade or a year, as {from, to, next}: the years in which its first and last season began. */
  function time(i) {
    const season = /^(\d{4})[-–/](\d{2,4})$/.exec(at(i));
    if (season) {
      const from = Number(season[1]);
      const until = season[2].length === 4 ? Number(season[2]) : Number(season[1].slice(0, 2) + season[2]);
      return until > from + 1 ? { from: from - 1, to: until - 1, next: i + 1 } : { from, to: from, next: i + 1 };
    }
    // "'96" and "95-96"
    const short = (at_) => /^\d\d$/.test(at(at_)) && Number(at(at_)) + (at(at_) <= thisYear % 100 + 1 ? 2000 : 1900);
    const quoted = short(i) && /['’‘]/.test(text[words[i].start - 1] ?? "") && at(i + 1) !== "s";
    if (short(i) && at(i + 1) === "-" && short(i + 2) === short(i) + 1 && (quoted || at(i) >= FIRST_YEAR % 100 || at(i).startsWith("0") || isAny(i - 1, "in", "since", "during") || isAny(i + 3, "season"))) return { from: short(i), to: short(i), next: i + 3 };
    if (quoted && short(i + 1) === short(i) + 1) return { from: short(i), to: short(i), next: i + 2 };  // "'95-'96"
    if (quoted) return { from: short(i) - 1, to: short(i) - 1, next: i + 1 };
    const now = phrase("now", i);
    if (now) return { from: thisYear - now.meaning, to: thisYear - now.meaning, next: now.next };
    if (/^\d+$/.test(at(i)) && isAny(i + 1, "season", "seasons", "year", "years") && at(i + 2) === "ago") {
      return { from: thisYear - at(i), to: thisYear - at(i), next: i + 3 };
    }
    // "Early 90s" and "late 2000s" are the first and last four years of it.
    const part = { early: [0, 3], mid: [3, 6], middle: [3, 6], late: [6, 9] }[at(i)];
    const whole = decade(part ? i + 1 : i);
    if (whole) return part ? { from: whole.from + part[0], to: whole.from + part[1], label: `${at(i)[0].toUpperCase()}${at(i).slice(1)} ${whole.label}`, next: whole.next } : whole;
    if (at(i) === "21st" && at(i + 1) === "century") return { from: 2000, to: thisYear, next: i + 2 };
    // "2016" is the season that ended then.
    return number(i)?.year && !number(i).sign ? { from: Number(at(i)) - 1, to: Number(at(i)) - 1, next: i + 1 } : null;
  }

  function decade(i) {
    if (isAny(i, "this", "last") && at(i + 1) === "decade") {
      return at(i) === "this" ? decadeFrom(Math.floor(thisYear / 10) * 10, i + 2) : { from: thisYear - 9, to: thisYear, next: i + 2 };
    }
    if (WORDS.DECADES[at(i)]) return decadeFrom(WORDS.DECADES[at(i)], i + 1);
    if (/^\d+$/.test(at(i)) && at(i + 1) === "s") return decadeFrom(Number(at(i)) + (at(i).length === 2 ? (at(i) < 50 ? 2000 : 1900) : 0), i + 2);
    return null;
  }
  const decadeFrom = (year, next) => (year % 10 === 0 && year >= FIRST_YEAR - 1 && year <= thisYear ? { from: year, to: year + 9, label: `${year}s`, next } : null);

  /** Past the small words in "2016 in the playoffs". */
  const skipped = (i) => (isAny(i, "in", "of", "the", "season", "during", "from") ? skipped(i + 1) : i);

  /** "2016 playoffs", "playoffs 2016", or just "playoffs", which are the latest. Otherwise what time it is about. */
  function when(i) {
    const before = phrase("playoffs", i);
    const about = seasons(before ? skipped(before.next) : i);
    const after = about && !before && phrase("playoffs", skipped(about.next));
    if (about && (before || after)) return { ...about, playoffs: true, label: `${about.label} playoffs`, next: after ? after.next : about.next };
    return before ? { when: true, from: playoffsYear, to: playoffsYear, playoffs: true, latest: true, label: "Playoffs", next: before.next } : about;
  }

  function seasons(i) {
    const lately = phrase("lately", i);
    if (lately) return lastGames(LATELY_GAMES, lately.next);
    if (isAny(i, "last", "past", "previous", "recent")) {
      const few = isAny(i + 1, "few", "couple", "several");
      const amount = few ? 3 : /^\d+$/.test(at(i + 1)) ? Number(at(i + 1)) : 0;
      if (amount && isAny(i + 2, "game", "games")) return lastGames(amount, i + 3);
      if (amount && isAny(i + 2, "season", "seasons", "year", "years")) {
        return { when: true, from: thisYear - amount + 1, to: thisYear, label: amount === 1 ? "This season" : `Last ${amount} seasons`, next: i + 3 };
      }
    }
    const career = phrase("career", i);
    if (career) return { when: true, from: -Infinity, to: Infinity, career: true, label: "Career", next: career.next };
    const any = phrase("any", i);
    if (any) return { when: true, from: -Infinity, to: Infinity, label: "Any season", any: true, next: any.next };
    const word = at(i);
    const joined = ["since", "after", "before", "until", "till", "from", "between", "prior", "pre", "post"].includes(word);
    let start = joined ? i + 1 : i;
    while (joined && isAny(start, "to", "the", "year", "season")) start++;  // "Prior to 1990", "since the year 2000"
    const first = time(start);
    if (!first) return null;
    let { from, to, next } = first;
    const last = isAny(next, "to", "and", "until", "till", "through", "thru", "-", "–") && !["before", "until", "till", "prior", "pre"].includes(word) && time(next + 1);
    const onward = isAny(next, "onward", "onwards") ? next + 1 : isAny(next, "and", "or") && isAny(next + 1, "on", "later", "after", "onward", "newer") ? next + 2 : null;
    const earlier = isAny(next, "and", "or") && isAny(next + 1, "earlier", "before", "older") ? next + 2 : null;
    if (last && last.to > to) ({ to, next } = last);
    else if (word === "since" || onward) [to, next] = [Infinity, onward ?? next];
    else if (["after", "post"].includes(word)) [from, to] = [to + 1, Infinity];
    else if (["before", "prior", "pre"].includes(word)) [from, to] = [-Infinity, from - 1];
    else if (["until", "till"].includes(word) || earlier) [from, next] = [-Infinity, earlier ?? next];
    const label = next === first.next && first.label && (!joined || word === "from") ? first.label
      : from === to ? (from === thisYear ? "This season" : seasonName(from))
      : to === Infinity ? `Since ${seasonName(from)}`
      : from === -Infinity ? `Until ${seasonName(to)}`
      : `${seasonName(from)} to ${seasonName(to)}`;
    return { when: true, from, to, label, next };
  }

  function lastGames(wanted, next) {
    const games = LAST_GAMES.reduce((best, games) => (Math.abs(games - wanted) < Math.abs(best - wanted) ? games : best));
    if (games !== wanted) asides.push(`Only the last ${LAST_GAMES.join(", ")} games are known, so this is the last ${games}.`);
    return { when: true, from: thisYear, to: thisYear, games, label: `Last ${games} games`, next };
  }

  // --- Stats

  function condition(stat, sign, { value, percent }, next, most) {
    if (percent) stat = ACCURACY[stat] ?? stat;
    if (stat === "height" && value <= FEET) [value, most] = [value * 12, most && most * 12];
    if (sign === "~") [sign, value, most] = [">=", ...[1 - AROUND, 1 + AROUND].map((share) => (Number.isInteger(value) ? Math.round(value * share) : value * share))];
    sign ||= EXACT.includes(stat) && !most ? "=" : stats[stat].less_is_better ? "<=" : ">=";
    const show = (number) => showNumber(number, { ...stats[stat], signed: false, decimals: Number.isInteger(number) ? 0 : 1 });
    const label = most ? `${stats[stat].label} ${show(value)} to ${show(most)}` : `${stats[stat].label} ${COMPARED_AS[sign]} ${show(value)}`.replace("  ", " ");
    return { stat, sign, value, most, label, next };
  }

  /** "Over 20 points", "20-25 points", "$20M" or just "under 23". */
  function numberFirst(i) {
    const compared = phrase("comparison", i);
    const called = phrase("stat", i);
    if (called && (!compared || called.next > compared.next)) return null;  // "3-point accuracy" isn't 3 of something.
    if (isAny(i, "their", "his") && (number(i + 1) || WORDS.AGES_IN_TENS[at(i + 1)])) {  // "In their 20s"
      const tens = WORDS.AGES_IN_TENS[at(i + 1)] ?? number(i + 1).value;
      if (tens % 10 === 0 && (at(i + 2) === "s" || WORDS.AGES_IN_TENS[at(i + 1)])) return condition("age", ">=", { value: tens }, at(i + 2) === "s" ? i + 3 : i + 2, tens + 9);
    }
    const between = isAny(i, "between", "from");
    const start = compared?.next ?? (between ? i + 1 : i);
    const first = number(isAny(start, "a", "an") ? start + 1 : start);
    if (!first || (first.year && !compared) || phrase("stat", start)) return null;
    let { next } = first;
    let sign = compared?.meaning.sign || first.sign;
    let last = isAny(next, "to", "-", "–", "through", "thru", ...(between ? ["and"] : [])) && number(next + 1);
    if (last?.times && !first.stat) first.value = Math.round(first.value * last.times);  // "Between 90 and 100 kg"
    if (last && last.value < first.value) last = null;
    if (last) next = last.next;
    let better = false;
    const orMore = () => {
      // Not the start of what comes next, as in "under 2 turnovers and more than 5 assists".
      if (!isAny(next, "or", "and") || at(next + 2) === "than" || number(next + 2)) return;
      if (WORDS.OR_MORE.includes(at(next + 1))) sign = ">=";
      else if (WORDS.OR_LESS.includes(at(next + 1))) sign = "<=";
      else if (at(next + 1) === "better") better = true;
      else return;
      next += 2;
    };
    orMore();  // "10 or more points", and below "10 points or more".
    const joined = isAny(next, "a", "per") && isAny(next + 1, "game", "night") ? next + 2 : isAny(next, "of", "in", "or") ? next + 1 : next;
    // "Less than 10 million scoring 15": the money already says of what it is. But "making over 20 points" is no salary.
    const own = first.stat ?? (last?.stat || (compared?.meaning.stat === "salary" && phrase("stat", next) ? undefined : compared?.meaning.stat));
    const stat = [phrase("stat", next), phrase("stat", joined)].find((found) => found && (!own || found.meaning === own));
    if (stat) next = stat.next;
    // "More than 20 but less than 25 points" says of what only once.
    const upTo = !stat && sign?.startsWith(">") && isAny(next, "but", "and") && phrase("comparison", next + 1);
    const most = upTo && upTo.meaning.sign.startsWith("<") && number(upTo.next);
    const shared = most && most.value > first.value && phrase("stat", most.next);
    orMore();
    const about = stat ? stat.meaning : shared ? shared.meaning : own || (isAny(i - 1, ...WORDS.AVERAGING) && "points")
      || (!first.percent && (compared || last || /^(<=|>=)$/.test(sign)) && first.value >= AGES[0] && first.value <= AGES[1] && "age");
    if (!about) return null;
    if (better) sign = stats[about].less_is_better ? "<=" : ">=";
    return condition(about, sign, { ...first, percent: first.percent || last?.percent }, next, last?.value);
  }

  /** "Points over 20" or "points 20". Not in "most points under 23", which is about their age. */
  function statFirst(i) {
    const stat = phrase("stat", i);
    if (!stat || (i > 0 && phrase("order", i - 1))) return null;
    const start = isAny(stat.next, "is", "of", "are") ? stat.next + 1 : stat.next;
    const compared = phrase("comparison", start);
    const from = compared?.next ?? (at(start) === "between" ? start + 1 : start);
    const value = number(from);
    if (!value || (!compared && (value.year || time(start)))) return null;
    const last = isAny(value.next, "to", "-", "–", ...(from > start && !compared ? ["and"] : [])) && number(value.next + 1);
    // In "points 25 assists 5" each number goes with the stat before it, in "points 5 assists" with the one after it.
    const other = phrase("stat", value.next);
    if (other && (compared || !number(other.next))) return null;
    let { next } = last || value;
    let sign = compared?.meaning.sign || value.sign;
    if (isAny(next, "or", "and") && [...WORDS.OR_MORE, ...WORDS.OR_LESS, "better"].includes(at(next + 1)) && at(next + 2) !== "than" && !number(next + 2)) {
      sign = WORDS.OR_LESS.includes(at(next + 1)) || (at(next + 1) === "better" && stats[stat.meaning].less_is_better) ? "<=" : ">=";
      next += 2;
    }
    return condition(stat.meaning, sign, value, next, last?.value);
  }

  /** "25/10/5" and "25-10-5" are points, rebounds and assists, and so is "20 and 10". "50/40/90" is shooting. */
  function slashed(i) {
    const values = [];
    let next = i;
    // "30 5 5" and "averaging 25 5 and 5"
    const spaced = (number(i) && number(i + 1) && number(i + 2) && !number(i + 3)) || isAny(i - 1, ...WORDS.AVERAGING);
    while (values.length < SLASHED.length && number(next) && !number(next).year && !number(next).stat) {
      values.push(number(next));
      next = values.at(-1).next;
      const joined = isAny(next, "/", "-", "and", "&") && number(next + 1);
      if (!joined && !spaced) break;
      if (joined && values.length < SLASHED.length) next++;
    }
    const range = values.length === 2 && isAny(values[0].next, "-") && values[0].value < values[1].value;
    if (values.length < 2 || range || phrase("stat", next) || (i > 0 && isAny(i - 1, "between", "from"))) return null;
    const accurate = values.length === 3 && values[0].value >= 40 && values[2].value >= 70;
    const parts = values.map((value, at) => condition((accurate ? SHOOTING : SLASHED)[at], value.sign, value, next));
    return { parts, label: parts.map(({ label }) => label).join(", "), next };
  }

  /** "Most points", "top 10 in assists", "by steals", "youngest" or just "points". */
  function order(i) {
    // "3 best passers", "10 tallest guards"
    const amount = /^\d{1,2}$/.test(at(i)) && !time(i) && !isAny(i - 1, "top", "best") && (phrase("superlative", i + 1) || phrase("order", i + 1)) && order(i + 1);
    if (amount && amount.said && !amount.limit) return { ...amount, limit: Number(at(i)), label: `${amount.label}, only ${at(i)}` };
    const superlative = phrase("superlative", isAny(i, "most", "by") && phrase("superlative", i + 1) ? i + 1 : i);
    // "Biggest" is about height, but not in "biggest salary".
    const more = superlative && phrase("order", i);
    if (superlative && !(more && statAt(more.next)?.next > superlative.next)) {
      const { stat, direction } = superlative.meaning;
      const about = stat === "three_percent" ? from({ meaning: stat, next: superlative.next }) : { meaning: stat, next: superlative.next };
      return ordered(about.meaning, direction, about.next);
    }
    const by = at(i) === "by";
    const place = isAny(i, "number", "no") && number(i + 1) && phrase("stat", number(i + 1).next);  // "Number 1 scorer"
    const direction = place ? { meaning: "top", next: i + 1 } : phrase("order", by ? i + 1 : i);
    let next = direction?.next ?? (by ? i + 1 : i);
    const limit = direction && !phrase("stat", next) && !phrase("kind", next) && !counted(next) && number(next);  // Not in "best 3-point accuracy" or "best 3 and D".
    if (limit) next = limit.next;
    const joined = direction && isAny(next, "in", "at", "by", "from", "of", "on") ? next + 1 : next;
    const stat = statAt(next) ?? statAt(joined) ?? statAt(isAny(joined, "the") ? joined + 1 : joined);
    if (stat && limit && stat.meaning === "draft_pick") return condition(stat.meaning, "<=", limit, stat.next);
    if (stat) {
      const list = ordered(stat.meaning, direction?.meaning ?? "top", stat.next);
      list.said = Boolean(direction);
      return limit ? { ...list, by, limit: limit.value, label: `${LIMITED[direction.meaning]} ${limit.value}: ${stats[stat.meaning].label}` } : { ...list, by };
    }
    return limit ? { limit: limit.value, direction: direction.meaning, label: `${LIMITED[direction.meaning]} ${limit.value}`, next } : null;
  }

  /** A stat, unless it starts a position, as in "best point guard". */
  function statAt(i) {
    const found = phrase("stat", i);
    return !found || phrase("position", i)?.next > found.next ? null : found.meaning === "shot_percent" ? from(found) : found;
  }

  /** "Percentage" or "shoots the best", with which shots that is about if it says so: "from three", "of free throws". */
  function from(found) {
    const shots = phrase("stat", isAny(found.next, "of", "on", "for", "at", "from") ? found.next + 1 : found.next) ?? phrase("stat", found.next);
    const meaning = shots && (ACCURACY[shots.meaning] ?? shots.meaning);
    return Object.values(ACCURACY).includes(meaning) ? { meaning, next: shots.next } : found;
  }

  /** "40 year old" in "best 40 year old", and "40 point games", are not about 40 players. */
  function counted(i) {
    const stat = number(i) && phrase("stat", number(i).next);
    return Boolean(stat) && (["age", "experience", "height", "weight"].includes(stat.meaning) || isAny(stat.next, "game", "games"));
  }

  function ordered(stat, direction, next) {
    const { less_is_better: less, label } = stats[stat];
    // "Who don't turn it over" is about few turnovers, and "who don't defend" about a bad defense.
    // The best free throws are not the most.
    if (["best", "worst"].includes(direction) && stat.endsWith("_made")) return ordered(ACCURACY[stat], direction, next);
    const low = direction === "low" || (direction === "without" && (!less || stat === "turnovers")) || (["best", "top"].includes(direction) && less) || (direction === "worst" && !less);
    return { order: stat, low: Boolean(low), said: true, label: `${low ? "Lowest" : "Highest"} first: ${label}`, next };
  }

  // --- Everything else

  /** "Drafted in 2018", "2018 draft class", "class of 2018" */
  function drafted(i) {
    const side = isAny(i, "drafted", "picked", "selected") && isAny(i + 1, "after", "since", "before") && number(i + 2)?.year && at(i + 1);
    if (side) {
      const [from, to] = side === "before" ? [FIRST_YEAR, Number(at(i + 2)) - 1] : [Number(at(i + 2)) + (side === "after"), thisYear];
      return { fact: { field: "draft", values: Array.from({ length: Math.max(to - from + 1, 0) }, (_, year) => String(from + year)) }, label: `Drafted ${side} ${at(i + 2)}`, next: i + 3 };
    }
    // "Drafted in the top 10", "picked 15th", "15th pick"
    const chosen = isAny(i, "drafted", "picked", "selected", "went");
    let place = chosen ? i + 1 : i;
    while (chosen && isAny(place, "in", "the", "with", "at", "was")) place++;
    if (chosen && at(place) === "top" && number(place + 1)) return condition("draft_pick", "<=", number(place + 1), isAny(place + 2, "pick", "picks") ? place + 3 : place + 2);
    const ordinal = /^(\d+)(?:st|nd|rd|th)$/.exec(at(place));
    const pick = phrase("stat", place + 1)?.meaning === "draft_pick" ? phrase("stat", place + 1).next : isAny(place + 1, "overall") ? place + 2 : null;
    if (ordinal && (pick || (chosen && !isAny(place + 1, "round", "rounder")))) return condition("draft_pick", "=", { value: Number(ordinal[1]) }, pick ?? place + 1);
    const start = isAny(i, "drafted", "picked", "selected") && at(i + 1) === "in" ? i + 2
      : isAny(i, "class") && at(i + 1) === "of" ? i + 2 : isAny(i, "draft") && isAny(i + 1, "class") ? (at(i + 2) === "of" ? i + 3 : i + 2) : null;
    const year = number(start ?? i);
    if (!year?.year) return null;
    let { next } = year;
    if (!start) {
      if (!isAny(next, "draft", "draftee", "draftees", "class")) return null;
      next++;
      while (isAny(next, "class", "pick", "picks")) next++;
    }
    return draftedIn(year.value, next);
  }
  const draftedIn = (year, next) => ({ fact: { field: "draft", values: [String(year)] }, label: `Drafted in ${year}`, next });

  /** "Number 23", for who wears it. */
  function shirt(i) {
    let start = i;
    while (isAny(start, "jersey", "wearing", "wears", "wear", "number", "no")) start++;
    const found = start > i && number(start);
    return found && !phrase("stat", found.next) && !phrase("kind", i) && !found.percent && { fact: { field: "number", values: [String(found.value)] }, label: `Number ${found.value}`, next: found.next };
  }

  /** A country or college. A college that is also a team, such as Houston, has to be called a college. */
  function origin(i) {
    const cue = phrase("college cue", i);
    const college = phrase("college", cue ? (at(cue.next) === "the" ? cue.next + 1 : cue.next) : i);
    if (college) {
      const after = phrase("college after", college.next);
      const other = phrase("team", i);
      // "Butler points" is about Jimmy Butler, but "Butler guards" are from there.
      const { next } = college;
      if (!cue && !after && next === i + 1 && surnames.has(at(i)) && (phrase("stat", next) || (pieces.at(-1)?.order && (next === words.length || isAny(next, ...WORDS.AVERAGING))))) return null;
      if (cue || after || !other || other.next < college.next) return { ...college.meaning, next: after?.next ?? college.next };
    }
    const country = phrase("origin", i);
    return country && { ...country.meaning, next: country.next };
  }

  /** "Tall", "sharpshooters" and other kinds of players: what is meant by it is on the chip. */
  function kind(i) {
    const found = phrase("kind", i);
    if (!found) return null;
    const parts = found.meaning.parts.map((part) =>
      part.stat ? condition(part.stat, part.sign, part, found.next, part.most)
      : part.order ? ordered(part.order, part.low ? "low" : "high", found.next)
      : { ...part });
    return { parts, named: found.meaning.label, soft: true, next: found.next };
  }

  const who = (i) => {
    const position = phrase("position", i);
    if (position) return { position: position.meaning, label: position.meaning, next: position.next };
    const from = origin(i);
    if (from) return from;
    const team = phrase("team", i);
    return team && { team: team.meaning, label: team.meaning.name, soft: true, next: team.next };
  };

  function player(i) {
    const found = phrase("player", i);
    return found && { player: found.meaning, label: found.meaning.name, soft: true, next: found.next };
  }

  /** "Not centers", "except the lakers" */
  function not(i) {
    const found = phrase("not", i);
    if (!found) return null;
    const next = isAny(found.next, "the", "a", "an") ? found.next + 1 : found.next;
    const who_ = player(next) ?? (phrase("kind", next)?.meaning.parts.length === 1 && !phrase("position", next) ? kind(next) : null) ?? who(next);
    if (!who_ || who_.parts?.some(({ order }) => order)) return null;
    return { ...who_, not: true, label: `Not ${(who_.label ?? who_.named).replace(/^(From|Came|Drafted)/, (word) => word.toLowerCase())}` };
  }

  /** "Older than LeBron James", "more points than Luka" */
  function than(i) {
    const compared = phrase("comparison", i);
    const stat = isAny(i, "more", "higher", "better", "fewer", "less", "lower") && phrase("stat", i + 1);
    const lower = isAny(i, "fewer", "less", "lower") || (stat && at(i) === "better" && stats[stat.meaning].less_is_better);
    const about = stat ? at(stat.next) === "than" && { stat: stat.meaning, sign: lower ? "<" : ">", next: stat.next + 1 }
      : compared && at(i) === "better" && !unknown.length && !pieces.some(({ player }) => player) ? { stat: NOTHING_ELSE, sign: ">", next: compared.next }
      : compared?.meaning.stat && { ...compared.meaning, next: compared.next };
    const other = about && player(about.next);
    return other && { stat: about.stat, sign: about.sign, than: other.player, label: `${stats[about.stat].label} ${COMPARED_AS[about.sign]} ${other.player.name}`, next: other.next };
  }

  /** The longest of what a few rules make of the words from here on. */
  const longest = (...found) => found.filter(Boolean).reduce((best, piece) => (!best || piece.next > best.next ? piece : best), null);

  function everyone(i) {
    const all = phrase("everybody", i);
    const found = phrase("everyone", i) ?? (all?.next - i === words.length ? all : null);
    return found && { everyone: true, label: "Also with few games", next: found.next };
  }

  function active(i) {
    const found = phrase("active", i);
    return found && { active: found.meaning, label: found.meaning ? "Still playing" : "No longer playing", next: found.next };
  }

  /** What is understood, but isn't in the app. */
  function aside(i) {
    const against = isAny(i, "against", "vs", "versus") && phrase("team", at(i + 1) === "the" ? i + 2 : i + 1);
    if (against && !pieces.at(-1)?.team) return { reason: "Numbers against one team aren't in this app.", next: against.next };
    const games = number(i) && phrase("stat", number(i).next);
    if (games && isAny(games.next, "game", "games")) return { reason: WORDS.NOT_COUNTED, next: games.next + 1 };
    const compared = phrase("comparison", i);
    if ((compared?.meaning.stat || (compared && i === 0)) && at(compared.next - 1) === "than" && !number(isAny(compared.next, "a", "an") ? compared.next + 1 : compared.next)) {
      return { reason: `“${words.slice(i, compared.next).map(({ spelled }) => spelled).join(" ")}” needs a number here, such as ${compared.meaning.stat === "height" ? "6'9" : compared.meaning.stat ? "30" : "20 points"}.`, next: compared.next };
    }
    const more = isAny(i, "more", "fewer", "less") && phrase("stat", i + 1);
    const than = more && at(more.next) === "than" && phrase("stat", more.next + 1);
    if (than) return { reason: "Two stats of the same player can't be compared here. Try a number for each.", next: than.next };
    const found = phrase("not here", i);
    if (found && at(found.next - 1) === "against" && phrase("team", at(found.next) === "the" ? found.next + 1 : found.next)) return null;
    return found && { reason: found.meaning, next: found.next };
  }

  const pieces = [];
  const unknown = [];
  const asides = [];
  let versus = false;
  let lone;  // A "best" or "worst" that isn't next to what it is about, as in "best young scorers".
  let run = 0;  // Words that mean nothing here can be names. Those next to each other are one name.
  for (let i = 0; i < words.length;) {
    // Phrases that start the same go to the longest, so "points in a game" isn't points, and "second round" no time.
    const stat = numberFirst(i) ?? statFirst(i);
    const piece = longest(than(i), not(i), player(i), drafted(i), shirt(i), slashed(i), when(i), stat, kind(i), order(i)?.said || order(i)?.by || order(i)?.limit ? order(i) : null, who(i), everyone(i), active(i)) ?? order(i);
    const other = aside(i);
    if (other && (!piece || other.next > piece.next)) {
      if (lone?.end === words[i - 1]?.end) lone = undefined;  // "Best dunker" isn't "best player".
      asides.push(other.reason);
      i = other.next;
      run++;
    } else if (piece) {
      // "On 5 attempts", after an accuracy, is about those shots.
      const tries = isAny(piece.next - 1, "attempts", "attempt") && TRIES[pieces.at(-1)?.stat];
      pieces.push({ ...(tries ? condition(tries, piece.sign, piece, piece.next, piece.most) : piece), start: words[i].start, end: words[piece.next - 1].end });
      i = piece.next;
      // "Best scoring season" is of any season.
      if (piece.order && piece.said && !piece.by && isAny(i, "season", "seasons")) {
        pieces.push({ when: true, from: -Infinity, to: Infinity, label: "Any season", any: true, start: words[i].start, end: words[i].end });
        i++;
      }
      run++;
    } else {
      const direction = phrase("order", i);
      const small = longest(phrase("versus", i), phrase("joiner", i), phrase("filler", i));
      if (phrase("versus", i)) versus = true;
      if (direction && (!small || direction.next >= small.next)) {
        lone ??= { direction: direction.meaning, start: words[i].start, end: words[direction.next - 1].end };
        i = direction.next;
      } else if (small) {
        if (phrase("joiner", i)) run++;
        i = small.next;
      } else {
        unknown.push({ ...words[i], run });
        i++;
      }
    }
  }

  // --- What the pieces say about each other

  // The year in "2018 lottery picks" is that of the draft.
  pieces.forEach((piece, i) => {
    const year = /\d{4}$/.exec(text.slice(piece.start, piece.end))?.[0];
    const isPick = (other) => (other?.parts ?? [other]).some((part) => part?.stat === "draft_pick");
    if (piece.when && !piece.playoffs && year && piece.from === piece.to && (isPick(pieces[i - 1]) || isPick(pieces[i + 1]))) {
      pieces[i] = { ...draftedIn(year, 0), start: piece.start, end: piece.end };
    }
  });

  const positions = pieces.flatMap((piece) => piece.parts ?? [piece]).filter(({ position }) => position);
  for (const piece of pieces) {
    if (!piece.named) continue;
    piece.parts = piece.parts.map((part) => (part.height
      ? condition("height", part.height, { value: positions.length === 1 && !positions[0].not ? part[positions[0].position] : part.other })
      : part));
    const means = piece.parts.map((part) => part.label ?? (part.position && `${part.not ? "not " : ""}${part.position}`) ?? (part.tens && `10 or more in ${part.tens} stats`)).filter(Boolean).join(", ");
    piece.label = `${piece.not ? "Not " : ""}${piece.named}${means ? `: ${means}` : ""}`;
  }
  // "Shooting over 40% from 3" is about threes only.
  pieces.forEach((piece, i) => {
    const next = pieces[i + 1];
    if (piece.order === "shot_percent" && !piece.said && next?.sign && ["shot_percent", "three_percent", "free_throw_percent", "true_shooting", "shooting"].includes(next.stat)) {
      next.start = piece.start;
      pieces.splice(i, 1);
    }
  });
  // "Top 5 guards" are as good as "best guards".
  lone ??= pieces.find((piece) => piece.direction);
  if (lone) {
    const direction = lone.direction;
    const list = pieces.find((piece) => piece.order && !piece.said);
    const about = pieces.find(({ stat }) => stat && !["age", "height", "weight", "experience", "draft_pick", "salary", "games", "minutes"].includes(stat));
    if (list) Object.assign(list, ordered(list.order, direction, 0), list.limit && { label: list.label });
    else if (["best", "top", "worst"].includes(direction) && !pieces.some((piece) => piece.order || piece.parts?.some(({ order }) => order)) && (!about || direction === "worst")) {
      pieces.push({ ...ordered(about?.stat ?? NOTHING_ELSE, direction, 0), start: lone.start, end: lone.limit ? lone.start : lone.end });
    }
  }
  return {
    // "Most points in a season since 2000": what is said about the seasons goes for "in a season" too.
    pieces: pieces.filter((piece) => !piece.any || !pieces.some((other) => other.when && !other.any && !other.latest)).sort((a, b) => a.start - b.start),
    unknown,
    asides: [...new Set(asides)],
    versus,
  };
}
