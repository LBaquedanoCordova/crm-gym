import type { Request, Response } from 'express';
import type { UserRole } from '../prisma/client.js';

export interface AuthenticatedUser {
  id: string;
  tenantId: string;
  role: UserRole;
}

export interface TrpcContext {
  user: AuthenticatedUser | null;
  req: Request;
  res: Response;
}
