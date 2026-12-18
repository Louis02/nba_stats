// What a touch screen needs, because it can't point at things and shows less at once.

// The choices scroll sideways on a phone, so bring the current one into view.
const picker = document.querySelector(".picker");
const chosen = picker?.querySelector("[aria-current]");
if (chosen) picker.scrollLeft = chosen.offsetLeft - (picker.clientWidth - chosen.offsetWidth) / 2;

// On a graph, the first tap on a team shows its numbers and the second opens its page.
if (matchMedia("(hover: none)").matches) {
  document.addEventListener("click", (event) => {
    const team = event.target.closest(".graph-team");
    const open = document.querySelector(".graph-team-open");
    if (team && team !== open) {
      event.preventDefault();
      clearTimeout(window.reloadTimer);  // Reloading would close it again.
      team.classList.add("graph-team-open");
    }
    if (team !== open) open?.classList.remove("graph-team-open");
  });
}

// A Home Screen app has no reload button and reopens where it was left, so get the latest when it has been
// away for a while. If the Mac can't be reached, the page stays as it was.
let leftAt;
document.addEventListener("visibilitychange", async () => {
  if (document.hidden) leftAt = Date.now();
  else if (Date.now() - leftAt > 5 * 60 * 1000 && (await fetch(location.href).catch(() => null))?.ok) location.reload();
});
