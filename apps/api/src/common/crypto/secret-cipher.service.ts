import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';
import { decryptSecret, encryptSecret } from './secret-cipher.js';

/**
 * Envoltura con DI del cifrador de secretos (secret-cipher). Lee `ENCRYPTION_KEY`
 * del entorno y la aplica. Separar la clave del algoritmo mantiene el cifrador puro
 * y testeable, y centraliza el manejo de "clave no configurada".
 */
@Injectable()
export class SecretCipherService {
  constructor(private readonly config: AppConfigService) {}

  /** `true` si hay una clave de cifrado configurada (habilita cifrar secretos). */
  get isConfigured(): boolean {
    return Boolean(this.config.get('ENCRYPTION_KEY'));
  }

  /** Cifra un secreto. Lanza si no hay `ENCRYPTION_KEY` (el llamador debe avisar al usuario). */
  encrypt(plain: string): string {
    const key = this.config.get('ENCRYPTION_KEY');
    if (!key) {
      throw new Error('ENCRYPTION_KEY no está configurada; no se puede cifrar el secreto.');
    }
    return encryptSecret(plain, key);
  }

  /**
   * Descifra un secreto almacenado. Un valor en claro (heredado) se devuelve tal cual.
   * Si el valor está cifrado pero falta la clave, lanza (no se puede usar el secreto).
   */
  decrypt(value: string): string {
    const key = this.config.get('ENCRYPTION_KEY');
    if (!key) {
      if (value.startsWith('enc:')) {
        throw new Error('ENCRYPTION_KEY no está configurada; no se puede descifrar el secreto.');
      }
      return value;
    }
    return decryptSecret(value, key);
  }
}
