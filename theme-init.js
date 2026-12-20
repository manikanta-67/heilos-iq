(() => {
  const root = document.documentElement;
  const key = 'heilos-iq-theme-v1';
  try {
    const saved = window.localStorage.getItem(key);
    const mode = saved === 'dark' || saved === 'system' || saved === 'light' ? saved : 'light';
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
  } catch {
    root.dataset.theme = 'light';
    root.style.colorScheme = 'light';
  }
})();
