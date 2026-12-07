export const themeKey = "dev-notes-theme";
export const themeQuery = "(prefers-color-scheme: dark)";

export const themeInit = `(() => {
  let mode = "system";
  try { mode = localStorage.getItem(${JSON.stringify(themeKey)}) || mode; } catch {}
  const dark = mode === "dark" || (mode !== "light" && matchMedia(${JSON.stringify(themeQuery)}).matches);
  document.documentElement.classList.toggle("dark", dark);
})();`;
