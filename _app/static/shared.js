// What both the Graphs and the Search tab use. Pages name this file in their import map (see choices.html).

export function make(tag, attributes = {}, ...children) {
  const svg = ["svg", "g", "line", "path", "circle", "text", "image", "rect", "clipPath", "defs"].includes(tag);
  const element = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (value !== undefined && value !== false) element.setAttribute(name, value);
  }
  element.append(...children.filter((child) => child !== undefined && child !== null && child !== false));
  return element;
}

/** A number as text, by how graphs.py says to show its stat. */
export function showNumber(value, { unit, decimals = 1, signed }) {
  if (value === undefined || value === null) return "–";
  if (unit === "height") return `${Math.floor(Math.round(value) / 12)}′${Math.round(value) % 12}″`;
  const number = Math.abs(value).toFixed(decimals);
  const sign = value < 0 && Number(number) ? "-" : signed && Number(number) ? "+" : "";
  return `${sign}${unit === "$" ? "$" : ""}${number}${unit === "$" ? "M" : unit ?? ""}`;
}

/** Such as "2015-16", from the year it began. */
export const seasonName = (year) => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;

/** For comparing names: "Dončić" is found with "doncic", "D'Angelo" with "dangelo". */
export const plain = (text) =>
  text.normalize("NFD").replace(/[\u0300-\u036f.'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const photo = (id) => `https://cdn.nba.com/headshots/nba/latest/260x190/${id}.png`;
export const logo = (id, shade) => `https://cdn.nba.com/logos/nba/${id}/primary/${shade === "dark" ? "D" : "L"}/logo.svg`;

/** A player's photo, or a team's logos, of which style.css shows the one that suits the background. */
export function pictures(kind, id) {
  if (kind === "players") return [make("img", { src: photo(id), alt: "", loading: "lazy" })];
  return ["dark", "light"].map((shade) => make("img", { class: `team-picture logo-on-${shade}`, src: logo(id, shade), alt: "", loading: "lazy" }));
}

const files = new Map();

/** What is in a JSON file. It is only fetched once. */
export function load(address) {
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
