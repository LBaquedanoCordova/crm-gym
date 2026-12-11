import { QRCodeSVG } from 'qrcode.react';

interface QrCodeProps {
  value: string;
  size?: number;
  label?: string;
}

/** Renderiza el código de acceso del cliente como QR (control de ingreso). */
export function QrCode({ value, size = 160, label }: QrCodeProps) {
  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="rounded-lg bg-white p-3">
        <QRCodeSVG value={value} size={size} level="M" />
      </div>
      {label && (
        <figcaption className="text-xs text-[var(--color-muted-foreground)]">{label}</figcaption>
      )}
    </figure>
  );
}
