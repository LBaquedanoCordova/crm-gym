import { Printer } from 'lucide-react';
import { PAYMENT_METHOD_LABELS } from '@crm-gym/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { formatCurrency, formatDateTime } from '@/lib/format';
import type { RouterOutputs } from '@/features/auth/auth-types';

type SaleReceipt = RouterOutputs['inventory']['sell'];

interface Props {
  receipt: SaleReceipt | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Recibo de una venta de productos. Si se encoló una boleta electrónica (Billing
 * activo + cliente con documento), se informa; si no, es recibo interno no tributario.
 */
export function SaleReceiptDialog({ receipt, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recibo de venta</DialogTitle>
        </DialogHeader>
        {receipt && (
          <>
            <div className="receipt-print flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
                  {receipt.invoiceQueued ? 'Venta (boleta en proceso)' : 'Comprobante interno'}
                </span>
                <span className="rounded-md bg-[var(--color-muted)] px-2 py-1 text-sm font-semibold">
                  N.° {receipt.receiptNumber}
                </span>
              </div>
              <Separator />
              <div className="flex justify-between gap-4 text-sm">
                <span className="text-[var(--color-muted-foreground)]">Fecha</span>
                <span className="text-right font-medium">{formatDateTime(receipt.createdAt)}</span>
              </div>
              {receipt.clientName && (
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-[var(--color-muted-foreground)]">Cliente</span>
                  <span className="text-right font-medium">{receipt.clientName}</span>
                </div>
              )}
              <Separator />
              <table className="w-full text-sm">
                <tbody>
                  {receipt.items.map((item) => (
                    <tr key={item.productId}>
                      <td className="py-1">
                        {item.productName}
                        <span className="text-[var(--color-muted-foreground)]">
                          {' '}
                          × {item.quantity}
                        </span>
                      </td>
                      <td className="py-1 text-right font-medium">
                        {formatCurrency(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Separator />
              <div className="flex justify-between gap-4 text-sm">
                <span className="text-[var(--color-muted-foreground)]">Medio de pago</span>
                <span className="text-right font-medium">
                  {PAYMENT_METHOD_LABELS[receipt.method]}
                </span>
              </div>
              {receipt.collectedByName && (
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-[var(--color-muted-foreground)]">Cobró</span>
                  <span className="text-right font-medium">{receipt.collectedByName}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span>{formatCurrency(receipt.total)}</span>
              </div>
              {receipt.invoiceQueued && (
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  La boleta electrónica se emitirá automáticamente; revisa su estado en Facturación.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
              <Button type="button" onClick={() => window.print()}>
                <Printer className="h-4 w-4" aria-hidden />
                Imprimir
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
