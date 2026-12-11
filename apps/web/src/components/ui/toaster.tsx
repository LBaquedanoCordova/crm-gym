import { Toaster as Sonner } from 'sonner';
import { useTheme } from '@/features/theme/theme-provider';

/** Notificaciones de feedback de mutaciones. Sincroniza su tema con el de la app. */
export function Toaster() {
  const { theme } = useTheme();
  return <Sonner theme={theme} position="top-right" richColors closeButton />;
}

export { toast } from 'sonner';
