(() => {
  const key = 'habit-tracker.theme.v1';
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const pageColors = { light: '#f6f5ef', dark: '#101914' };
  let select;

  function readPreference() {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch {
      return 'system';
    }
  }

  let preference = readPreference();

  function applyTheme() {
    const theme = preference === 'system' ? (systemTheme.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = theme;
    themeColor.content = pageColors[theme];
    if (select) select.value = preference;
  }

  // Resolve the theme before the stylesheet and page content are parsed.
  applyTheme();
  systemTheme.addEventListener('change', () => {
    if (preference === 'system') applyTheme();
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    preference = readPreference();
    applyTheme();
  });

  document.addEventListener('DOMContentLoaded', () => {
    select = document.getElementById('theme-select');
    select.value = preference;
    select.addEventListener('change', () => {
      preference = select.value;
      applyTheme();
      try {
        localStorage.setItem(key, preference);
      } catch {
        // The selection still works for this page when storage is unavailable.
      }
    });
  });
})();
