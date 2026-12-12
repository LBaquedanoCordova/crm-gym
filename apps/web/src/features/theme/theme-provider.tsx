import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { applyTheme, getInitialTheme, type Theme } from '@/lib/theme';

interface ThemeContextValue {
  theme: Theme;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Contexto de tema (claro/oscuro) separado del de sesión para acotar los
 * re-renders (patrón react-patterns: dividir contextos estables de los que
 * cambian). El estado inicial sale del DOM/localStorage ya aplicado en main.tsx,
 * así no hay parpadeo de tema al montar.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => getInitialTheme());

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      return next;
    });
  }, []);

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme debe usarse dentro de ThemeProvider.');
  return ctx;
}
