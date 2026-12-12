import type { AuditLogWithActor } from './audit.service.js';

/** Forma pública de una entrada de auditoría (con el nombre del actor resuelto). */
export interface PublicAuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  actorName: string;
  actorEmail: string | null;
  metadata: unknown;
  createdAt: Date;
}

export function toPublicAuditEntry(log: AuditLogWithActor): PublicAuditEntry {
  const actorName = log.user ? `${log.user.lastName}, ${log.user.firstName}` : 'Sistema';
  return {
    id: log.id,
    action: log.action,
    entity: log.entity,
    entityId: log.entityId,
    actorName,
    actorEmail: log.user?.email ?? null,
    metadata: log.metadata ?? null,
    createdAt: log.createdAt,
  };
}
