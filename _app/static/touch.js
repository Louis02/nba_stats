// What a touch screen needs, because it can't point at things and shows less at once.

// The choices scroll sideways on a phone, so bring the current one into view.
const picker = document.querySelector(".picker");
const chosen = picker?.querySelector("[aria-current]");
if (chosen) picker.scrollLeft = chosen.offsetLeft - (picker.clientWidth - chosen.offsetWidth) / 2;

// A phone keeps pages for a while, and a Home Screen app has no reload button and reopens where it was left. So look
// for a newer page whenever it is opened. Online, a page says when it was made. The Mac makes it on the spot, so
// there it is only old after being away for a while. If neither can be reached, the page stays as it was.
let leftAt = Infinity;
async function getLatest() {
  const latest = await fetch(location.href, { cache: "no-cache" }).catch(() => null);
  if (!latest?.ok) return;
  const madeAt = latest.headers.get("last-modified");
  if (!madeAt) {
    if (Date.now() - leftAt > 5 * 60 * 1000) location.reload();
  } else if (new Date(madeAt) > new Date(document.lastModified) && sessionStorage.reloadedFor !== madeAt) {
    sessionStorage.reloadedFor = madeAt;  // Only once, in case it still gets the old one.
    location.reload();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) leftAt = Date.now();
  else getLatest();
});
if (document.getElementById("updated")) getLatest();  // Only online pages have it.
