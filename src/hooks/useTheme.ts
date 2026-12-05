import { useEffect } from 'react';
import type { ThemeMode } from '@/schemas/settings';

const mediaQuery = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

function apply(theme: ThemeMode): void {
  const root = document.documentElement;
  const prefersDark = mediaQuery()?.matches ?? true;
  const dark = theme === 'system' ? prefersDark : theme === 'dark';
  root.classList.toggle('theme-dark', dark);
  root.classList.toggle('theme-light', !dark);
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#080a0d' : '#f4f6f9';
}

/** Applies the theme to the document and follows the OS when the mode is `system`. */
export function useTheme(theme: ThemeMode): void {
  useEffect(() => {
    apply(theme);
    if (theme !== 'system') return;
    const query = mediaQuery();
    if (!query) return;
    const listener = (): void => apply('system');
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, [theme]);
}
