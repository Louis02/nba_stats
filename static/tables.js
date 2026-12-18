// What clicking does in every stats table.
// A column header sorts by it: biggest first, then smallest first, then the original order.
// Only the table's body is sorted, so totals in its footer stay at the bottom.
// A row is highlighted until it, or another row in the table, is clicked.
// Double-clicking (or double-tapping) a stat in a table of seasons opens the rankings for it.

const NEXT_ORDER = { none: "descending", descending: "ascending", ascending: "none" };
const NO_RECORD = "–";

const DOUBLE_CLICK_MS = 500;

const originalRows = new WeakMap();

function compare(a, b) {
  // Shots like "9.8-19.3" count by the first number, the shots made.
  return parseFloat(a) - parseFloat(b) || a.localeCompare(b);
}

function sortTable(header) {
  const table = header.closest("table");
  const body = table.tBodies[0];
  if (!originalRows.has(table)) originalRows.set(table, [...body.rows]);

  const order = NEXT_ORDER[header.ariaSort ?? "none"];
  for (const other of header.parentElement.cells) other.ariaSort = "none";
  header.ariaSort = order;

  const rows = [...originalRows.get(table)];
  if (order !== "none") {
    const value = (row) => row.cells[header.cellIndex].textContent.trim().replace("$", "");
    const direction = order === "descending" ? -1 : 1;
    rows.sort((a, b) =>
      (value(a) === NO_RECORD) - (value(b) === NO_RECORD) || direction * compare(value(a), value(b)));
  }
  body.append(...rows);
}

function highlightRow(row) {
  const highlighted = row.closest("table").querySelector(".row-highlight");
  highlighted?.classList.remove("row-highlight");
  if (row !== highlighted) row.classList.add("row-highlight");
}

// iPhones don't report double-clicks, so this recognizes them from two clicks on the same stat.
let lastClick = {};

document.addEventListener("click", (event) => {
  const stat = event.target.closest("[data-rankings]");
  if (stat && stat === lastClick.stat && event.timeStamp - lastClick.time < DOUBLE_CLICK_MS) {
    location.href = stat.dataset.rankings;
    return;
  }
  lastClick = { stat, time: event.timeStamp };

  const header = event.target.closest("thead th");
  const row = event.target.closest("tbody tr, tfoot tr");
  // Getting the latest stats reloads the page, which would undo the click.
  if (header || row) clearTimeout(window.reloadTimer);
  if (header) sortTable(header);
  // The second click of a double-click would take the highlight off again.
  else if (row && event.detail < 2 && !event.target.closest("a")) highlightRow(row);
});
