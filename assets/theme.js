(() => {
  const darkStartsAt = 18;
  const darkEndsAt = 6;
  const storageKey = 'elbellocubano-theme';
  const modes = ['auto', 'light', 'dark'];
  const root = document.documentElement;
  const browserColor = document.querySelector('meta[name="theme-color"]');
  let preference = 'auto';
  let timer;

  try {
    const saved = localStorage.getItem(storageKey);
    if (modes.includes(saved)) preference = saved;
  } catch {
    // The selector still works if storage is unavailable.
  }

  function applyTheme() {
    clearTimeout(timer);
    const now = new Date();
    const hour = now.getHours();
    const scheduledDark = hour >= darkStartsAt || hour < darkEndsAt;
    const dark = preference === 'dark' || (preference === 'auto' && scheduledDark);

    root.dataset.theme = dark ? 'dark' : 'light';
    browserColor.content = dark ? '#141716' : '#fbf5e9';

    if (preference !== 'auto') return;
    const next = new Date(now);
    if (hour >= darkStartsAt) next.setDate(now.getDate() + 1);
    next.setHours(scheduledDark ? darkEndsAt : darkStartsAt, 0, 0, 0);
    timer = setTimeout(applyTheme, next - now);
  }

  applyTheme();
  window.addEventListener('pageshow', applyTheme);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) applyTheme();
  });

  document.addEventListener('DOMContentLoaded', () => {
    const selector = document.querySelector('#theme-preference');
    if (!selector) return;
    selector.value = preference;
    selector.addEventListener('change', () => {
      preference = selector.value;
      try {
        localStorage.setItem(storageKey, preference);
      } catch {
        // The new preference applies to this visit.
      }
      applyTheme();
    });
  });
})();
