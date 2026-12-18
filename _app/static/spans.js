// Shows the season, its playoffs, or the last games, that was chosen above a player's or team's averages. All of them are in the
// table on the same page. The choice is in the address, after the #, so that "back" and shared links work.

const picker = document.getElementById("span");
const tiles = document.getElementById("averages");
const table = document.getElementById("seasons");
const names = [...table.tHead.rows[0].cells].map((cell) => cell.textContent);
const spanOf = (option) => option.value.split("#")[1];
const latest = [...picker.options].find((option) => option.defaultSelected);

function showSpan() {
  // An address can be old or mistyped.
  const chosen = [...picker.options].find((option) => spanOf(option) === location.hash.slice(1)) ?? latest;
  chosen.selected = true;
  const row = table.querySelector(`tr[data-span="${spanOf(chosen)}"]`);
  for (const tile of tiles.children) {
    const link = tile.querySelector("a");
    const [value, rank] = tile.querySelectorAll("dd");
    const cell = row.cells[names.indexOf(link.textContent)];
    const { rankings, rank: place } = cell.dataset;
    value.textContent = cell.textContent;
    if (rankings) link.href = rankings;
    else link.removeAttribute("href");
    rank.hidden = place === undefined;
    rank.textContent = place ? `#${place}` : "Unranked";
    rank.classList.toggle("stat-unranked", !place);
  }
}

addEventListener("hashchange", showSpan);
showSpan();
