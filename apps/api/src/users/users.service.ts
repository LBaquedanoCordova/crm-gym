import { Injectable } from '@nestjs/common';
import type { User } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.db.user.findUnique({ where: { id } });
  }

  // El filtro por tenantId es defensa en profundidad; RLS ya aísla por tenant.
  listByTenant(tenantId: string): Promise<User[]> {
    return this.prisma.db.user.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
