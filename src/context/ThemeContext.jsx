import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export const THEME_STORAGE_KEY = 'streetscorer-theme';
export const SUPPORTED_THEMES = ['light', 'dark'];

const LIGHT_THEME_COLOR = '#FFFFFF';
const DARK_THEME_COLOR = '#0B1220';

const normalizeTheme = (value) => (value === 'dark' ? 'dark' : 'light');

export const getInitialTheme = () => {
    try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === 'light' || saved === 'dark') {
            return saved;
        }
    } catch {
        // Ignore storage access errors in restricted environments
    }
    return 'light';
};

export const applyThemeToDocument = (theme) => {
    if (typeof document === 'undefined') return;
    const resolved = normalizeTheme(theme);
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.style.colorScheme = resolved;

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
        themeColorMeta.setAttribute('content', resolved === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
    }
};

const ThemeContext = createContext({
    theme: 'light',
    isDark: false,
    setTheme: () => {},
    toggleTheme: () => {}
});

export const ThemeProvider = ({ children }) => {
    const [theme, setThemeState] = useState(getInitialTheme);

    useEffect(() => {
        applyThemeToDocument(theme);
        try {
            localStorage.setItem(THEME_STORAGE_KEY, theme);
        } catch {
            // Ignore storage access errors in restricted environments
        }
    }, [theme]);

    const value = useMemo(() => ({
        theme,
        isDark: theme === 'dark',
        setTheme: (nextTheme) => setThemeState(normalizeTheme(nextTheme)),
        toggleTheme: () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'))
    }), [theme]);

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => useContext(ThemeContext);
