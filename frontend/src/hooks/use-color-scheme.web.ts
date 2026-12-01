import { useEffect, useSyncExternalStore } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
const key = 'urbanpulse-theme';
const listeners = new Set<() => void>();

function preference(): ThemePreference {
  try {
    const saved = localStorage.getItem(key);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    media.removeEventListener('change', listener);
    window.removeEventListener('storage', listener);
  };
}

export function setThemePreference(value: ThemePreference) {
  try { localStorage.setItem(key, value); } catch { /* Storage can be unavailable. */ }
  for (const listener of listeners) listener();
}

export function useThemePreference() {
  return useSyncExternalStore(subscribe, preference, () => 'system' as ThemePreference);
}

export function useColorScheme() {
  const scheme = useSyncExternalStore(subscribe, () => {
    const selected = preference();
    return selected === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : selected;
  }, () => 'light' as const);
  useEffect(() => { document.documentElement.dataset.theme = scheme; }, [scheme]);
  return scheme;
}
