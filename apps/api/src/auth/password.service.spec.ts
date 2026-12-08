import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashea y verifica correctamente', async () => {
    const hash = await service.hash('s3cret-pass');
    expect(hash).not.toBe('s3cret-pass');
    expect(await service.compare('s3cret-pass', hash)).toBe(true);
  });

  it('rechaza una contraseña incorrecta', async () => {
    const hash = await service.hash('s3cret-pass');
    expect(await service.compare('otra', hash)).toBe(false);
  });
});
