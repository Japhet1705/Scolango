export type Theme = 'light' | 'dark';

const CLE = 'scolango_theme';

export function themeInitial(): Theme {
  try {
    const stocke = localStorage.getItem(CLE);
    if (stocke === 'dark' || stocke === 'light') return stocke;
  } catch {
    // localStorage indisponible
  }
  return 'light';
}

export function appliquerTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(CLE, theme);
  } catch {
    // ignore
  }
}
