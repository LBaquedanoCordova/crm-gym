const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/** Convierte una duración tipo "15m", "7d", "3600s" a milisegundos. */
export function parseDurationToMs(value: string): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/.exec(value.trim());
  if (!match) {
    throw new Error(`Duración inválida: "${value}". Usa formato como "15m" o "7d".`);
  }
  return Number(match[1]) * UNIT_MS[match[2]];
}
