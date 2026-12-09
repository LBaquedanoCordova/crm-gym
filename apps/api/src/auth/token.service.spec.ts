import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../prisma/client.js';
import { AppConfigService } from '../config/app-config.service.js';
import { TokenService } from './token.service.js';

function makeConfig(): AppConfigService {
  const values: Record<string, string> = {
    JWT_ACCESS_SECRET: 'a'.repeat(40),
    JWT_REFRESH_SECRET: 'b'.repeat(40),
    JWT_ACCESS_TTL: '15m',
    JWT_REFRESH_TTL: '7d',
  };
  return { get: (key: string) => values[key] } as unknown as AppConfigService;
}

describe('TokenService', () => {
  const service = new TokenService(new JwtService({}), makeConfig());

  it('firma y verifica un access token con su payload', async () => {
    const token = await service.signAccess({ sub: 'u1', tenantId: 't1', role: UserRole.OWNER });
    const payload = await service.verifyAccess(token);
    expect(payload.sub).toBe('u1');
    expect(payload.tenantId).toBe('t1');
    expect(payload.role).toBe(UserRole.OWNER);
  });

  it('un access token no se valida como refresh (secretos distintos)', async () => {
    const access = await service.signAccess({ sub: 'u1', tenantId: 't1', role: UserRole.ADMIN });
    await expect(service.verifyRefresh(access)).rejects.toBeDefined();
  });
});
