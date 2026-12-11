import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Campo de formulario: etiqueta + control + error, con el cableado de a11y
 * (`id`/`aria-describedby`) ya resuelto en las pantallas. Reduce la repetición
 * del patrón visto en login-page.
 */
export function Field({ label, htmlFor, error, hint, className, children }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error && (
        <p className="text-xs text-[var(--color-muted-foreground)]">{hint}</p>
      )}
      {error && (
        <p id={`${htmlFor}-error`} className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
    </div>
  );
}
