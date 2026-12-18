// The Search tab. Names are found while someone types, in one file with everyone (search_names in nba_data.py), best
// known first. Anything else, such as "guards over 20 points", is a list of players from the numbers the graphs use:
// a file for each season, and one for each stat over all seasons.
//
// What is typed is all there is: search_words.js cuts it into pieces, which are the chips, and the filters only write
// or replace a piece. It is in the address too, so that "back" and shared links work.

import { load, make, pictures, plain, seasonName, showNumber } from "shared";
import { COMPARED_AS, understand, vocabularyOf } from "search_words";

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
  "guards over 20 points", "25 points 10 rebounds", "best 3-point accuracy", "under 23 years old 15 points",
  "most points in a season since 2000", "most blocks in the 1990s", "youngest",
];
const NICKNAMES = { PHI: "sixers", CLE: "cavs", DAL: "mavs", MIN: "wolves", POR: "blazers", GSW: "dubs", OKC: "okc thunder" };
// What a player keeps, so that this season's list also says it about an earlier season.
const LASTING = ["height", "draft_pick"];
// Said about who to list, not about how they play. So a list isn't in this order unless that is asked for.
const FACTS = [...LASTING, "age", "experience", "salary", "games", "minutes"];

const seasonOptions = [...form.when.querySelectorAll("[data-season]")];
const THIS_YEAR = Number(seasonOptions[0].dataset.season.slice(0, 4));
const PLAYOFFS = "-playoffs";
const PLAYOFFS_YEAR = Number(seasonOptions.find((option) => option.dataset.season.endsWith(PLAYOFFS))?.dataset.season.slice(0, 4) ?? THIS_YEAR - 1);

const everyone = await load(page.dataset.names).then((names) =>
  Object.keys(GROUPS).flatMap((group) => names[group].map(([id, name, detail, extra]) => {
    const words = plain(name).split(" ");
    return {
      group, id, name, detail, team: group === "teams" ? extra : undefined,
      words: group === "teams" ? [...words, plain(extra), ...(NICKNAMES[extra]?.split(" ") ?? [])] : words,
      initials: words.map((word) => word[0]).join(""),
      opens: group !== "past" || extra,
    };
  }))).catch(() => null);
const byId = new Map(everyone?.map((one) => [one.id, one]));

const teams = everyone?.filter(({ group }) => group === "teams") ?? [];
const vocabulary = vocabularyOf(STATS, teams.map((team) => {
  // By its whole name, city or name: "Los Angeles Lakers", "Los Angeles" (if no other team is from there) or "Lakers".
  const words = team.name.split(" ");
  const parts = words.slice(1).flatMap((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const own = parts.filter((part) => teams.every((other) => other === team || !other.name.includes(part)));
  return { ...team, called: [team.name, team.team, ...own, ...(NICKNAMES[team.team]?.split(" ") ?? [])] };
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
const COMPARE = { ">": (a, b) => a > b, ">=": (a, b) => a >= b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, "=": (a, b) => Math.floor(a) === b };

/** What the pieces ask for: which seasons, and in which order the players come. */
function questionOf(pieces, unknown) {
  const all = (kind) => pieces.filter((piece) => piece[kind] !== undefined);
  const conditions = all("sign");
  const orders = all("order");
  const order = orders.find(({ by }) => by) ?? orders[0]
    ?? conditions.map(({ stat }) => ({ order: stat, low: Boolean(STATS[stat].less_is_better) })).find(({ order }) => !FACTS.includes(order))
    ?? { order: "points", low: false };
  const players = all("player").map(({ player }) => player.id);
  // Words that mean nothing here can still be a part of a name, as in "curry threes".
  const name = unknown.length && named(unknown.map(({ word }) => word).join(" ")).length ? unknown.map(({ word }) => word) : [];
  const whens = all("when");
  const playoffs = whens.some((when) => when.playoffs);
  // In "2016 best scorers playoffs", which playoffs is said elsewhere.
  const { from, to, games } = whens.findLast(({ latest }) => !latest) ?? whens.at(-1)
    ?? (players.some((id) => byId.get(id).group === "past") ? { from: -Infinity, to: Infinity } : { from: THIS_YEAR, to: THIS_YEAR });
  return {
    conditions, order, players, name, from, to, games, playoffs,
    stats: [...new Set([order.order, ...conditions.map(({ stat }) => stat), ...orders.map(({ order }) => order)])],
    positions: all("position").map(({ position }) => position),
    teams: all("team").map(({ team }) => team),
    limit: all("limit").at(-1)?.limit,
    everyone: all("everyone").length > 0 || players.length > 0 || name.length > 0,
  };
}

/** Where the numbers of a season are, or of its playoffs or the last games in it, or undefined if there are none. */
const fileOf = (year, { games, playoffs } = {}) =>
  seasonOptions.find((option) => option.dataset.season === (games ? `last-${games}` : seasonName(year) + (playoffs ? PLAYOFFS : "")))?.value;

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

/** The answer to a question: its `rows` in order, how many were `left` out for playing too little, and `notes`. */
async function answer(question) {
  const { conditions, order, players, name, positions, teams, stats, from, to, games: lastGames, playoffs } = question;
  const notes = [];
  const lasting = stats.filter((stat) => LASTING.includes(stat));
  const played = stats.filter((stat) => !LASTING.includes(stat));
  // What a rank takes for each game of a season. Playoffs are too short for that, so their file says what it takes.
  let rules = played.filter((stat) => RULES[stat]).map((stat) => RULES[stat]);
  let rows;
  if (playoffs && lastGames) throw new CannotSay("The last games are only known for the regular season.");
  if (playoffs && from !== to) throw new CannotSay("The playoffs can only be searched one season at a time.");
  if (from === to) {
    const span = lastGames ? `the last ${lastGames} games` : `${playoffs ? "the " : ""}${seasonName(from)}${playoffs ? " playoffs" : ""}`;
    if (!fileOf(from, question)) throw new CannotSay(`There are no stats for ${span}${online ? " on the phone version yet" : " yet"}.`);
    rows = await playersIn(from, question);
    if (playoffs) {
      const { minimums } = await load(fileOf(from, question));
      rules = played.filter((stat) => minimums[stat]).map((stat) => minimums[stat]);
    }
    const missing = played.find((stat) => rows.length && rows.every((row) => row[stat] === undefined || row[stat] === null));
    if (missing) throw new CannotSay(`There is no “${STATS[missing].label}” for ${span}.`);
  } else {
    if (teams.length) throw new CannotSay("A team can only be searched one season at a time.");
    const now = played.find((stat) => !historyOf(stat));
    if (now) throw new CannotSay(`${STATS[now].label} is only known for this season.`);
    const wanted = new Set([...played, "games", ...rules.flatMap(([, of]) => (of === "games" ? [] : of === "minutes" ? ["minutes"] : [of]))]);
    const through = await playersThrough(question, [...wanted]);
    rows = through.rows;
    if (through.first > Math.max(from, 0)) notes.push(`These numbers start in ${seasonName(through.first)}.`);
  }
  if (from < THIS_YEAR && (positions.length || lasting.length)) {
    // Not known for each season, but it is for whoever still plays.
    const now = new Map((await playersIn(THIS_YEAR)).map((row) => [row.id, row]));
    rows = rows.map((row) => ({ ...row, position: now.get(row.id)?.position ?? "", ...Object.fromEntries(LASTING.map((stat) => [stat, now.get(row.id)?.[stat]])) }));
    notes.push("Position, height and draft pick are only known for players of this season, so nobody else is listed.");
  }

  const seasonGames = {};
  for (const { year, games } of rows) seasonGames[year] = playoffs ? 1 : Math.max(seasonGames[year] ?? 0, games);
  const known = (value) => value !== undefined && value !== null;
  const fitting = rows.filter((row) =>
    known(row[order.order])
    && conditions.every(({ stat, sign, value, most }) => known(row[stat]) && COMPARE[sign](row[stat], value) && (!most || row[stat] <= most))
    && (!positions.length || positions.some((position) => row.position?.includes(position)))
    && (!teams.length || teams.some(({ team }) => row.team === team))
    && (!players.length || players.includes(row.id))
    && name.every((part) => plain(row.name).split(" ").some((word) => word.startsWith(part))));

  // By the same rules as the Stats tab.
  const enough = (row) => rules.every(([share, of]) =>
    (of === "games" ? row.games : row.games * row[of]) >= Math.ceil(Number((share * seasonGames[row.year]).toFixed(6))));
  const ranked = question.everyone ? fitting : fitting.filter(enough);
  if (ranked.length < fitting.length) {
    const games = from === to ? seasonGames[from] : FULL_SEASON_GAMES;
    const takes = [...new Map(rules.map(([share, of]) => [of, Math.ceil(Number((share * games).toFixed(6)))]))]
      .map(([of, amount]) => `${amount} ${of === "games" ? "games" : sum(of)}`);
    notes.push(`Takes at least ${takes.join(" and ")}${from === to ? "" : " in a full season"}, as on the Stats tab.`);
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

async function showPlayers(pieces, unknown, turn) {
  const question = questionOf(pieces, unknown);
  const { order, stats, from, to } = question;
  const notes = unknown.length && !question.name.length ? [`Didn't understand “${unknown.map(({ word }) => word).join(" ")}”, so that was left out.`] : [];
  const whens = pieces.filter((piece) => piece.when);
  const elsewhere = from === THIS_YEAR && to === THIS_YEAR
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
  const count = `${rows.length.toLocaleString("en-US")} ${from === to ? (rows.length === 1 ? "player" : "players") : (rows.length === 1 ? "season" : "seasons")}`;
  const shown = rows.slice(0, rowsShown).map((row) => ({ row, one: byId.get(row.id) ?? { group: "past", id: row.id, name: row.name } }));
  const [heading, cards] = list(count, shown.map(({ row, one }) => card(one, row, shownStats)), choice);
  results.replaceChildren(
    ...(rows.length ? [heading] : []),
    ...[...notes, ...found.notes].map(message),
    ...(left ? [button(`Include ${left.toLocaleString("en-US")} who played less`, () => write("everyone"))] : []),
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
  const matches = typed ? find(typed) : [];
  // A name wins, so "Magic Johnson" isn't about Orlando. But "ast" is assists, though someone has those initials.
  const name = matches.length > 0 && (understood.unknown.length > 0 || understood.pieces.every((piece) => piece.team || piece.player));
  pieces = name ? [] : understood.pieces;
  showChips(pieces);
  if (!typed && !pieces.length) showStart();
  else if (pieces.length) showPlayers(pieces, understood.unknown, turn);
  else if (matches.length) showNames(matches);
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
