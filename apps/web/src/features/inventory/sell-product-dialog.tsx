import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod } from '@crm-gym/shared';
import { Minus, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toaster';
import { formatCurrency } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useDebounce } from '@/lib/use-debounce';
import { useCan } from '@/features/auth/use-can';
import { useModuleEnabled } from '@/features/platform/use-active-modules';
import type { RouterOutputs } from '@/features/auth/auth-types';
import { SaleReceiptDialog } from './sale-receipt-dialog';

type Product = RouterOutputs['inventory']['products']['list'][number];
type SaleReceipt = RouterOutputs['inventory']['sell'];

interface SelectedClient {
  id: string;
  name: string;
  hasDocument: boolean;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Venta de productos en caja. Selección de productos + cantidades (el precio lo pone
 * el sistema — "pago seguro"), paso de confirmación y recibo. Exige caja abierta;
 * descuenta stock atómicamente en el backend. Con cliente con documento y Billing
 * activo se encola una boleta; si no, recibo interno.
 */
export function SellProductDialog({ open, onOpenChange }: Props) {
  const can = useCan();
  const utils = trpc.useUtils();
  const billingActive = useModuleEnabled('billing');
  const { data: products } = trpc.inventory.products.list.useQuery();
  const { data: cash, isLoading: cashLoading } = trpc.cash.current.useQuery();

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [client, setClient] = useState<SelectedClient | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);

  const cashOpen = cash != null;
  const sellable = (products ?? []).filter((p) => p.isActive && p.stock > 0);

  useEffect(() => {
    if (open) {
      setQuantities({});
      setMethod('CASH');
      setClient(null);
      setConfirming(false);
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [open]);

  const items = Object.entries(quantities)
    .filter(([, qty]) => qty > 0)
    .map(([productId, quantity]) => ({ productId, quantity }));

  const lines = items.map((item) => {
    const product = sellable.find((p) => p.id === item.productId)!;
    return { ...item, name: product?.name ?? '', lineTotal: (product?.price ?? 0) * item.quantity };
  });
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);

  const setQty = (product: Product, next: number) => {
    const clamped = Math.max(0, Math.min(product.stock, next));
    setQuantities((prev) => ({ ...prev, [product.id]: clamped }));
  };

  const mutation = trpc.inventory.sell.useMutation({
    onSuccess: async (result) => {
      await Promise.all([
        utils.inventory.products.list.invalidate(),
        utils.cash.current.invalidate(),
        // La venta pudo encolar una boleta: refresca el seguimiento de Facturación.
        utils.billing.invoices.list.invalidate(),
      ]);
      toast.success('Venta registrada.');
      onOpenChange(false);
      setReceipt(result);
    },
    onError: (error) => toast.error(error.message),
  });

  const submit = () => {
    mutation.mutate({
      clientId: client?.id,
      items,
      method,
      idempotencyKey,
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vender productos</DialogTitle>
            <DialogDescription>
              Selecciona productos y cantidades. El total lo calcula el sistema.
            </DialogDescription>
          </DialogHeader>

          {cashLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : !cashOpen ? (
            <div className="flex flex-col gap-3 rounded-md border border-[var(--color-border)] p-4 text-sm">
              <p role="alert" className="text-[var(--color-muted-foreground)]">
                No hay una caja abierta. Abre la caja para poder vender.
              </p>
              <Button asChild variant="outline">
                <Link to="/cash" onClick={() => onOpenChange(false)}>
                  Ir a Caja
                </Link>
              </Button>
            </div>
          ) : confirming ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 rounded-md border border-[var(--color-border)] p-4 text-sm">
                <p className="font-medium">Revisa la venta antes de registrarla</p>
                <table className="w-full">
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.productId}>
                        <td className="py-1">
                          {l.name}
                          <span className="text-[var(--color-muted-foreground)]">
                            {' '}
                            × {l.quantity}
                          </span>
                        </td>
                        <td className="py-1 text-right font-medium">
                          {formatCurrency(l.lineTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-between border-t border-[var(--color-border)] pt-2">
                  <span className="text-[var(--color-muted-foreground)]">Medio</span>
                  <span>{PAYMENT_METHOD_LABELS[method]}</span>
                </div>
                {client && (
                  <div className="flex justify-between">
                    <span className="text-[var(--color-muted-foreground)]">Cliente</span>
                    <span>{client.name}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-semibold">
                  <span>Total</span>
                  <span>{formatCurrency(total)}</span>
                </div>
                {/* La boleta solo se emite con Billing activo Y cliente con documento;
                    en cualquier otro caso es recibo interno (copy coherente con el backend). */}
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  {client?.hasDocument && billingActive
                    ? 'Se emitirá boleta electrónica (el cliente tiene documento).'
                    : 'Se emitirá recibo interno (no boleta electrónica).'}
                </p>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirming(false)}
                  disabled={mutation.isPending}
                >
                  Volver
                </Button>
                <Button type="button" onClick={submit} disabled={mutation.isPending}>
                  {mutation.isPending ? 'Registrando…' : 'Confirmar venta'}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <ClientPicker
                enabled={can('client:read')}
                client={client}
                onSelect={setClient}
                onClear={() => setClient(null)}
              />

              <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                {sellable.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[var(--color-muted-foreground)]">
                    No hay productos con stock disponible.
                  </p>
                ) : (
                  sellable.map((product) => {
                    const qty = quantities[product.id] ?? 0;
                    return (
                      <div
                        key={product.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-[var(--color-border)] p-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{product.name}</p>
                          <p className="text-xs text-[var(--color-muted-foreground)]">
                            {formatCurrency(product.price)} · stock {product.stock}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Quitar uno de ${product.name}`}
                            onClick={() => setQty(product, qty - 1)}
                            disabled={qty === 0}
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                          <span className="w-8 text-center text-sm font-medium">{qty}</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Agregar uno de ${product.name}`}
                            onClick={() => setQty(product, qty + 1)}
                            disabled={qty >= product.stock}
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <Field label="Medio de pago" htmlFor="sell-method">
                <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                  <SelectTrigger id="sell-method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--color-muted-foreground)]">Total</span>
                <span className="text-lg font-semibold">{formatCurrency(total)}</span>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={items.length === 0}
                >
                  Continuar
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <SaleReceiptDialog
        receipt={receipt}
        open={receipt != null}
        onOpenChange={(value) => {
          if (!value) setReceipt(null);
        }}
      />
    </>
  );
}

/** Selector de cliente opcional para la venta (búsqueda por nombre/documento/código). */
function ClientPicker({
  enabled,
  client,
  onSelect,
  onClear,
}: {
  enabled: boolean;
  client: SelectedClient | null;
  onSelect: (client: SelectedClient) => void;
  onClear: () => void;
}) {
  const [term, setTerm] = useState('');
  const debounced = useDebounce(term, 300);
  const { data } = trpc.clients.list.useQuery(
    { query: debounced, page: 1, pageSize: 5 },
    { enabled: enabled && debounced.trim().length >= 2 && client == null },
  );

  if (!enabled) return null;

  if (client) {
    return (
      <div className="flex items-center justify-between rounded-md border border-[var(--color-border)] p-2 text-sm">
        <span>
          Cliente: <span className="font-medium">{client.name}</span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Quitar cliente"
          onClick={onClear}
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <Field label="Cliente (opcional)" htmlFor="sell-client">
      <Input
        id="sell-client"
        placeholder="Buscar por nombre, documento o código"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />
      {data && data.items.length > 0 && (
        <ul className="mt-1 flex flex-col gap-1 rounded-md border border-[var(--color-border)] p-1">
          {data.items.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-sm hover:bg-[var(--color-muted)]"
                onClick={() =>
                  onSelect({
                    id: c.id,
                    name: `${c.firstName} ${c.lastName}`,
                    hasDocument: Boolean(c.documentNumber),
                  })
                }
              >
                <span>
                  {c.firstName} {c.lastName}
                </span>
                <span className="text-xs text-[var(--color-muted-foreground)]">{c.code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}
