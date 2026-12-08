import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { loginSchema, type LoginInput } from '@crm-gym/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useLogin } from './use-auth';

export function LoginPage() {
  const navigate = useNavigate();
  // `strict: false` expone el search combinado (incluye `redirect?` de /login) ya tipado.
  const search = useSearch({ strict: false });
  const login = useLogin();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { tenantSlug: '', email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    await login.mutateAsync(values);
    await navigate({ to: search.redirect ?? '/' });
  });

  const pending = isSubmitting || login.isPending;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle as="h1">Iniciar sesión</CardTitle>
          <CardDescription>CRM Gimnasios — accede a tu panel.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tenantSlug">Gimnasio</Label>
              <Input
                id="tenantSlug"
                autoComplete="organization"
                aria-invalid={!!errors.tenantSlug}
                aria-describedby={errors.tenantSlug ? 'tenantSlug-error' : undefined}
                {...register('tenantSlug')}
              />
              {errors.tenantSlug && (
                <p id="tenantSlug-error" className="text-sm text-[var(--color-destructive)]">
                  {errors.tenantSlug.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">Correo</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...register('email')}
              />
              {errors.email && (
                <p id="email-error" className="text-sm text-[var(--color-destructive)]">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
              />
              {errors.password && (
                <p id="password-error" className="text-sm text-[var(--color-destructive)]">
                  {errors.password.message}
                </p>
              )}
            </div>

            {login.isError && (
              <p role="alert" className="text-sm text-[var(--color-destructive)]">
                {login.error.message || 'No se pudo iniciar sesión.'}
              </p>
            )}

            <Button type="submit" disabled={pending}>
              {pending ? 'Ingresando…' : 'Ingresar'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
