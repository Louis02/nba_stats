// The Search tab. All names come in one file (search_names in nba_data.py), best known first, so it finds them
// while someone types, without asking for anything. What is typed is in the address, so that "back" returns to it.

const page = document.getElementById("search");
const [input, results] = page.children;

const GROUPS = { playing: "Players", teams: "Teams", past: "Past players" };
const SHOWN = { playing: 6, teams: 3, past: 6 };  // Until "Show all" is clicked.
const SUGGESTED = 8;
const REMEMBERED = 6;
const MOST_INITIALS = 3;

// "Dončić" is found with "doncic", "D'Angelo" with "dangelo" and "Gilgeous-Alexander" with "alexander".
const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f.'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const everyone = await fetch(page.dataset.names).then((file) => file.json()).then((names) =>
  Object.keys(GROUPS).flatMap((group) => names[group].map(([id, name, detail, extra]) => {
    const words = plain(name).split(" ");
    return {
      group, id, name, detail,
      words: group === "teams" ? [...words, plain(extra)] : words,
      initials: words.map((word) => word[0]).join(""),
      opens: group !== "past" || extra,
    };
  }))).catch(() => null);

const showAll = new Set();  // The groups that are shown in full.

// --- Finding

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

/** Who fits what was typed. Only when that is nobody, who nearly does. */
function find(typed) {
  const every = (fits) => everyone.filter(({ words }) => typed.split(" ").every((part) => words.some((word) => fits(part, word))));
  const exact = every((part, word) => word.startsWith(part));
  const byInitials = typed.length > 1 && typed.length <= MOST_INITIALS
    ? everyone.filter((one) => one.initials === typed && !exact.includes(one)) : [];
  const matches = [...exact, ...byInitials];
  return matches.length ? { matches } : { matches: every((part, word) => mistakes(part, word) <= allowedMistakes(part)), close: true };
}

// --- What was opened last, on this device

function remembered() {
  const opened = JSON.parse(localStorage.searchOpened ?? "[]");
  return opened.map((id) => everyone.find((one) => one.id === id)).filter((one) => one?.opens);
}

function remember({ id }) {
  localStorage.searchOpened = JSON.stringify([id, ...remembered().map((one) => one.id).filter((other) => other !== id)].slice(0, REMEMBERED));
}

// --- Showing

function make(tag, attributes, ...children) {
  const element = Object.assign(document.createElement(tag), attributes);
  element.append(...children);
  return element;
}

function pictures({ group, id }) {
  const picture = (src, className) => make("img", { loading: "lazy", alt: "", className, src });
  if (group !== "teams") return [picture(`https://cdn.nba.com/headshots/nba/latest/260x190/${id}.png`, "")];
  return [["D", "dark"], ["L", "light"]].map(([version, background]) =>
    picture(`https://cdn.nba.com/logos/nba/${id}/primary/${version}/logo.svg`, `team-picture logo-on-${background}`));
}

function card(one) {
  const { group, id, name, detail, opens } = one;
  const link = opens && { href: page.dataset[group === "teams" ? "team" : "player"].replace("/0", `/${id}`), onclick: () => remember(one) };
  return make("li", {}, make(opens ? "a" : "div", { className: "player", ...link }, ...pictures(one),
    make("span", { className: "player-name" }, name,
      make("span", { className: "search-detail" }, detail),
      ...(opens ? [] : [make("span", { className: "search-detail" }, "Only on your Mac for now")]))));
}

const button = (text, onclick) => make("button", { type: "button", onclick }, text);
const list = (title, found, ...more) => [make("h2", {}, title, ...more), make("ul", { className: "players" }, ...found.map(card))];
const message = (text) => make("p", { className: "search-none" }, text);

function show() {
  const typed = plain(input.value);
  if (!everyone) {
    results.replaceChildren(message("Can't get the names right now. Check your internet connection, then open this page again."));
  } else if (!typed) {
    const opened = remembered();
    const forget = button("Clear", () => { localStorage.removeItem("searchOpened"); show(); });
    results.replaceChildren(
      ...(opened.length ? list("Opened last", opened, forget) : []),
      ...list("Top scorers lately", everyone.filter(({ group }) => group === "playing").slice(0, SUGGESTED)));
  } else {
    const { matches, close } = find(typed);
    results.replaceChildren(
      ...(close ? [message(matches.length ? `Nobody is called “${input.value.trim()}”. Did you mean:` : `Nobody found for “${input.value.trim()}”. Try only a first or last name.`)] : []),
      ...Object.entries(GROUPS).flatMap(([group, title]) => {
        const found = matches.filter((one) => one.group === group);
        if (!found.length) return [];
        const shown = showAll.has(group) ? found : found.slice(0, SHOWN[group]);
        const rest = button(`Show all ${found.length}`, () => { showAll.add(group); show(); });
        return [...list(title, shown), ...(shown.length < found.length ? [rest] : [])];
      }));
  }
}

input.addEventListener("input", () => {
  clearTimeout(window.reloadTimer);  // Getting the latest stats reloads the page. Don't do it while someone types.
  showAll.clear();
  history.replaceState(null, "", input.value.trim() ? `?${new URLSearchParams({ q: input.value.trim() })}` : location.pathname);
  show();
});

// Enter opens the first one. The arrows go through the list, and Escape starts over.
page.addEventListener("keydown", (event) => {
  const links = [input, ...results.querySelectorAll("a")];
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step) {
    event.preventDefault();
    links[(links.indexOf(document.activeElement) + step + links.length) % links.length].focus();
  } else if (event.key === "Enter" && event.target === input && plain(input.value)) {
    links[1]?.click();
  } else if (event.key === "Escape") {
    input.value = "";
    input.dispatchEvent(new Event("input"));
    input.focus();
  }
});

// Coming back to a page the browser kept: what was opened just now is in the list too.
addEventListener("pageshow", (event) => { if (event.persisted) show(); });

input.value ||= new URLSearchParams(location.search).get("q") ?? "";
show();
