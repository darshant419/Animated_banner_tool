import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { toggleTheme, useTheme } from './theme';

/** Sun / moon button that switches between light and dark mode. */
export const ThemeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
    const theme = useTheme();
    const next = theme === 'dark' ? 'light' : 'dark';
    return (
        <button
            type="button"
            onClick={toggleTheme}
            className={`h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-ui-300 hover:text-gray-50 hover:bg-overlay/[0.06] transition ${className}`}
            title={`Switch to ${next} mode`}
            aria-label={`Switch to ${next} mode`}
            data-theme-toggle
        >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
    );
};
