// The Search tab. Names are found while someone types, in one file with everyone (search_names in nba_data.py), best
// known first. Anything else, such as "guards over 20 points", is a list of players from the numbers the graphs use:
// a file for each season, and one for each stat over all seasons.
//
// What is typed is all there is: search_words.js cuts it into pieces, which are the chips, and the filters only write
// or replace a piece. It is in the address too, so that "back" and shared links work.

import { load, make, pictures, plain, seasonName, showNumber } from "shared";
import { TEAM_NICKNAMES } from "search_vocabulary";
import { COMPARED_AS, nearly as differsBy, understand, vocabularyOf } from "search_words";

const page = document.getElementById("search");
const input = document.getElementById("search-text");
const filters = document.getElementById("search-filters");
const form = filters.querySelector("form");
const chips = document.getElementById("search-chips");
const results = document.getElementById("search-results");
const { stats: STATS, rules: RULES } = JSON.parse(document.getElementById("search-facts").textContent);

const GROUPS = { playing: "Players", teams: "Teams", past: "Past players" };
const SHOWN = { playing: 6, teams: 3, past: 6 };  // Until "Show all" is clicked.
const SUGGESTED = 8;
const REMEMBERED = 6;
const MOST_INITIALS = 3;
const ROWS_AT_ONCE = 25;
const MOST_STATS = 4;  // That a row has room for.
const SAY_LOADING_AFTER_MS = 300;  // Most numbers are there sooner, and then it would only flicker.
const FULL_SEASON_GAMES = 82;
const EXAMPLES = [
  "most assists", "best field goal accuracy", "guards over 20 points", "tall guards who can shoot", "young playmakers in the west", "averaging a double-double", "most points in a game",
  "underpaid", "heating up", "players from france", "lebron vs kd", "lakers most points ever", "most blocks in the 90s", "best career scorers",
];
// What a player keeps, so that this season's list also says it about an earlier season.
const LASTING = ["height", "draft_pick"];
const TENS = ["points", "rebounds", "assists", "steals", "blocks"];  // What a double-double can be of.
const COMPARED = ["points", "rebounds", "assists", "true_shooting"];  // For "lebron vs curry", if nothing else is asked.
const SHORTEST_TO_GUESS = 5;
const LONG_NAME = 9;  // From here on, two letters may be wrong.
const SHORTEST_NAME = 3;  // Fewer letters only find a name that is just that.
// Said about who to list, not about how they play. So a list isn't in this order unless that is asked for.
const FACTS = [...LASTING, "weight", "age", "experience", "salary", "games", "minutes"];

const seasonOptions = [...form.when.querySelectorAll("[data-season]")];
const THIS_YEAR = Number(seasonOptions[0].dataset.season.slice(0, 4));
const PLAYOFFS = "-playoffs";
const PLAYOFFS_YEAR = Number(seasonOptions.find((option) => option.dataset.season.endsWith(PLAYOFFS))?.dataset.season.slice(0, 4) ?? THIS_YEAR - 1);

const everyone = await load(page.dataset.names).then((names) =>
  Object.keys(GROUPS).flatMap((group) => names[group].map(([id, name, detail, extra, groups]) => {
    const words = plain(name).split(" ");
    return {
      group, id, name, detail, groups, team: group === "teams" ? extra : undefined, facts: group === "playing" ? extra : undefined,
      words: group === "teams" ? [...words, plain(extra), ...plain(TEAM_NICKNAMES[extra]).split(" ")] : words,
      initials: words.map((word) => word[0]).join(""),
      opens: group !== "past" || extra,
    };
  }))).catch(() => null);
const byId = new Map(everyone?.map((one) => [one.id, one]));

const teams = everyone?.filter(({ group }) => group === "teams") ?? [];
const isStat = (word) => Object.values(STATS).some(({ words }) => words.includes(word.toLowerCase()));  // As "net" is.
const vocabulary = vocabularyOf(STATS, teams.map((team) => {
  // By its whole name, city or name: "Boston Celtics", "Boston" or "Celtics".
  const words = team.name.split(" ");
  const parts = words.slice(1).flatMap((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const own = parts.filter((part) => teams.every((other) => other === team || !other.name.includes(part)));
  const one = words.at(-1).replace(/s$/, "");  // "A Knick"
  return { ...team, called: [team.name, team.team, ...own, ...(one === words.at(-1) || isStat(one) ? [] : [one])] };
}), everyone?.filter(({ group }) => group !== "teams") ?? []);

const showAll = new Set();  // The groups that are shown in full.
let rowsShown = ROWS_AT_ONCE;

// --- Finding names

/** How many letters are wrong in `typed`, compared with the start of `word`. */
function mistakes(typed, word) {
  let row = [...Array(word.length + 1).keys()];
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (typed[i - 1] !== word[j - 1]));
    }
    row = next;
  }
  return Math.min(...row);
}

const allowedMistakes = (typed) => (typed.length < 4 ? 0 : typed.length < 7 ? 1 : 2);
const startsWith = (part, word) => word.startsWith(part);
const nearly = (part, word) => mistakes(part, word) <= allowedMistakes(part);

/** Who fits every word that was typed. */
const named = (typed, fits = startsWith) =>
  everyone.filter(({ words }) => typed.split(" ").every((part) => words.some((word) => fits(part, word))));

function find(typed) {
  const exact = named(typed);
  const byInitials = typed.length > 1 && typed.length <= MOST_INITIALS
    ? everyone.filter((one) => one.initials === typed && !exact.includes(one)) : [];
  return [...exact, ...byInitials];
}

// --- Finding players by what they do

const sum = (stat) => STATS[stat].label.replace(/^[A-Z](?=[a-z-])/, (letter) => letter.toLowerCase());
const COMPARE = { ">": (a, b) => a > b, ">=": (a, b) => a >= b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, "=": (a, b) => a === b };

/** Who the words that mean nothing else are about, as {found, guessed, unknown}: for each name the players that fit, whose
 * name is nearly spelled like that, and the rest. */
function peopleIn(unknown) {
  const runs = [...new Set(unknown.map(({ run }) => run))].map((run) => unknown.filter((word) => word.run === run));
  // Only the word that is being typed can be the start of a name.
  const typing = unknown.at(-1)?.end === input.value.trimEnd().length && unknown.at(-1).word;
  const found = runs.map((run) => named(run.map(({ word }) => word).join(" "), (part, word) => word === part || (part === typing && part.length >= SHORTEST_NAME && word.startsWith(part)))
    .filter(({ group, words }) => group === "playing" || (group === "past" && run.every(({ word }) => words.includes(word)))));
  // Nearly the right spelling is only a suggestion: most words that mean nothing here are no name.
  const guessed = runs.flatMap((run, i) => (found[i].length ? [] : named(run.map(({ word }) => word).join(" "), (part, word) => part.length >= SHORTEST_TO_GUESS && differsBy(part, word, part.length < LONG_NAME ? 1 : 2))
    .filter(({ group }) => group !== "teams").slice(0, 1).map((one) => ({ one, run }))));
  return { found: found.filter(({ length }) => length), guessed, unknown: runs.filter((_, i) => !found[i].length).flat() };
}

/** What the pieces ask for: which seasons, and in which order the players come. */
function questionOf(pieces, people, versus) {
  const parts = pieces.flatMap(({ parts, not, ...piece }) => (parts ?? [piece]).map((part) => ({ ...part, named: piece.named, not: part.not ?? not })));
  const all = (kind) => parts.filter((part) => part[kind] !== undefined);
  // Those who are compared are one for each name, and that is the best known who has it as a last name.
  const lastNamed = (found) => found.find(({ words }) => people.words.includes(words.at(-1))) ?? found[0];
  // "Curry threes" is about the one who plays now, unless a time is asked for.
  const nowadays = (found) => (!all("when").some(({ latest }) => !latest) && found.some(({ group }) => group === "playing") ? found.filter(({ group }) => group === "playing") : found);
  const names = people.found.map((found) => (versus ? [lastNamed(found)] : nowadays(found)));
  const players = [...all("player").filter(({ not }) => !not).map(({ player }) => player), ...names.flat()].map(({ id }) => id);
  const conditions = all("sign");
  const orders = all("order");
  const compared = versus && players.length > 1 && !orders.length && !conditions.length;
  const order = orders.find(({ by }) => by) ?? orders[0]
    ?? conditions.filter(({ not }) => !not).map(({ stat }) => ({ order: stat, low: Boolean(STATS[stat].less_is_better) })).find(({ order }) => !FACTS.includes(order))
    ?? { order: "points", low: false };
  const whens = all("when");
  const playoffs = whens.some((when) => when.playoffs);
  const past = players.some((id) => byId.get(id).group === "past") || all("team").some(({ team, not }) => team.former && !not) || all("active").some(({ active, not }) => active === Boolean(not));
  // In "2016 best scorers playoffs", which playoffs is said elsewhere.
  const former = all("team").filter(({ team, not }) => team.former && !not).map(({ team }) => team.former);
  const everyYear = former.length ? { from: Math.min(...former.map(({ from }) => from)), to: Math.max(...former.map(({ to }) => to)) } : { from: -Infinity, to: Infinity };
  // Nor were those who no longer play in the latest.
  const { from, to, games, career } = whens.findLast(({ latest }) => !latest) ?? (past ? everyYear : whens.at(-1) ?? { from: THIS_YEAR, to: THIS_YEAR });
  const tens = all("tens");
  return {
    conditions, order, players, from, to, games, career, playoffs, tens,
    stats: [...new Set([order.order, ...conditions.map(({ stat }) => stat), ...orders.map(({ order }) => order), ...(tens.length ? TENS.slice(0, 3) : []), ...(compared ? COMPARED : [])])],
    positions: all("position"),
    teams: all("team"),
    facts: all("fact"),
    active: all("active"),
    without: all("player").filter(({ not }) => not).map(({ player }) => player.id),
    limit: all("limit").at(-1)?.limit,
    everyone: all("everyone").length > 0 || players.length > 0,
  };
}

/** Where the numbers of a season are, or of its playoffs or the last games in it, or undefined if there are none. */
const fileOf = (year, { games, career, playoffs } = {}) =>
  seasonOptions.find((option) => option.dataset.season === (career ? "career" : games ? `last-${games}` : seasonName(year) + (playoffs ? PLAYOFFS : "")))?.value;

/** The players in a season, or that part of it, as {id, name, team, position, year, and every stat by name}. */
async function playersIn(year, part) {
  const file = await load(fileOf(year, part));
  return file.rows.map(([id, name, team, position, ...values]) =>
    ({ id, name, team, position, year, ...Object.fromEntries(file.stats.map((stat, i) => [stat, values[i]])) }));
}

const historyOf = (stat) => form.stat.querySelector(`option[value="${stat}"]`).dataset.seasons;

/** The same rows for several seasons, with only some stats. */
async function playersThrough({ from, to }, stats) {
  const rows = new Map();
  const histories = await Promise.all(stats.map((stat) => load(historyOf(stat))));
  histories.forEach((history, i) => {
    for (const [id, values] of Object.entries(history.rows)) {
      for (let at = 0; at < values.length; at += 2) {
        const year = values[at];
        if (year < from || year > to) continue;
        const key = `${id} ${year}`;
        if (!rows.has(key)) rows.set(key, { id: Number(id), name: history.names[id], year });
        rows.get(key)[stats[i]] = values[at + 1];
      }
    }
  });
  const now = to >= THIS_YEAR ? await playersIn(THIS_YEAR) : [];
  const first = Math.max(...histories.map(({ rows }) => Object.values(rows).reduce((first, [year]) => Math.min(first, year), Infinity)));
  return { rows: [...rows.values(), ...now], first };
}

class CannotSay extends Error {}

const known = (value) => value !== undefined && value !== null;

/** The answer to a question: its `rows` in order, how many were `left` out for playing too little, and `notes`. */
async function answer(question) {
  const { order, players, without, positions, teams, facts, tens, stats, from, to, games: lastGames, career, playoffs } = question;
  const notes = [];
  // "Older than LeBron" is about how old he is now.
  const conditions = await Promise.all(question.conditions.map(async (condition) => {
    if (!condition.than) return condition;
    const value = (await playersIn(THIS_YEAR)).find(({ id }) => id === condition.than.id)?.[condition.stat];
    if (!known(value)) throw new CannotSay(`There is no “${STATS[condition.stat].label}” for ${condition.than.name} this season.`);
    return { ...condition, value };
  }));
  const lasting = stats.filter((stat) => LASTING.includes(stat));
  const played = [...stats.filter((stat) => !LASTING.includes(stat)), ...(tens.length && from === to ? TENS.filter((stat) => !stats.includes(stat)) : [])];
  const single = from === to || career;
  // What a rank takes for each game of a season. Playoffs and careers are different, so their files say what it takes.
  const rules = played.filter((stat) => RULES[stat]).map((stat) => [stat, RULES[stat]]);
  const minimums = {};  // Those, by year.
  const loadRows = async (year) => {
    if (playoffs || career) minimums[year] = Object.entries((await load(fileOf(year, question))).minimums).filter(([stat]) => played.includes(stat));
    return playersIn(year, question);
  };
  const onlyNow = (stat) => {
    const { named } = conditions.find((condition) => condition.stat === stat) ?? {};
    return `${named ? `“${named}” goes by “${STATS[stat].label}”, which` : `“${STATS[stat].label}”`} is only known for this season.`;
  };
  let rows;
  if (playoffs && lastGames) throw new CannotSay("The last games are only known for the regular season.");
  if (playoffs && career) throw new CannotSay("Careers are only known for the regular season. Try “any season playoffs”.");
  if (single) {
    const span = career ? "whole careers" : lastGames ? `the last ${lastGames} games` : `${playoffs ? "the " : ""}${seasonName(from)}${playoffs ? " playoffs" : ""}`;
    if (!fileOf(from, question)) throw new CannotSay(`There are no stats for ${span}${online ? " on the phone version yet" : " yet"}.`);
    rows = await loadRows(career ? THIS_YEAR : from);
    if (players.length && !rows.some(({ id }) => players.includes(id))) {
      throw new CannotSay(`${players.map((id) => byId.get(id).name).join(" and ")} didn't play in ${span}.`);
    }
    const missing = played.find((stat) => rows.length && !rows.some((row) => known(row[stat])) && !(tens.length && TENS.includes(stat)));
    if (missing && !historyOf(missing)) throw new CannotSay(onlyNow(missing));
    if (missing) throw new CannotSay(`There is no “${STATS[missing].label}” for ${span}.`);
    if (career) notes.push("These are averages per game, not totals.");
    if (career && teams.length) notes.push("A career counts for the last team of a player.");
  } else {
    const now = played.find((stat) => !historyOf(stat));
    if (now) throw new CannotSay(onlyNow(now));
    if (teams.length || playoffs) {
      // Teams, and every playoffs, are only in the file of each season.
      const years = seasonOptions.map(({ dataset }) => Number(dataset.season.slice(0, 4))).filter((year, i, all) => year >= from && year <= to && all.indexOf(year) === i && fileOf(year, question));
      if (!years.length) throw new CannotSay(`There are no stats for that time${online ? " on the phone version yet" : " yet"}.`);
      rows = (await Promise.all(years.map(loadRows))).flat();
      if (playoffs) {
        const first = Math.min(...years);
        notes.push(`${years.length} playoffs are saved, from ${seasonName(first)} on${Math.max(...years) - first + 1 > years.length ? ", with some missing" : ""}.`);
      }
      if (teams.length) notes.push("A season counts for the last team a player had in it.");
    } else {
      const wanted = new Set([...played, "games", ...rules.flatMap(([, [, of]]) => (of === "games" ? [] : [of])), ...(tens.length ? TENS : [])]);
      const through = await playersThrough(question, [...wanted]);
      rows = through.rows;
      if (through.first > Math.max(from, 0)) notes.push(`These numbers start in ${seasonName(through.first)}.`);
    }
    if (teams.some(({ team }) => team.group)) notes.push("Conferences and divisions are as they are now.");
  }
  if ((from < THIS_YEAR || lastGames) && (positions.length || lasting.length)) {
    // Not known for each season, but it is for whoever still plays.
    const now = new Map((await playersIn(THIS_YEAR)).map((row) => [row.id, row]));
    rows = rows.map((row) => ({ ...row, position: now.get(row.id)?.position ?? "", ...Object.fromEntries(LASTING.map((stat) => [stat, now.get(row.id)?.[stat]])) }));
  }
  const nowOnly = [positions.length && "position", lasting.includes("height") && "height", lasting.includes("draft_pick") && "draft pick", facts.length && "where someone is from or was drafted"].filter(Boolean);
  if (from < THIS_YEAR && nowOnly.length) {
    const text = nowOnly.join(nowOnly.length > 2 ? ", " : " and ");
    notes.push(`${text[0].toUpperCase()}${text.slice(1)} ${nowOnly.length > 1 ? "are" : "is"} only known for players of this season, so nobody else is listed.`);
  }

  const seasonGames = {};
  for (const { year, games } of rows) seasonGames[year] = Math.max(seasonGames[year] ?? 0, games);
  const meets = (row, { stat, sign, value, most, not }) => known(row[stat]) && (COMPARE[sign](row[stat], value) && (!known(most) || row[stat] <= most)) !== Boolean(not);
  // Of several positions, teams or places any will do, but none of those that are ruled out.
  const allowed = (choices, fits) => (!choices.some(({ not }) => !not) || choices.some((choice) => !choice.not && fits(choice))) && !choices.some((choice) => choice.not && fits(choice));
  const fitting = rows.filter((row) =>
    known(row[order.order])
    && conditions.every((condition) => meets(row, condition))
    && tens.every(({ tens, not }) => (TENS.filter((stat) => row[stat] >= 10).length >= tens) !== Boolean(not))
    && allowed(positions, ({ position }) => row.position?.includes(position))
    && (!positions.length || row.position)
    && allowed(teams, ({ team }) => team.codes.includes(row.team) && (!team.former || (row.year >= team.former.from && row.year <= team.former.to)))
    && [...new Set(facts.map(({ fact }) => fact.field))].every((field) => {
      const value = byId.get(row.id)?.facts?.[field]?.trim();
      return value && allowed(facts.filter(({ fact }) => fact.field === field), ({ fact }) => fact.values.includes(value) !== Boolean(fact.not));
    })
    && (!players.length || players.includes(row.id))
    && question.active.every(({ active, not }) => (active === (byId.get(row.id)?.group === "playing")) !== Boolean(not))
    && !without.includes(row.id));

  // By the same rules as the Stats tab.
  const takes = (year) => (minimums[year] ?? rules).map(([, [amount, of]]) =>
    [Math.ceil(Number((amount * (minimums[year] ? 1 : seasonGames[year])).toFixed(6))), of]);
  const taken = Object.fromEntries(Object.keys(seasonGames).map((year) => [year, takes(year)]));
  const enough = (row) => taken[row.year].every(([amount, of]) => (of === "games" ? row.games : row.games * row[of]) >= amount);
  const ranked = question.everyone ? fitting : fitting.filter(enough);
  if (ranked.length < fitting.length) {
    const amounts = single ? takes(rows[0].year) : rules.map(([, [share, of]]) => [Math.ceil(Number((share * FULL_SEASON_GAMES).toFixed(6))), of]);
    notes.push(!single && playoffs ? "Takes enough games, as on the Stats tab."
      : `Takes at least ${[...new Map(amounts.map(([amount, of]) => [of, `${amount.toLocaleString("en-US")} ${of === "games" ? "games" : sum(of)}`])).values()].join(" and ")}${single ? "" : " in a full season"}, as on the Stats tab.`);
  }
  const side = order.low ? 1 : -1;
  ranked.sort((a, b) => side * (a[order.order] - b[order.order]) || (b.points ?? 0) - (a.points ?? 0) || b.year - a.year);
  return { rows: ranked.slice(0, question.limit), left: fitting.length - ranked.length, notes };
}

// --- What was opened last, on this device

function remembered() {
  const opened = JSON.parse(localStorage.searchOpened ?? "[]");
  return opened.map((id) => byId.get(id)).filter((one) => one?.opens);
}

function remember({ id }) {
  localStorage.searchOpened = JSON.stringify([id, ...remembered().map((one) => one.id).filter((other) => other !== id)].slice(0, REMEMBERED));
}

// --- Changing what is typed

function type(text) {
  input.value = text.replace(/\s+/g, " ").trim();
  input.dispatchEvent(new Event("input"));
}

/** Puts a text in place of some pieces, or at the end. */
function write(text, pieces = []) {
  let typed = input.value;
  for (const { start, end } of pieces.toSorted((a, b) => b.start - a.start)) typed = `${typed.slice(0, start)} ${typed.slice(end)}`;
  type(`${typed} ${text}`);
}

// --- Showing

const online = "online" in page.dataset;
const button = (text, onclick, name) => make("button", { type: "button", class: name, onclick }, text);
const list = (title, cards, ...more) => [make("h2", {}, title, ...more), make("ul", { class: "players" }, ...cards)];
const message = (text) => make("p", { class: "search-none" }, text);

/** Someone who was found. With the `row` of a list, also the stats it is about. */
function card(one, row, stats = []) {
  const { group, id, name, detail, opens } = one;
  const link = opens && { href: page.dataset[group === "teams" ? "team" : "player"].replace("/0", `/${id}`), onclick: () => remember(one) };
  const [first, ...others] = stats.slice(0, MOST_STATS).map((stat) => ({ stat, text: showNumber(row[stat], STATS[stat]) }));
  return make("li", {}, make(opens ? "a" : "div", { class: "player", ...link }, ...pictures(group === "teams" ? "teams" : "players", id),
    make("span", { class: "player-name" }, name,
      make("span", { class: "search-detail" }, row ? [row.team, row.year !== THIS_YEAR && seasonName(row.year), row.position].filter(Boolean).join(" · ") : detail),
      others.length > 0 && make("span", { class: "search-detail" }, others.map(({ stat, text }) => `${text} ${STATS[stat].short}`).join(" · ")),
      !opens && !row && make("span", { class: "search-detail" }, "Only on your Mac for now")),
    first && make("span", { class: "search-value" }, first.text, make("small", {}, STATS[first.stat].short))));
}

function showStart() {
  const opened = remembered();
  results.replaceChildren(
    ...(opened.length ? list("Opened last", opened.map((one) => card(one)), button("Clear", () => { localStorage.removeItem("searchOpened"); show(); })) : []),
    make("h2", {}, "Try"),
    make("div", { class: "search-examples" }, ...EXAMPLES.map((example) => button(example, () => type(example), "search-chip"))),
    ...list("Top scorers lately", everyone.filter(({ group }) => group === "playing").slice(0, SUGGESTED).map((one) => card(one))));
}

function showNames(matches, note) {
  results.replaceChildren(
    ...(note ? [message(note)] : []),
    ...Object.entries(GROUPS).flatMap(([group, title]) => {
      const found = matches.filter((one) => one.group === group);
      if (!found.length) return [];
      const shown = showAll.has(group) ? found : found.slice(0, SHOWN[group]);
      const rest = button(`Show all ${found.length}`, () => { showAll.add(group); show(); });
      return [...list(title, shown.map((one) => card(one))), ...(shown.length < found.length ? [rest] : [])];
    }));
}

/** `namesakes` are called what was typed, though it also means something, such as "butler". */
async function showPlayers({ pieces, unknown, asides, versus }, turn, namesakes) {
  const people = peopleIn(unknown);
  const question = questionOf(pieces, { ...people, words: unknown.map(({ word }) => word) }, versus);
  const { order, stats, from, to, career } = question;
  const notes = [...asides, ...(people.unknown.length ? [`Didn't understand “${people.unknown.map(({ word }) => word).join(" ")}”, so that was left out.`] : [])];
  const whens = pieces.filter((piece) => piece.when);
  const elsewhere = whens.length === 1 && whens[0].latest
    ? button("Search all playoffs", () => write("any season"))
    : from === THIS_YEAR && to === THIS_YEAR
    ? button("Search every season", () => write("any season", whens))
    : button("Search this season", () => write("this season", whens));
  let found;
  const loading = setTimeout(() => { if (turn === showing) results.replaceChildren(message("Loading…")); }, SAY_LOADING_AFTER_MS);
  try {
    found = await answer(question);
  } catch (error) {
    if (turn !== showing) return;
    if (!(error instanceof CannotSay)) console.error(error);
    results.replaceChildren(...notes.map(message), message(error instanceof CannotSay ? error.message : "Can't get the numbers right now. Check your internet connection, then try again."), elsewhere);
    return;
  } finally {
    clearTimeout(loading);
  }
  if (turn !== showing) return;
  const { rows, left } = found;
  const orders = pieces.filter((piece) => piece.order);
  const shownStats = [order.order, ...stats.filter((stat) => stat !== order.order)];
  const choice = make("select", { "aria-label": "Order", autocomplete: "off", onchange: ({ target }) => write(target.value, orders.filter((piece) => piece.by || target.selectedOptions[0].dataset.stat === piece.order)) },
    ...shownStats.flatMap((stat) => [["Highest", "highest", false], ["Lowest", "lowest", true]].map(([label, word, low]) =>
      make("option", { value: `by ${word} ${sum(stat)}`, "data-stat": stat, selected: stat === order.order && low === Boolean(order.low) && "" }, `${label} ${STATS[stat].short}`))));
  const count = `${rows.length.toLocaleString("en-US")} ${from === to || career ? (rows.length === 1 ? "player" : "players") : (rows.length === 1 ? "season" : "seasons")}`;
  const shown = rows.slice(0, rowsShown).map((row) => ({ row, one: byId.get(row.id) ?? { group: "past", id: row.id, name: row.name } }));
  const [heading, cards] = list(count, shown.map(({ row, one }) => card(one, row, shownStats)), choice);
  results.replaceChildren(
    ...(namesakes.length ? list(`Called “${input.value.trim()}”`, namesakes.slice(0, SHOWN.playing).map((one) => card(one))) : []),
    ...(rows.length ? [heading] : []),
    ...[...notes, ...found.notes].map(message),
    ...people.guessed.map(({ one, run }) => button(`Did you mean ${one.name}?`, () => write(one.name, run))),
    ...(left ? [button(`Include ${left.toLocaleString("en-US")} who played less`, () => write("including few games"))] : []),
    ...(rows.length ? [cards] : [message(left ? "Nobody who played enough fits all of this." : "Nobody fits all of this. The numbers are per game.")]),
    ...(rows.length > rowsShown ? [button(`Show ${Math.min(ROWS_AT_ONCE, rows.length - rowsShown)} more`, () => { rowsShown += ROWS_AT_ONCE; show(); })] : []),
    ...(shown.some(({ one }) => !one.opens) ? [message("Players who don't open here do on your Mac.")] : []),
    ...(!rows.length && !left ? [elsewhere] : []));
}

function showChips(pieces) {
  chips.replaceChildren(
    ...pieces.map((piece) => make("button", { type: "button", class: "search-chip", "aria-label": `Remove ${piece.label}`, onclick: () => write("", [piece]) }, `${piece.label} ✕`)),
    ...(pieces.length > 1 ? [button("Clear all", () => type(""))] : []));
  // The filters show the same. A choice they don't have, such as "since 2000", is added.
  for (const [name, label] of [["position", (piece) => piece.position], ["team", (piece) => piece.team?.name], ["when", (piece) => piece.when && piece.label]]) {
    form[name].querySelector("[data-typed]")?.remove();
    const wanted = pieces.map(label).filter(Boolean).at(-1);
    const option = wanted ? [...form[name].options].find((option) => option.textContent === wanted) : form[name].options[0];
    if (option) option.selected = true;
    else form[name].append(make("option", { "data-typed": "", selected: "" }, wanted));
  }
}

let showing = 0;  // Counts up, so that numbers that arrive late don't replace a newer list.
let pieces = [];

function show() {
  const turn = ++showing;
  const typed = plain(input.value);
  if (!everyone) {
    results.replaceChildren(message("Can't get the names right now. Check your internet connection, then open this page again."));
    return;
  }
  const understood = understand(input.value, vocabulary, THIS_YEAR, PLAYOFFS_YEAR);
  const { unknown, asides, versus } = understood;
  const typedNames = typed ? find(typed) : [];
  // In "curry stats" only the name is left to go by.
  const matches = typedNames.length || understood.pieces.length ? typedNames : peopleIn(unknown).found.flat();
  // A name wins, so "Magic Johnson" isn't about Orlando, and "young" alone is Trae Young. But "ast" is assists, though
  // someone has those initials.
  const whole = matches.some(({ words }) => typed.split(" ").every((part) => words.includes(part)));
  const people = understood.pieces.flatMap(({ player, team, not }) => (not ? [] : [player ?? byId.get(team?.id)].filter(Boolean)));
  // "Lakers players" is a list, unlike "the lakers" or "lakers and celtics".
  const besides = understood.pieces.toReversed().reduce((text, { start, end }) => text.slice(0, start) + text.slice(end), input.value).replace(/\b(and|or|the)\b/gi, "");
  const asksList = !versus && /\p{L}/u.test(besides) && people.some(({ group }) => group === "teams");
  const onlyPeople = !asksList && people.length > 0 && people.length === understood.pieces.length && !unknown.length && !asides.length;
  const compares = versus && people.length + new Set(unknown.map(({ run }) => run)).size > 1 && !people.some(({ group }) => group === "teams") && peopleIn(unknown).unknown.length === 0;
  const name = !compares && (onlyPeople || (matches.length > 0 && (unknown.length > 0 || (whole && understood.pieces.every(({ soft }) => soft)))));
  pieces = name ? [] : understood.pieces;
  showChips(pieces);
  if (!typed && !pieces.length) showStart();
  // "Most triple doubles ever" has nothing left to list.
  else if (asides.length && !unknown.length && pieces.every(({ when }) => when)) showNames(matches, whole ? "" : asides.join(" "));
  // "Players" and "league leaders" ask for nobody in particular.
  else if (pieces.length || compares || (!unknown.length && !asides.length && !matches.length && !onlyPeople)) showPlayers(understood, turn, whole && /^[\p{L}\p{M}'’.]+$/u.test(input.value.trim()) ? matches.filter(({ words, group }) => group !== "teams" && words.includes(typed)) : []);
  else if (matches.length || onlyPeople) showNames([...new Set([...people, ...matches])]);
  else if (asides.length) results.replaceChildren(...asides.map(message));
  else {
    const near = named(typed, nearly);
    const text = input.value.trim();
    showNames(near, near.length ? `Nobody is called “${text}”. Did you mean:` : `Nothing found for “${text}”. Try a first or last name, or something like “guards over 20 points”.`);
  }
}

// --- What someone does

input.addEventListener("input", () => {
  clearTimeout(window.reloadTimer);  // Getting the latest stats reloads the page. Don't do it while someone types.
  showAll.clear();
  rowsShown = ROWS_AT_ONCE;
  history.replaceState(null, "", input.value.trim() ? `?${new URLSearchParams({ q: input.value.trim() })}` : location.pathname);
  show();
});

filters.addEventListener("toggle", () => clearTimeout(window.reloadTimer));
form.addEventListener("change", ({ target }) => {
  if (target.name === "stat") form.amount.placeholder = { "%": "40%", $: "$20M", height: "6'10" }[STATS[target.value].unit] ?? "20";
  if (!["position", "team", "when"].includes(target.name)) return;
  const option = target.selectedOptions[0];
  write(target.selectedIndex ? option.textContent : "", pieces.filter((piece) => piece[target.name] !== undefined));
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!form.amount.value.trim()) return form.amount.focus();
  const text = `${COMPARED_AS[form.sign.value]} ${form.amount.value} ${sum(form.stat.value)}`;
  form.amount.value = "";
  write(text);
});

// Enter opens the first one. The arrows go through the list, and Escape starts over.
page.addEventListener("keydown", (event) => {
  if (event.target !== input && !event.target.matches("a.player")) return;
  const links = [input, ...results.querySelectorAll("a")];
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step) {
    event.preventDefault();
    links[(links.indexOf(document.activeElement) + step + links.length) % links.length].focus();
  } else if (event.key === "Enter" && event.target === input && plain(input.value)) {
    links[1]?.click();
  } else if (event.key === "Escape") {
    type("");
    input.focus();
  }
});

// Coming back to a page the browser kept: what was opened just now is in the list too.
addEventListener("pageshow", (event) => { if (event.persisted) show(); });

input.value ||= new URLSearchParams(location.search).get("q") ?? "";
show();
