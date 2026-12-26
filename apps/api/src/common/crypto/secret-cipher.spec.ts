import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, isEncrypted } from './secret-cipher.js';

const KEY = randomBytes(32).toString('base64');

describe('secret-cipher', () => {
  it('cifra y descifra (roundtrip) con prefijo versionado', () => {
    const token = 'EAAG-super-secret-token-123';
    const encrypted = encryptSecret(token, KEY);
    expect(isEncrypted(encrypted)).toBe(true);
    expect(encrypted).not.toContain(token);
    expect(decryptSecret(encrypted, KEY)).toBe(token);
  });

  it('cada cifrado usa un IV distinto (textos cifrados diferentes)', () => {
    const a = encryptSecret('same', KEY);
    const b = encryptSecret('same', KEY);
    expect(a).not.toBe(b);
    expect(decryptSecret(a, KEY)).toBe('same');
    expect(decryptSecret(b, KEY)).toBe('same');
  });

  it('pasa a través los valores heredados en claro (sin prefijo)', () => {
    expect(isEncrypted('plain-legacy-token')).toBe(false);
    expect(decryptSecret('plain-legacy-token', KEY)).toBe('plain-legacy-token');
  });

  it('falla al descifrar si el texto cifrado fue manipulado (GCM)', () => {
    const encrypted = encryptSecret('secret', KEY);
    const tampered = `${encrypted.slice(0, -2)}xx`;
    expect(() => decryptSecret(tampered, KEY)).toThrow();
  });

  it('falla con una clave distinta', () => {
    const encrypted = encryptSecret('secret', KEY);
    const otherKey = randomBytes(32).toString('base64');
    expect(() => decryptSecret(encrypted, otherKey)).toThrow();
  });

  it('rechaza una clave que no sea de 32 bytes', () => {
    const shortKey = randomBytes(16).toString('base64');
    expect(() => encryptSecret('x', shortKey)).toThrow();
  });
});
