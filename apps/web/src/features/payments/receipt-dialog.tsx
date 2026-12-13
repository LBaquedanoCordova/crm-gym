import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';
import type { RouterOutputs } from '@/features/auth/auth-types';

type Receipt = RouterOutputs['payments']['collect']['receipt'];

interface Props {
  receipt: Receipt | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <span className="text-[var(--color-muted-foreground)]">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

/** Recibo interno no tributario tras un cobro (no es boleta SUNAT — eso es Fase 4). */
export function ReceiptDialog({ receipt, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recibo interno</DialogTitle>
        </DialogHeader>
        {receipt && (
          <>
            <div className="receipt-print flex flex-col gap-3">
              <h2 className="hidden text-base font-semibold print:block">Recibo interno</h2>
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
                  Comprobante interno (no tributario)
                </span>
                <span className="rounded-md bg-[var(--color-muted)] px-2 py-1 text-sm font-semibold">
                  N.° {receipt.receiptNumber}
                </span>
              </div>
              <Separator />
              <Row label="Fecha" value={formatDateTime(receipt.issuedAt)} />
              {receipt.clientName && <Row label="Cliente" value={receipt.clientName} />}
              {receipt.documentNumber && <Row label="Documento" value={receipt.documentNumber} />}
              {receipt.planName && <Row label="Plan" value={receipt.planName} />}
              {receipt.periodStart && receipt.periodEnd && (
                <Row
                  label="Vigencia"
                  value={`${formatDate(receipt.periodStart)} — ${formatDate(receipt.periodEnd)}`}
                />
              )}
              <Row label="Medio de pago" value={receipt.methodLabel} />
              {receipt.collectedByName && <Row label="Cobró" value={receipt.collectedByName} />}
              <Separator />
              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span>{formatCurrency(receipt.amount)}</span>
              </div>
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
