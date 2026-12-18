// Dark unless light was chosen on this device. Runs before the page shows, so the colors never flash.

const root = document.documentElement;

function showTheme(theme) {
  root.dataset.theme = theme;
  // Safari on the iPhone colors its bars to match.
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(root).getPropertyValue("--page").trim();
}

showTheme(localStorage.getItem("theme") ?? "dark");

document.addEventListener("click", (event) => {
  if (!event.target.closest(".theme-toggle")) return;
  const theme = root.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("theme", theme);
  showTheme(theme);
});
