// Draws the Graphs tab. Which stats and ready-made graphs there are comes from graphs.py, along with the page.
// The numbers come in files: one for each season, and one for each stat's history (see graph_numbers, graph_games
// and graph_seasons in nba_data.py).
//
// Every choice is in `chosen` and in the address, so that a graph can be bookmarked and "back" works.
// Changing one goes through choose(), which draws everything again.

const facts = JSON.parse(document.getElementById("graph-facts").textContent);
const { kind, stats: STATS, graphs: READY_MADE, duel: DUEL_STATS } = facts;
const { page: PAGE, online: ONLINE } = document.getElementById("graph-facts").dataset;
const ONE = kind === "players" ? "player" : "team";

const form = document.getElementById("graph-choices");
const section = document.getElementById("graph");
const [title, note, canvas, meanings, numbers, explore] = section.children;
const search = document.getElementById("graph-search");
const found = document.getElementById("graph-found");
const picked = document.getElementById("graph-picked");
const views = document.getElementById("graph-views");

const MOST_PICKS = 3;  // As many as there are colors that everyone can tell apart (--pick-1 and so on).
const TREND_FROM = 3;  // Fewer points don't have a trend.
const LINK_FROM = 10;  // With fewer, two stats go together by chance too easily to say something about it.
const MATCHES = 5;
const BARS_AT_ONCE = kind === "players" ? 25 : 30;
const DAY = 24 * 60 * 60 * 1000;
const NO_RECORD = "–";
const THIS_SEASON = form.season.options[0].dataset.season;

// What is chosen when nothing else is. The graph itself is the first ready-made one.
const DEFAULTS = {
  view: "map", x: "", y: "", stat: "points", span: "games", smooth: "10", season: THIS_SEASON,
  who: "", position: "", team: "", order: "best", from: "", to: "", picks: "",
};
const FIRST = READY_MADE[facts.first];
const GRAPH_CHOICES = ["view", "x", "y", "stat", "span", "smooth"];  // What a ready-made graph can decide.

// --- Small things everything uses

function make(tag, attributes = {}, ...children) {
  const svg = ["svg", "g", "line", "path", "circle", "text", "image", "rect", "clipPath", "defs"].includes(tag);
  const element = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (value !== undefined && value !== false) element.setAttribute(name, value);
  }
  element.append(...children.filter((child) => child !== undefined && child !== null && child !== false));
  return element;
}

function show(value, stat, { signed = STATS[stat].signed } = {}) {
  if (value === undefined || value === null) return NO_RECORD;
  const { unit, decimals = 1 } = STATS[stat];
  if (unit === "height") return `${Math.floor(Math.round(value) / 12)}′${Math.round(value) % 12}″`;
  const number = Math.abs(value).toFixed(decimals);
  const sign = value < 0 && Number(number) ? "-" : signed && Number(number) ? "+" : "";
  return `${sign}${unit === "$" ? "$" : ""}${number}${unit === "$" ? "M" : unit ?? ""}`;
}

const about = (stat) => STATS[stat].about ?? STATS[stat].label;
// A stat's description, if it says more than its name does.
const meaning = (stat) => {
  const text = about(stat).replace(`${STATS[stat].label}: `, "");
  return [STATS[stat].label, `${STATS[stat].label} per game`].includes(text) ? "" : text[0].toUpperCase() + text.slice(1);
};
const axisName = (stat, phone) => `${phone ? STATS[stat].label : about(stat)}${STATS[stat].less_is_better ? " (less is better)" : ""}`;
const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const plain = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const seasonName = (year) => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
const lastName = (name) => name.split(" ").slice(1).join(" ") || name;
const teamName = (name) => name.match(/(Trail )?\S+$/)[0];
const shortName = (row) => (kind === "players" ? lastName : teamName)(row.name);

function picture(id) {
  if (kind === "players") return [make("img", { src: photo(id), alt: "", loading: "lazy" })];
  return ["dark", "light"].map((shade) => make("img", { class: `logo-on-${shade}`, src: logo(id, shade), alt: "", loading: "lazy" }));
}
const photo = (id) => `https://cdn.nba.com/headshots/nba/latest/260x190/${id}.png`;
const logo = (id, shade) => `https://cdn.nba.com/logos/nba/${id}/primary/${shade === "dark" ? "D" : "L"}/logo.svg`;

// The first columns of a table of numbers: who each row is about.
const WHO = kind === "players" ? ["Player", "Team"] : ["Team"];
const who = (row) => (kind === "players" ? [row.name, row.team] : [row.name]);

// --- The numbers

const files = new Map();
const names = new Map();  // Everyone seen in any file so far: {id: name}.

function load(address) {
  if (!files.has(address)) {
    const file = fetch(address).then((answer) => {
      if (!answer.ok) throw new Error(answer.status);
      return answer.json();
    });
    file.catch(() => files.delete(address));  // So that it is tried again.
    files.set(address, file);
  }
  return files.get(address);
}

// A season's file, with each row as {id, name, team, position, and every stat by name}.
const tables = new Map();
async function table(season) {
  if (!tables.has(season)) {
    const option = [...form.season.options].find((option) => option.dataset.season === season && option.getAttribute("value"));
    if (!option) return { season, rows: [], stats: [], minimums: {} };
    const file = await load(option.value);
    const rows = file.rows.map(([id, name, team, position, ...values]) => {
      names.set(String(id), name);
      return { id: String(id), name, team, position, ...Object.fromEntries(file.stats.map((stat, i) => [stat, values[i]])) };
    });
    tables.set(season, { ...file, rows });
  }
  return tables.get(season);
}

// Whether a player did enough for a rank, by the same rules as the Stats tab.
function qualifies(row, stat, { minimums }) {
  if (row[stat] === null || row[stat] === undefined) return false;
  const [needed, of] = minimums[stat] ?? [0];
  return !needed || (of === "games" ? row.games : row.games * row[of]) >= needed;
}

// The rows that a graph of these stats is about.
function rowsFor(stats, season) {
  const minutes = chosen.who || (chosen.view === "map" ? "20" : "0");
  return season.rows.filter((row) =>
    stats.every((stat) => row[stat] !== null && row[stat] !== undefined)
    && (kind === "teams" || minutes === "all"
      || (row.minutes >= Number(minutes) && stats.every((stat) => qualifies(row, stat, season))))
    && (!chosen.position || row.position.includes(chosen.position))
    && (!chosen.team || row.team === chosen.team));
}

// The best few by a stat, to have something to show when nobody is picked.
function best(stat, season, count) {
  const better = STATS[stat].less_is_better ? 1 : -1;
  return season.rows.filter((row) => qualifies(row, stat, season))
    .sort((a, b) => better * (a[stat] - b[stat])).slice(0, count).map((row) => row.id);
}

// Where the history of a stat is, or undefined if there is none.
const historyFile = (stat, span) =>
  form.stat.querySelector(`option[value="${stat}"]`)?.dataset[span === "games" ? "games" : "seasons"];

// --- What is chosen

let chosen;

function readAddress() {
  const address = Object.fromEntries(new URLSearchParams(location.search));
  const ready = READY_MADE[address.graph] ?? (GRAPH_CHOICES.some((name) => address[name]) ? {} : FIRST);
  chosen = { ...DEFAULTS };
  for (const name of GRAPH_CHOICES) if (ready[name]) chosen[name] = ready[name];
  for (const name of Object.keys(DEFAULTS)) if (address[name]) chosen[name] = address[name];
  // An address can be old or mistyped.
  for (const name of ["x", "y", "stat"]) if (!STATS[chosen[name]]) chosen[name] = FIRST[name] ?? DEFAULTS[name];
  if (!VIEWS[chosen.view]) chosen.view = DEFAULTS.view;
}

function choose(changes, { replace = false } = {}) {
  Object.assign(chosen, changes);
  history[replace ? "replaceState" : "pushState"](null, "", addressWith());
  draw();
}

// The address of the graph as it is now, but for these changes.
function addressWith(changes = {}) {
  const address = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...chosen, ...changes })) {
    if (GRAPH_CHOICES.includes(name) ? usedIn(name) : value !== DEFAULTS[name]) address.set(name, value);
  }
  return `?${address}`;
}

const usedIn = (name) => name === "view" || { map: ["x", "y"], rank: ["stat"], time: chosen.span === "games" ? ["stat", "span", "smooth"] : ["stat", "span"], duel: [] }[chosen.view].includes(name);

// Who is pointed out. Each keeps the place, and so the color, it was given: "201939,,1630595" has the first and third.
// Without any choice yet, some graphs suggest a few. NOBODY means that everyone was removed, so not to do that.
const NOBODY = "none";
const picks = () => (chosen.picks === NOBODY ? [] : chosen.picks.split(",").map((id, place) => ({ id, place })).filter(({ id }) => id));
const colorOf = (place) => `var(--pick-${place + 1})`;

// Adds someone to those pointed out, or removes them. `from` can be the ones a graph suggested.
function pick(id, from = picks()) {
  const places = Array.from({ length: MOST_PICKS }, (_, place) => from.find((one) => one.place === place)?.id ?? "");
  const at = places.indexOf(id);
  if (at >= 0) places[at] = "";
  else places[places.includes("") ? places.indexOf("") : MOST_PICKS - 1] = id;
  choose({ picks: places.join(",").replace(/,+$/, "") || NOBODY }, { replace: true });
}

// --- Drawing

let drawing = 0;  // Counts up, so that numbers that arrive late don't replace a newer graph.

async function draw() {
  const turn = ++drawing;
  closeCard();
  showChoices();
  section.classList.add("graph-loading");
  try {
    if (ONLINE !== undefined) await table(THIS_SEASON);  // Says who has a page there.
    const drawn = await VIEWS[chosen.view]();
    if (turn !== drawing) return;
    const ready = chosen.order === DEFAULTS.order && Object.values(READY_MADE).find((graph) =>
      GRAPH_CHOICES.every((name) => !graph[name] || !usedIn(name) || graph[name] === chosen[name]));
    title.textContent = ready ? ready.title : drawn.title;
    note.textContent = [ready && ready.note, drawn.note].filter(Boolean).join(" ");
    drawn.draw(ready);
    showMeanings();
    showNumbers = drawn.numbers;
    findMatches = drawn.matches;
    fillNumbers();
    fillMatches();
  } catch (error) {
    if (turn !== drawing) return;
    console.error(error);
    title.textContent = "Couldn't get the numbers";
    note.textContent = "";
    meanings.replaceChildren();
    showNumbers = findMatches = null;
    fillNumbers();
    fillMatches();
    canvas.replaceChildren(make("button", { type: "button", class: "graph-button", onclick: draw }, "Try again"));
  }
  section.classList.remove("graph-loading");
}

// On a phone, where the graph itself only has room for the names: what its stats are, unless that was said above it.
function showMeanings() {
  const stats = { map: [chosen.y, chosen.x], rank: [chosen.stat], time: [chosen.stat], duel: DUEL_STATS }[chosen.view];
  meanings.replaceChildren(...[...new Set(stats)].filter((stat) => meaning(stat) && !note.textContent.includes(about(stat)))
    .map((stat) => make("p", {}, make("b", {}, `${STATS[stat].label}:`), ` ${meaning(stat)}`)));
}

function empty(text, ...more) {
  canvas.replaceChildren(make("p", { class: "graph-empty" }, text), ...more);
}

function nobodyPicked(to) {
  empty(`Nobody picked. Search above for ${kind} to ${to}.`, make("button", { type: "button", class: "graph-button", onclick: () => choose({ picks: "" }) }, `Show the best ${kind}`));
}

// Says why a graph can't be shown, if one of its stats has no numbers in the season.
function missing(stats, season) {
  const stat = stats.find((stat) => !season.stats.includes(stat));
  if (!stat) return null;
  return {
    title: stats.map((stat) => STATS[stat].label).join(" vs. "),
    draw: () => empty(
      season.rows.length ? `There is no "${STATS[stat].label}" for ${season.season}.` : "The graphs appear once the season's first games have been played.",
      season.season !== THIS_SEASON && make("button", { type: "button", class: "graph-button", onclick: () => choose({ season: THIS_SEASON }) }, `Show ${THIS_SEASON}`),
    ),
  };
}

// Round numbers along an axis from about `least` to `most`, and the axis's ends.
function axis(values, stat, length, { room = 0.06 } = {}) {
  let [least, most] = [Math.min(...values), Math.max(...values)];
  const spare = (most - least) * room || 1;
  [least, most] = [least >= 0 ? Math.max(0, least - spare) : least - spare, most + spare];
  if (STATS[stat].unit === "%" && !STATS[stat].signed) most = Math.min(most, Math.max(100, ...values));
  const rough = (most - least) / Math.max(2, length / (length < 500 ? 50 : 70));
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 5, 10].map((size) => size * power).find((size) => size >= rough);
  if (STATS[stat].decimals === 0) step = Math.max(1, Math.round(step));
  if (STATS[stat].unit === "height") step = Math.max(2, step);
  const ticks = [];
  for (let tick = Math.ceil(least / step) * step; tick <= most + 1e-9; tick += step) ticks.push(Number(tick.toFixed(6)));
  const text = (tick) => {
    const { unit, signed } = STATS[stat];
    if (unit === "height") return show(tick, stat);
    return `${tick > 0 && signed ? "+" : ""}${unit === "$" ? "$" : ""}${Number(tick.toFixed(2))}${unit === "$" ? "M" : unit ?? ""}`;
  };
  return { least, most, ticks, text };
}

function svgSize() {
  const width = Math.max(300, canvas.clientWidth);
  return { width, height: width < 600 ? 400 : Math.min(680, Math.max(420, innerHeight - section.offsetTop - 120)) };
}

const VIEWS = { map: drawMap, rank: drawRanking, time: drawTime, duel: drawDuel };

// Two stats: everyone placed by both.
async function drawMap() {
  const season = await table(chosen.season);
  const { x, y } = chosen;
  const gap = missing([x, y], season);
  if (gap) return gap;
  const shown = rowsFor([x, y], season);
  const extra = picks().map(({ id }) => season.rows.find((row) => row.id === id))
    .filter((row) => row && !shown.includes(row) && row[x] !== null && row[y] !== null);
  const rows = [...shown, ...extra];

  return {
    title: `${STATS[y].label} vs. ${STATS[x].label.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())}`,
    note: rows.length ? `${linkBetween(shown, x, y)} ${shown.length >= TREND_FROM ? "The solid line is the trend, dashed lines are the average." : "Dashed lines are the average."} ${matchMedia("(hover: none)").matches ? "Tap" : "Click"} a ${ONE} for more.` : "",
    numbers: () => ({
      head: [...WHO, STATS[y].label, STATS[x].label],
      rows: rows.toSorted((a, b) => (STATS[y].less_is_better ? 1 : -1) * (a[y] - b[y])).map((row) => [...who(row), show(row[y], y), show(row[x], x)]),
    }),
    matches: () => bestMatches(y, season),
    draw(ready) {
      if (!rows.length) return empty("Nobody fits these choices. Try a different \"Who\", position or team.");
      const { width, height } = svgSize();
      const phone = width < 600;
      const area = { left: 46, right: width - 14, top: 24, bottom: height - 46 };
      const across = axis(rows.map((row) => row[x]), x, area.right - area.left);
      const up = axis(rows.map((row) => row[y]), y, area.bottom - area.top);
      // Better is always to the right and up.
      const scale = (value, { least, most }, from, to, stat) => {
        const share = (value - least) / (most - least);
        return from + (STATS[stat].less_is_better ? 1 - share : share) * (to - from);
      };
      const placeX = (value) => scale(value, across, area.left, area.right, x);
      const placeY = (value) => scale(value, up, area.bottom, area.top, y);
      const svg = make("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${about(y)} against ${about(x)}` });

      for (const tick of across.ticks) {
        svg.append(make("line", { class: "graph-grid", x1: placeX(tick), x2: placeX(tick), y1: area.top, y2: area.bottom }),
          make("text", { class: "graph-tick", x: placeX(tick), y: area.bottom + 17, "text-anchor": "middle" }, across.text(tick)));
      }
      for (const tick of up.ticks) {
        svg.append(make("line", { class: "graph-grid", x1: area.left, x2: area.right, y1: placeY(tick), y2: placeY(tick) }),
          make("text", { class: "graph-tick", x: area.left - 7, y: placeY(tick) + 4, "text-anchor": "end" }, up.text(tick)));
      }
      svg.append(
        make("text", { class: "graph-axis", x: 0, y: 12 }, `↑ ${axisName(y, phone)}`),
        make("text", { class: "graph-axis", x: area.right, y: height - 6, "text-anchor": "end" }, `${axisName(x, phone)} →`));

      if (shown.length) {
        const middle = [placeX(average(shown.map((row) => row[x]))), placeY(average(shown.map((row) => row[y])))];
        svg.append(make("line", { class: "graph-average", x1: middle[0], x2: middle[0], y1: area.top, y2: area.bottom }),
          make("line", { class: "graph-average", x1: area.left, x2: area.right, y1: middle[1], y2: middle[1] }));
        svg.append(...trendLine(shown.map((row) => ({ x: placeX(row[x]), y: placeY(row[y]) })), area));
      }
      // On a phone two long ones don't fit next to each other, so the right one goes a line further in.
      const corners = (ready?.corners ?? []).map((text, i, all) => {
        const tight = i % 2 && (text.length + all[i - 1].length) * 6.2 > area.right - area.left ? 15 : 0;
        return { text, right: i % 2 === 1, y: i < 2 ? area.top + 15 + tight : area.bottom - 8 - tight };
      });
      for (const { text, right, y } of corners) {
        svg.append(make("text", { class: "graph-corner", x: right ? area.right - 6 : area.left + 6, y, "text-anchor": right ? "end" : "start" }, text));
      }

      const colors = new Map(picks().map(({ id, place }) => [id, colorOf(place)]));
      const points = rows.map((row) => ({ row, x: placeX(row[x]), y: placeY(row[y]), color: colors.get(row.id) }));
      if (kind === "teams") {
        const size = phone ? 26 : 34;
        for (const point of [...points.filter((point) => !point.color), ...points.filter((point) => point.color)]) {
          point.mark = make("g", { class: "graph-mark" });
          if (point.color) point.mark.append(make("circle", { cx: point.x, cy: point.y, r: size / 2 + 4, class: "graph-ring", style: `stroke: ${point.color}` }));
          for (const shade of ["dark", "light"]) {
            point.mark.append(make("image", { class: `logo-on-${shade}`, href: logo(point.row.id, shade), x: point.x - size / 2, y: point.y - size / 2, width: size, height: size }));
          }
          svg.append(point.mark);
        }
      } else {
        drawPlayers(svg, points, area, phone, corners);
      }
      canvas.replaceChildren(svg);
      pointAt(svg, points, (row) => [[STATS[y].label, show(row[y], y)], [STATS[x].label, show(row[x], x)]]);
    },
  };
}

// Players are dots. Those who stand out, or are pointed out, get their face and name, as far as there is room.
function drawPlayers(svg, points, area, phone, corners) {
  const [spreadX, spreadY] = ["x", "y"].map((side) => {
    const middle = average(points.map((point) => point[side]));
    return { middle, size: Math.sqrt(average(points.map((point) => (point[side] - middle) ** 2))) || 1 };
  });
  const standsOut = (point) => (point.color ? 1000 : 0)
    + Math.hypot((point.x - spreadX.middle) / spreadX.size, (point.y - spreadY.middle) / spreadY.size);
  const radius = phone ? 13 : 17;
  const taken = corners.map(({ text, right, y }) => {
    const left = right ? area.right - 6 - text.length * 6 : area.left;
    return { left, right: left + text.length * 6 + 6, top: y - 13, bottom: y + 5 };
  });
  const nameOf = (row) => (points.some((other) => other.row !== row && shortName(other.row) === shortName(row)) ? `${row.name[0]}. ${shortName(row)}` : shortName(row));
  const free = (box) => box.left >= area.left - 4 && box.right <= area.right + 4 && box.bottom <= area.bottom + 4
    && !taken.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
  const named = [];
  for (const point of [...points].sort((a, b) => standsOut(b) - standsOut(a))) {
    if (named.length >= (phone ? 9 : 22) || (!point.color && standsOut(point) < 1.2)) break;
    const wide = nameOf(point.row).length * 6.6 + 6;
    const boxes = [1, -1].map((side) => ({
      side,
      left: point.x - (side > 0 ? radius : radius + wide), right: point.x + (side > 0 ? radius + wide : radius),
      top: point.y - radius, bottom: point.y + radius,
    }));
    const box = boxes.find(free) ?? (point.color && boxes[point.x > (area.left + area.right) / 2 ? 1 : 0]);
    if (!box) continue;
    taken.push(box);
    named.push({ ...point, side: box.side, point });
  }
  const withFace = new Set(named.map(({ point }) => point));
  for (const point of points) {
    if (!withFace.has(point)) svg.append(point.mark = make("circle", { class: "graph-dot", cx: point.x, cy: point.y, r: phone ? 4 : 5 }));
  }
  for (const { row, x, y, color, side, point } of named.reverse()) {
    const clip = `face-${row.id}`;
    point.mark = make("g", { class: "graph-mark" },
      make("clipPath", { id: clip }, make("circle", { cx: x, cy: y, r: radius })),
      make("circle", { class: "graph-face", cx: x, cy: y, r: radius }),
      make("image", { href: photo(row.id), x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius, preserveAspectRatio: "xMidYMin slice", "clip-path": `url(#${clip})` }),
      make("circle", { class: "graph-ring", cx: x, cy: y, r: radius, style: color ? `stroke: ${color}` : undefined }),
      make("text", { class: "graph-name", x: x + side * (radius + 4), y: y + 4, "text-anchor": side > 0 ? "start" : "end" }, nameOf(row)));
    svg.append(point.mark);
  }
}

// The straight line that fits points best: how steep it is, its height at an x, and how closely the points follow it,
// from -1 (exactly, downwards) through 0 (not at all) to 1.
function trend(points) {
  const [middleX, middleY] = ["x", "y"].map((side) => average(points.map((point) => point[side])));
  const sum = (value) => points.reduce((total, { x, y }) => total + value(x - middleX, y - middleY), 0);
  const [both, wide, high] = [sum((x, y) => x * y), sum((x) => x * x), sum((_, y) => y * y)];
  const steep = both / wide;
  return { steep, at: (x) => middleY + steep * (x - middleX), link: both / Math.sqrt(wide * high) };
}

// The trend of points on the graph, drawn from the first to the last as far as it stays inside.
function trendLine(points, area, color) {
  if (points.length < TREND_FROM) return [];
  const { steep, at } = trend(points);
  if (!Number.isFinite(steep)) return [];
  const edges = steep ? [area.top, area.bottom].map((y) => points[0].x + (y - at(points[0].x)) / steep) : [-Infinity, Infinity];
  const all = points.map((point) => point.x);
  const [from, to] = [Math.max(Math.min(...all), Math.min(...edges)), Math.min(Math.max(...all), Math.max(...edges))];
  return [make("line", { class: `graph-trend${color ? " graph-trend-own" : ""}`, x1: from, x2: to, y1: at(from), y2: at(to), style: color && `stroke: ${color}` })];
}

// How closely points follow their trend: from 1 (exactly, upwards) through 0 (not at all) to -1 (exactly, downwards).
// Null if they have no trend.
function correlation(points) {
  const link = points.length < TREND_FROM ? NaN : trend(points).link;
  return Number.isFinite(link) ? Number(link.toFixed(2)) : null;
}

const linkOf = (rows, x, y) => correlation(rows.map((row) => ({ x: row[x], y: row[y] })));

// How much two stats go together, as a number and in words. It is about the numbers themselves, whichever is better.
function linkBetween(rows, x, y) {
  const link = linkOf(rows, x, y);
  if (link === null) return "";
  const number = `Correlation: ${link.toFixed(2)} (1 is a perfect link, 0 is none, -1 is a perfect opposite).`;
  if (rows.length < LINK_FROM) return number;
  if (Math.abs(link) < 0.3) return `${number} These two have little to do with each other.`;
  const much = Math.abs(link) >= 0.7 ? "nearly always" : "often";
  // Better is always to the right and up, which turns the line around if less is better for one of the two.
  const turned = [x, y].filter((stat) => STATS[stat].less_is_better);
  return [
    number,
    link > 0 ? `When one is higher, the other ${much} is too.` : `When one is higher, the other is ${much} lower.`,
    turned.length === 1 && `The line goes ${link > 0 ? "down" : "up"} because less is better for "${STATS[turned[0]].label}", so its numbers run backwards.`,
  ].filter(Boolean).join(" ");
}

// Which stats go together with this one the most, and which go against it the most, among those the graph would show.
function bestMatches(y, season) {
  const all = season.stats.filter((x) => x !== y && STATS[x]).map((x) => ({ x, rows: rowsFor([x, y], season) }))
    .filter(({ rows }) => rows.length >= LINK_FROM)
    .map(({ x, rows }) => ({ x, link: linkOf(rows, x, y) })).filter(({ link }) => link !== null)
    .sort((a, b) => b.link - a.link);
  return { highest: all.slice(0, MATCHES), lowest: all.slice(MATCHES).slice(-MATCHES).reverse() };
}

// How steadily each line goes up or down, as a number.
function steadiness(lines) {
  const links = lines.map((line) => [shortName(line), correlation(line.points)]).filter(([, link]) => link !== null);
  return links.length && `Correlation: ${links.map(([name, link]) => `${name} ${link.toFixed(2)}`).join(", ")} (1 is steadily up, 0 is neither, -1 is steadily down).`;
}

// Shows the nearest one's numbers while pointing, and keeps them open, with what else there is to do, after a click.
function pointAt(svg, points, lines) {
  const nearest = (event) => {
    const box = svg.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const point = points.reduce((a, b) => (Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b));
    return Math.hypot(point.x - x, point.y - y) < 32 ? point : null;
  };
  svg.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || card?.dataset.open) return;
    const point = nearest(event);
    svg.style.cursor = point ? "pointer" : "";
    if (point) openCard(point, lines(point.row));
    else closeCard();
  });
  svg.addEventListener("pointerleave", () => card?.dataset.open || closeCard());
  svg.addEventListener("click", (event) => {
    const point = nearest(event);
    if (point) openCard(point, lines(point.row), true);
    else closeCard();
  });
}

let card, marked;

function closeCard() {
  card?.remove();
  marked?.classList.remove("graph-marked");
  card = marked = null;
  for (const mark of canvas.querySelectorAll(".graph-now")) mark.setAttribute("visibility", "hidden");
}

function openCard({ row, x, y, mark }, lines, open = false) {
  closeCard();
  marked = mark;
  marked?.classList.add("graph-marked");
  card = make("div", { class: "graph-card" },
    make("strong", {}, row.name), row.team && ` ${row.team}`,
    ...lines.map(([label, value]) => make("div", {}, make("b", {}, value), ` ${label}`)),
    open && make("div", { class: "graph-card-more" },
      hasPage(row.id) && make("a", { href: pageOf(row.id) }, `Open ${ONE} page`),
      make("button", { type: "button", onclick: () => pick(row.id) }, picks().some(({ id }) => id === row.id) ? "Stop pointing out" : "Point out")));
  if (open) card.dataset.open = true;
  placeCard(x, y);
}

function placeCard(x, y) {
  canvas.append(card);
  const [wide, high] = [card.offsetWidth, card.offsetHeight];
  card.style.left = `${Math.max(0, Math.min(x - wide / 2, canvas.clientWidth - wide))}px`;
  card.style.top = `${y - high - 24 > -40 ? y - high - 24 : y + 24}px`;
}

const pageOf = (id) => PAGE.replace(/0$/, id);
// Online, only this season's players and teams have a page.
const hasPage = (id) => ONLINE === undefined || tables.get(THIS_SEASON).rows.some((row) => row.id === id);

// A ranking: a bar for each, from zero, or from the average if the stat is never near zero.
let barsShown = BARS_AT_ONCE;

async function drawRanking() {
  const season = await table(chosen.season);
  const { stat } = chosen;
  const gap = missing([stat], season);
  if (gap) return gap;
  const { less_is_better: less, from_average: fromAverage, label } = STATS[stat];
  const better = less ? 1 : -1;
  const rows = rowsFor([stat], season).sort((a, b) => better * (a[stat] - b[stat]));
  rows.forEach((row, i) => { row.place = i && rows[i - 1][stat] === row[stat] ? rows[i - 1].place : i + 1; });
  if (chosen.order === "worst") rows.reverse();

  return {
    title: label,
    note: `${about(stat)}${less ? ", lowest is best" : ""}.${fromAverage ? " Bars start at the average." : ""}`,
    numbers: () => ({
      head: [...WHO, "Rank", label],
      rows: rows.map((row) => [...who(row), row.place, show(row[stat], stat)]),
    }),
    draw(ready) {
      if (ready) note.textContent = ready.note;
      if (!rows.length) return empty("Nobody fits these choices. Try a different \"Who\", position or team.");
      const middle = fromAverage ? average(rows.map((row) => row[stat])) : 0;
      const longest = Math.max(...rows.map((row) => Math.abs(row[stat] - middle))) || 1;
      const bothWays = fromAverage || rows.some((row) => row[stat] < 0);
      const colors = new Map(picks().map(({ id, place }) => [id, colorOf(place)]));
      const first = rows.slice(0, barsShown);
      const bars = [...first, ...rows.slice(barsShown).filter((row) => colors.has(row.id))].map((row) => {
        const length = (bothWays && less ? -1 : 1) * (row[stat] - middle) / longest;
        const color = colors.get(row.id);
        return make(hasPage(row.id) ? "a" : "div", { class: `graph-bar${color ? " graph-bar-picked" : ""}`, href: hasPage(row.id) ? pageOf(row.id) : undefined },
          make("span", { class: "graph-bar-place" }, String(row.place)),
          make("span", { class: `graph-bar-picture graph-bar-${kind}` }, ...picture(row.id)),
          make("span", { class: "graph-bar-name" }, row.name, " ", make("small", {}, row.team)),
          make("span", { class: `graph-bar-track${bothWays ? " graph-bar-both" : ""}` },
            make("span", { class: length < 0 ? "graph-bar-behind" : "graph-bar-ahead", style: `width: ${(Math.abs(length) * (bothWays ? 50 : 100)).toFixed(2)}%${color ? `; background: ${color}` : ""}` })),
          make("span", { class: "graph-bar-value" }, show(row[stat], stat)));
      });
      canvas.replaceChildren(make("div", { class: "graph-bars" }, ...bars));
      if (rows.length > barsShown) {
        canvas.append(make("button", { type: "button", class: "graph-button", onclick: () => { barsShown += BARS_AT_ONCE; draw(); } }, `Show ${Math.min(BARS_AT_ONCE, rows.length - barsShown)} more`));
      }
    },
  };
}

// Over time: a line for everyone who is picked, over this season's games, all seasons, or their career from the start.
async function drawTime() {
  const { stat, span } = chosen;
  const file = historyFile(stat, span);
  const label = STATS[stat].label;
  if (!file) {
    return { title: label, draw: () => empty(`There is no history of "${label}" ${span === "games" ? "for each game" : "for each season"}. Pick another stat, or another "When".`) };
  }
  const [past, now] = await Promise.all([load(file), table(THIS_SEASON)]);
  for (const [id, name] of Object.entries(past.names ?? {})) if (!names.has(id)) names.set(id, name);
  const chosenOnes = picks();
  const suggested = !chosen.picks;
  const wanted = suggested ? best(stat, now, MOST_PICKS).map((id, place) => ({ id, place })) : chosenOnes;
  const lineOf = span === "games" ? (id) => gamesLine(past, id) : (id) => seasonsLine(past, now, id, stat, span);
  const whole = wanted.map(({ id, place }) => ({ id, name: names.get(id) ?? "?", color: colorOf(place), points: lineOf(id) }));
  const lines = whole.map((line) => ({ ...line, points: cut(line.points, span) }));
  const shown = lines.filter((line) => line.points.length);
  const without = lines.filter((line) => !line.points.length).map((line) => line.name);
  // For teams, everyone else goes behind them in grey, to compare with.
  const others = kind === "teams"
    ? now.rows.filter((row) => !wanted.some(({ id }) => id === row.id)).map((row) => ({ points: cut(lineOf(row.id), span) })) : [];
  showPicked(wanted);

  const firstYear = Math.min(...Object.values(past.rows).map((values) => values[0]));
  const beforeThat = shown.filter((line) => past.rows[line.id]?.[0] === firstYear).map((line) => line.name);
  return {
    title: `${label} over time`,
    note: [
      suggested && `Showing the top ${shown.length} this season. Remove any with ✕, or search above to follow someone else.`,
      shown.some((line) => line.points.length >= TREND_FROM) && "Dotted lines are the trend.",
      steadiness(shown),
      span !== "games" && kind === "players" && `Goes back to ${seasonName(firstYear)}.`,
      span === "career" && beforeThat.length && `${beforeThat.join(" and ")} may have played before that, so may start too late here.`,
      without.length && `No numbers here for ${without.join(" and ")}.`,
    ].filter(Boolean).join(" "),
    numbers: shown.length && (() => {
      const moments = [...new Set(shown.flatMap((line) => line.points.map((point) => point.x)))].sort((a, b) => b - a);
      return {
        head: [span === "games" ? "Date" : "Season", ...shown.map((line) => line.name)],
        rows: moments.map((x) => [timeName(x, span), ...shown.map((line) => show(line.points.find((point) => point.x === x)?.y, stat))]),
      };
    }),
    draw() {
      showRange(whole, span);
      if (shown.length) drawLines(shown, others, stat, span);
      else if (chosen.picks === NOBODY) nobodyPicked("follow");
      else empty(chosen.from || chosen.to ? "No numbers for these picks in that time. Try another \"From\" or \"To\"." : "No games to show yet for these picks.");
    },
  };
}

// "From" and "To" cut the time off at a month of this season, such as 202611, at a season, or at a year of a career.
const partOf = (x, span) => (span === "games" ? new Date(x).getUTCFullYear() * 100 + new Date(x).getUTCMonth() + 1 : x);
const partName = (part, span) => (span === "games" ? new Date(Date.UTC(Math.floor(part / 100), part % 100 - 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }) : timeName(part, span));
const isIn = (part) => part >= (Number(chosen.from) || -Infinity) && part <= (Number(chosen.to) || Infinity);
const cut = (points, span) => points.filter((point) => isIn(partOf(point.x, span)));

function showRange(lines, span) {
  const parts = [...new Set([...lines.flatMap((line) => line.points.map((point) => partOf(point.x, span))), Number(chosen.from), Number(chosen.to)])]
    .filter(Boolean).sort((a, b) => a - b);
  for (const [select, whole, fits] of [[form.from, "Start", (part) => part <= (Number(chosen.to) || Infinity)], [form.to, "End", (part) => part >= Number(chosen.from)]]) {
    select.replaceChildren(new Option(whole, ""), ...parts.filter(fits).map((part) => new Option(partName(part, span), part)));
    select.value = chosen[select.name];
  }
}

// A line's points: {x: day, y: value, about: what to say about it}. Each is an average over the last games, in which
// an accuracy counts by its tries.
function gamesLine({ teams, games, rows, weighted }, id) {
  const values = rows[id] ?? [];
  const width = weighted ? 3 : 2;
  const played = [];
  for (let i = 0; i < values.length; i += width) {
    const [day, home, away, homeScore, awayScore] = games[values[i] >> 1];
    const visiting = values[i] % 2;
    const [ours, theirs] = visiting ? [awayScore, homeScore] : [homeScore, awayScore];
    played.push({
      x: Date.parse(day), value: values[i + 1], weight: weighted ? values[i + 2] : 1,
      about: `${visiting ? "at" : "vs."} ${teamName(teams[visiting ? home : away])}, ${ours > theirs ? "won" : "lost"} ${ours}-${theirs}`,
    });
  }
  const over = chosen.smooth === "season" ? Infinity : Number(chosen.smooth);
  return played.map((game, i) => {
    const last = played.slice(Math.max(0, i + 1 - over), i + 1);
    const weights = last.reduce((sum, { weight }) => sum + weight, 0);
    return { x: game.x, y: last.reduce((sum, { value, weight }) => sum + value * weight, 0) / weights, about: game.about };
  }).filter((point, i) => Number.isFinite(point.y) && (over === Infinity || i + 1 >= over));  // Too few games before that.
}

function seasonsLine({ rows }, now, id, stat, span) {
  const values = [...(rows[id] ?? [])];
  const latest = now.rows.find((row) => row.id === id)?.[stat];
  if (latest !== null && latest !== undefined) values.push(Number(THIS_SEASON.slice(0, 4)), latest);
  const points = [];
  for (let i = 0; i < values.length; i += 2) {
    points.push({ x: span === "career" ? i / 2 + 1 : values[i], y: values[i + 1], about: seasonName(values[i]) });
  }
  return points;
}

const dayName = (x) => new Date(x).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const timeName = (x, span) => (span === "games" ? dayName(x) : span === "career" ? `Season ${x}` : seasonName(x));

function drawLines(lines, others, stat, span) {
  const { width, height } = svgSize();
  const phone = width < 600;
  const area = { left: 46, right: width - (phone ? 14 : 130), top: 24, bottom: height - 30 };
  const every = [...lines, ...others].flatMap((line) => line.points);
  const up = axis(every.map((point) => point.y), stat, area.bottom - area.top);
  const moments = every.map((point) => point.x);
  let [first, last] = [Math.min(...moments), Math.max(...moments)];
  if (first === last) [first, last] = [first - (span === "games" ? DAY : 1), last + (span === "games" ? DAY : 1)];
  const placeX = (x) => area.left + (x - first) / (last - first) * (area.right - area.left);
  const placeY = (y) => area.bottom - (y - up.least) / (up.most - up.least) * (area.bottom - area.top);
  const svg = make("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${about(stat)} over time` });

  for (const tick of up.ticks) {
    svg.append(make("line", { class: "graph-grid", x1: area.left, x2: area.right, y1: placeY(tick), y2: placeY(tick) }),
      make("text", { class: "graph-tick", x: area.left - 7, y: placeY(tick) + 4, "text-anchor": "end" }, up.text(tick)));
  }
  const most = Math.floor((area.right - area.left) / 85);
  const unit = span === "games" ? DAY : 1;
  const step = unit * Math.max(1, ...[1, 2, 5, 7, 10, 14, 20, 28, 56].filter((size, i, sizes) => (last - first) / unit / size > most || (last - first) / unit / (sizes[i - 1] ?? 0) > most));
  for (let x = first; x <= last; x += step) {
    svg.append(make("text", { class: "graph-tick", x: placeX(x), y: area.bottom + 20, "text-anchor": placeX(x) > width - 35 ? "end" : "middle" }, timeName(x, span)));
  }
  svg.append(make("text", { class: "graph-axis", x: 0, y: 12 }, `↑ ${axisName(stat, phone)}`));
  if (STATS[stat].signed && up.least < 0) svg.append(make("line", { class: "graph-average", x1: area.left, x2: area.right, y1: placeY(0), y2: placeY(0) }));

  // A season missed leaves a gap.
  const path = (points) => points.map((point, i) =>
    `${i && (span !== "seasons" || point.x - points[i - 1].x === 1) ? "L" : "M"}${placeX(point.x).toFixed(1)} ${placeY(point.y).toFixed(1)}`).join("");
  for (const line of others) svg.append(make("path", { class: "graph-line graph-line-other", d: path(line.points) }));
  for (const line of lines) {
    svg.append(...trendLine(line.points.map((point) => ({ x: placeX(point.x), y: placeY(point.y) })), area, line.color));
    svg.append(make("path", { class: "graph-line", d: path(line.points), style: `stroke: ${line.color}` }));
    const alone = line.points.filter((point, i) => span === "seasons" && line.points[i - 1]?.x !== point.x - 1 && line.points[i + 1]?.x !== point.x + 1);
    for (const point of [...alone, line.points.at(-1)]) svg.append(make("circle", { class: "graph-end", cx: placeX(point.x), cy: placeY(point.y), r: 4.5, style: `fill: ${line.color}` }));
  }
  // Names at the ends of the lines, where they don't run into each other. The names above the graph have the colors too.
  if (!phone) {
    const ends = lines.map((line) => ({ name: shortName(line), x: placeX(line.points.at(-1).x), y: placeY(line.points.at(-1).y) }));
    if (ends.every((end) => ends.every((other) => other === end || Math.abs(other.y - end.y) > 15 || Math.abs(other.x - end.x) > 130))) {
      for (const end of ends) svg.append(make("text", { class: "graph-name", x: end.x + 9, y: end.y + 4 }, end.name));
    }
  }

  // Pointing anywhere shows what everyone was at then.
  const guide = make("line", { class: "graph-guide graph-now", y1: area.top, y2: area.bottom, visibility: "hidden" });
  const dots = lines.map((line) => make("circle", { class: "graph-end graph-now", r: 5.5, style: `fill: ${line.color}`, visibility: "hidden" }));
  svg.append(guide, ...dots);
  const moments2 = [...new Set(lines.flatMap((line) => line.points.map((point) => point.x)))].sort((a, b) => a - b);
  const point = (event) => {
    const x = event.clientX - svg.getBoundingClientRect().left;
    const at = moments2.reduce((a, b) => (Math.abs(placeX(a) - x) <= Math.abs(placeX(b) - x) ? a : b));
    closeCard();
    guide.setAttribute("x1", placeX(at));
    guide.setAttribute("x2", placeX(at));
    guide.setAttribute("visibility", "visible");
    card = make("div", { class: "graph-card" }, make("strong", {}, timeName(at, span)));
    lines.forEach((line, i) => {
      // In between two of a team's games, its last one counts.
      const now = span === "games" ? line.points.findLast((point) => point.x <= at) : line.points.find((point) => point.x === at);
      dots[i].setAttribute("visibility", now ? "visible" : "hidden");
      if (!now) return;
      dots[i].setAttribute("cx", placeX(now.x));
      dots[i].setAttribute("cy", placeY(now.y));
      const more = span === "career" ? now.about : span === "games" && now.x === at ? now.about : "";
      card.append(make("div", {}, make("i", { style: `background: ${line.color}` }), make("b", {}, show(now.y, stat)), ` ${shortName(line)}`, more && make("small", {}, more)));
    });
    placeCard(placeX(at), area.top + 60);
    card.style.left = `${placeX(at) + 14 + card.offsetWidth > width ? placeX(at) - 14 - card.offsetWidth : placeX(at) + 14}px`;
  };
  svg.addEventListener("pointermove", point);
  svg.addEventListener("pointerdown", point);
  svg.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && closeCard());
  canvas.replaceChildren(svg);
}

// Side by side: how each compares with everyone else in every main stat.
async function drawDuel() {
  const season = await table(chosen.season);
  const chosenOnes = picks();
  const lead = kind === "players" ? "game_score" : "net";
  const suggested = !chosen.picks;
  const leader = season.stats.includes(lead) ? lead : "points";
  const wanted = suggested ? best(leader, season, 2).map((id, place) => ({ id, place })) : chosenOnes;
  showPicked(wanted);
  const sides = wanted.map((pick) => ({ ...pick, row: season.rows.find((row) => row.id === pick.id) })).filter(({ row }) => row);
  const without = wanted.filter(({ id }) => !sides.some((side) => side.id === id)).map(({ id }) => names.get(id) ?? "?");
  const stats = DUEL_STATS.filter((stat) => season.stats.includes(stat));
  // How many of the others are worse, out of 100.
  const share = (row, stat) => {
    const others = season.rows.filter((other) => other !== row && (kind === "teams" || qualifies(other, stat, season)));
    const better = STATS[stat].less_is_better ? -1 : 1;
    return 100 * others.filter((other) => better * (row[stat] - other[stat]) > 0).length / (others.length || 1);
  };
  return {
    title: sides.map(({ row }) => row.name).join(" vs. ") || "Side by side",
    note: [
      sides.length && `The further right a dot is, the more ${kind} it beats in ${season.season}.`,
      suggested && `These are the best two by ${STATS[leader].label}. Remove any with ✕, or search above for someone else.`,
      without.length && `${without.join(" and ")} didn't play in ${season.season}.`,
    ].filter(Boolean).join(" "),
    numbers: sides.length && (() => ({
      head: ["Stat", ...sides.map(({ row }) => row.name)],
      rows: stats.map((stat) => [STATS[stat].label, ...sides.map(({ row }) => show(row[stat], stat))]),
    })),
    draw() {
      if (chosen.picks === NOBODY) return nobodyPicked("compare");
      if (!sides.length) return empty(season.rows.length ? `Nobody you picked played in ${season.season}.` : "The graphs appear once the season's first games have been played.");
      canvas.replaceChildren(make("div", { class: "graph-duel" }, ...stats.map((stat) => {
        const known = sides.filter(({ row }) => row[stat] !== null);
        const values = known.map(({ row }) => row[stat]);
        const top = values.length > 1 && new Set(values).size > 1 ? (STATS[stat].less_is_better ? Math.min : Math.max)(...values) : null;
        return make("div", { class: "graph-duel-row" },
          make("span", { class: "graph-duel-label" }, STATS[stat].label),
          make("span", { class: "graph-duel-track" }, ...known.map(({ row, place }) =>
            make("i", { style: `left: ${share(row, stat).toFixed(1)}%; background: ${colorOf(place)}`, title: `${row.name}: better than ${Math.round(share(row, stat))}%` }))),
          make("span", { class: "graph-duel-values" }, ...sides.map(({ row, place }) =>
            make(row[stat] !== null && row[stat] === top ? "b" : "span", {}, make("i", { style: `background: ${colorOf(place)}` }), show(row[stat], stat)))));
      })));
    },
  };
}

// --- The numbers as a table, which tables.js can sort

let showNumbers;

function fillNumbers() {
  numbers.hidden = !showNumbers;
  if (!showNumbers || !numbers.open) return;
  const { head, rows } = showNumbers();
  numbers.lastElementChild.replaceChildren(make("table", {},
    make("thead", {}, make("tr", {}, ...head.map((label) => make("th", {}, label)))),
    make("tbody", {}, ...rows.map((cells) => make("tr", {}, ...cells.map((cell, i) => make(i ? "td" : "th", {}, String(cell))))))));
}
numbers.addEventListener("toggle", fillNumbers);

// --- Which stats to put against the one that goes up, for whoever wants to explore

let findMatches;

function fillMatches() {
  explore.hidden = !findMatches;
  if (!findMatches) return;
  explore.firstElementChild.textContent = `What goes with "${STATS[chosen.y].label}"?`;
  if (!explore.open) return;
  const { highest, lowest } = findMatches();
  const list = (heading, found) => make("div", {}, make("h3", {}, heading), ...found.map(({ x, link }) =>
    make("a", { href: addressWith({ x }), "aria-current": x === chosen.x && "true" }, STATS[x].label, make("b", {}, link.toFixed(2)))));
  explore.lastElementChild.replaceChildren(...(highest.length
    ? [list("Highest correlation", highest), lowest.length && list("Lowest correlation", lowest)].filter(Boolean)
    : [make("p", {}, `Too few ${kind} fit these choices to compare.`)]));
}
explore.addEventListener("toggle", fillMatches);

// --- The choices above the graph

function showChoices() {
  for (const link of views.children) {
    if (new URLSearchParams(link.search).get("view") === chosen.view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const label of form.children) {
    label.hidden = !label.dataset.views.split(" ").some((view) => view === chosen.view || view === `${chosen.view}-${chosen.span}`);
  }
  for (const name of ["x", "y", "stat", "span", "smooth", "order", "position"]) if (form[name]) form[name].value = chosen[name];
  if (form.who) form.who.value = chosen.who || (chosen.view === "map" ? "20" : "0");
  for (const option of form.season.options) {
    option.hidden = option.disabled = !option.getAttribute("value");  // Not in the online copy.
    option.selected = option.dataset.season === chosen.season;
  }
  showPicked(picks());
  if (picks().some(({ id }) => !names.has(id))) learnNames();

  // Early seasons don't have every stat, and only some have a history.
  table(chosen.season).then((season) => {
    for (const select of [form.x, form.y, form.stat]) {
      for (const option of select.options) {
        option.disabled = chosen.view === "time" ? !historyFile(option.value, chosen.span) : !season.stats.includes(option.value);
      }
    }
    if (kind === "teams") return;
    const teams = [...new Set(season.rows.map((row) => row.team))].sort();
    form.team.replaceChildren(new Option("All", ""), ...teams.map((team) => new Option(team)));
    form.team.value = teams.includes(chosen.team) ? chosen.team : "";
    form.position.disabled = chosen.season !== THIS_SEASON;
  }).catch(() => {});  // The graph itself says so.
}

// Who was picked before this page was opened may not play in the season it shows, or not play anymore.
async function learnNames() {
  await Promise.all([table(chosen.season), table(THIS_SEASON)]).catch(() => {});
  if (picks().some(({ id }) => !names.has(id))) {
    const everyone = await load(historyFile("points", "seasons")).catch(() => ({ names: {} }));
    for (const [id, name] of Object.entries(everyone.names)) if (!names.has(id)) names.set(id, name);
  }
  if (chosen.picks) showPicked(picks());
}

function showPicked(wanted) {
  const button = (text, onclick, ...before) => make("button", { type: "button", class: "graph-pick", onclick }, ...before, text);
  picked.replaceChildren(...wanted.map(({ id, place }) =>
    button(`${names.get(id) ?? "…"} ✕`, () => pick(id, wanted), make("i", { style: `background: ${colorOf(place)}` }))),
    ...(wanted.length > 1 ? [button("Remove all", () => choose({ picks: NOBODY }, { replace: true }))] : []));
}

form.addEventListener("change", (event) => {
  const { name, value, selectedOptions } = event.target;
  barsShown = BARS_AT_ONCE;
  const changes = { [name]: name === "season" ? selectedOptions[0].dataset.season : value };
  if (name === "season") Object.assign(changes, { position: "", team: "" });  // Those can differ by season.
  if (name === "span") Object.assign(changes, { from: "", to: "" });  // Those are months, seasons or years of a career.
  // The same stat both ways says nothing, so they change places.
  if (name === "x" && value === chosen.y) changes.y = chosen.x;
  if (name === "y" && value === chosen.x) changes.x = chosen.y;
  choose(changes);
});
form.addEventListener("submit", (event) => event.preventDefault());

// Kinds of graph and ready-made graphs are links, so that they can be opened in a new tab too.
document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href^="?"]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  barsShown = BARS_AT_ONCE;
  const { view, graph, x } = Object.fromEntries(new URLSearchParams(link.search));
  if (chosen.picks === NOBODY) chosen.picks = "";  // Another graph can suggest some again.
  if (x) {
    choose({ x });
    section.scrollIntoView({ block: "start", behavior: "smooth" });
  } else if (view) {
    // Keeps the stat that was being looked at.
    const stat = chosen.view === "map" ? chosen.y : chosen.stat;
    choose({ view, stat: view === "time" && !historyFile(stat, chosen.span) ? "points" : stat, ...(chosen.x && chosen.y ? {} : { x: FIRST.x, y: FIRST.y }) });
  } else {
    const changes = Object.fromEntries(GRAPH_CHOICES.filter((name) => READY_MADE[graph][name]).map((name) => [name, READY_MADE[graph][name]]));
    choose({ ...changes, order: "best", from: "", to: "" });
    section.scrollIntoView({ block: "start", behavior: "smooth" });
  }
});
addEventListener("popstate", () => { readAddress(); draw(); });

// --- Searching

async function searchable() {
  const season = await table(chosen.view === "time" ? THIS_SEASON : chosen.season);
  const known = new Map(season.rows.map((row) => [row.id, row]));
  if (chosen.view === "time" && chosen.span !== "games") {
    const file = historyFile(chosen.stat, chosen.span);
    // Everyone who ever played, after those who play now.
    if (file) for (const [id, name] of Object.entries((await load(file)).names)) if (!known.has(id)) known.set(id, { id, name, team: "" });
  }
  return [...known.values()];
}

search.addEventListener("input", async () => {
  const wanted = plain(search.value.trim());
  const rows = wanted ? await searchable().catch(() => []) : [];
  if (plain(search.value.trim()) !== wanted) return;
  const matches = rows.filter((row) => plain(`${row.name} ${row.team}`).split(" ").some((word, i, words) => words.slice(i).join(" ").startsWith(wanted)))
    .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0)).slice(0, 8);
  found.hidden = !wanted;
  found.replaceChildren(...matches.map((row) => make("button", { type: "button", onclick: () => add(row) }, row.name, make("small", {}, ` ${row.team}`))),
    ...(matches.length ? [] : [make("p", {}, `Nobody found in ${chosen.view === "time" ? "these numbers" : chosen.season}`)]));
});

function add(row) {
  names.set(row.id, row.name);
  search.value = "";
  found.hidden = true;
  if (!picks().some(({ id }) => id === row.id)) pick(row.id);
}

search.addEventListener("keydown", (event) => {
  if (event.key === "Enter") found.querySelector("button")?.click();
  if (event.key === "Escape") { search.value = ""; found.hidden = true; }
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".graph-search")) found.hidden = true;
  if (!event.target.closest(".graph-canvas")) closeCard();
});

// Getting the latest stats reloads the page. Every choice is in the address, but don't do it under someone's hands.
for (const event of ["pointerdown", "keydown"]) document.addEventListener(event, () => clearTimeout(window.reloadTimer));

// --- Start

let lastWidth = canvas.clientWidth;
new ResizeObserver(() => {
  if (canvas.clientWidth === lastWidth) return;
  lastWidth = canvas.clientWidth;
  draw();
}).observe(canvas);

readAddress();
draw();
