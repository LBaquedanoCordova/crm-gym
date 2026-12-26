import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cifrado simétrico de secretos por negocio (p. ej. el access_token de WhatsApp),
 * para no guardarlos en claro en la BD. AES-256-GCM (autenticado): detecta
 * manipulación del texto cifrado. Lógica pura (sin estado ni DI), probada con tests.
 *
 * Formato almacenado: `enc:v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`. El prefijo versiona
 * el esquema y distingue un valor cifrado de uno heredado en claro (ver decryptSecret).
 */
const PREFIX = 'enc:v1:';
const IV_BYTES = 12; // Tamaño recomendado para GCM.

/** Deriva la clave de 32 bytes desde su representación base64 (valida la longitud). */
function toKey(keyBase64: string): Buffer {
  const key = Buffer.from(keyBase64, 'base64');
  if (key.length !== 32) {
    throw new Error('La clave de cifrado debe ser de 32 bytes (AES-256).');
  }
  return key;
}

/** Cifra un texto plano con la clave dada. Devuelve el valor con prefijo `enc:v1:`. */
export function encryptSecret(plain: string, keyBase64: string): string {
  const key = toKey(keyBase64);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

/** `true` si el valor tiene el formato de un secreto cifrado por este módulo. */
export function isEncrypted(value: string): boolean {
  return value.startsWith(PREFIX);
}

/**
 * Descifra un valor producido por `encryptSecret`. Si el valor NO está cifrado
 * (sin el prefijo `enc:v1:`), se devuelve tal cual: compatibilidad con secretos
 * heredados en claro (no hay credenciales reales aún, pero evita romper datos
 * previos). Lanza si el valor está cifrado pero la clave no corresponde o fue
 * manipulado (GCM falla la verificación).
 */
export function decryptSecret(value: string, keyBase64: string): string {
  if (!isEncrypted(value)) return value;
  const [, , ivB64, tagB64, ctB64] = value.split(':');
  if (!ivB64 || !tagB64 || !ctB64) {
    throw new Error('Secreto cifrado con formato inválido.');
  }
  const key = toKey(keyBase64);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]);
  return plain.toString('utf8');
}
