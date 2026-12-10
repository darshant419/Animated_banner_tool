import { useSyncExternalStore } from 'react';

/*
 * Light / dark mode. The choice is stored per browser and applied as
 * <html data-theme="light|dark">; the colours themselves are CSS variables in
 * src/index.css. index.html applies the stored theme before the app loads so
 * the page never flashes the wrong theme.
 */

export type Theme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'banner_tool_theme';

const listeners = new Set<() => void>();

const readStoredTheme = (): Theme => {
    try {
        return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
        return 'dark';
    }
};

let current: Theme = typeof document !== 'undefined'
    ? (document.documentElement.dataset.theme === 'light' ? 'light' : readStoredTheme())
    : 'dark';

const apply = (theme: Theme) => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = theme;
};

export const getTheme = (): Theme => current;

export const setTheme = (theme: Theme) => {
    current = theme;
    apply(theme);
    try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
        // Private mode / storage full: the theme still applies for this visit.
    }
    listeners.forEach((l) => l());
};

export const toggleTheme = () => setTheme(current === 'dark' ? 'light' : 'dark');

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** The current theme; re-renders when it changes. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, getTheme, () => 'dark');

// Keep other tabs in step.
if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
        if (e.key !== THEME_STORAGE_KEY) return;
        current = readStoredTheme();
        apply(current);
        listeners.forEach((l) => l());
    });
}
