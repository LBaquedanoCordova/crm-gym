import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app';
import { ThemeProvider } from '@/features/theme/theme-provider';
import { applyTheme, getInitialTheme } from '@/lib/theme';
import '@/styles.css';

// Aplica el tema antes del primer render para evitar parpadeo (FOUC).
applyTheme(getInitialTheme());

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('No se encontró el elemento #root.');
}

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);
