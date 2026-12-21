import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import {
  GRACE_PERIOD_DAYS,
  UPCOMING_EXPIRATION_DAYS,
  type AttendanceStatsInput,
  type CheckinInput,
  type MembershipDerivedState,
} from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { deriveMembershipState } from '../memberships/membership-rules.js';
import { limaDayStartUtc, limaHour, limaToday, limaWeekday, toYmd } from '../common/utils/time.js';
import type { Attendance, Client, Membership, MembershipPlan } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { computeAbandonmentRisk } from './access-rules.js';
import { toCheckinCandidate, type CheckinCandidate } from './attendance.view.js';

type MembershipWithPlan = Membership & { plan: Pick<MembershipPlan, 'name'> };
type AttendanceWithClient = Attendance & {
  client: Pick<Client, 'firstName' | 'lastName' | 'documentNumber'>;
};

const CLIENT_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  documentType: true,
  documentNumber: true,
} as const;

export interface FollowUpItem {
  membershipId: string;
  clientId: string;
  /** Código corto del cliente (C-0001), para enlazar a su ficha por URL amigable. */
  clientCode: string;
  clientName: string;
  documentNumber: string;
  planName: string;
  /** Vencimiento (YYYY-MM-DD, inclusive): sin desfase de zona al formatear. */
  endDate: string;
  state: MembershipDerivedState;
  /** Días desde la última asistencia (solo listas de riesgo); null si nunca. */
  daysSinceLastAttendance: number | null;
}

export interface FollowUpLists {
  upcoming: FollowUpItem[];
  overdue: FollowUpItem[];
  atRisk: FollowUpItem[];
}

export interface AttendanceStats {
  from: Date;
  to: Date;
  total: number;
  byHour: { hour: number; count: number }[];
  byWeekday: { weekday: number; count: number }[];
}

/**
 * Acceso y asistencia (Fase 2): validación de vigencia al ingresar, registro de
 * asistencia (manual o por QR), listas de seguimiento (por vencer, morosos,
 * riesgo de abandono) y estadísticas (horas pico, frecuencia).
 */
@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Resuelve y valida un cliente por su código de acceso (QR / lector). */
  async lookup(tenantId: string, accessCode: string): Promise<CheckinCandidate> {
    const client = await this.prisma.db.client.findFirst({
      where: { tenantId, accessCode: accessCode.trim(), isActive: true },
      select: CLIENT_SELECT,
    });
    if (!client) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Código de acceso no encontrado.' });
    }
    return this.candidateFor(client);
  }

  /** Valida a un cliente por id (tras búsqueda manual), sin registrar aún. */
  async candidate(tenantId: string, clientId: string): Promise<CheckinCandidate> {
    const client = await this.prisma.db.client.findFirst({
      where: { id: clientId, tenantId },
      select: CLIENT_SELECT,
    });
    if (!client) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Cliente no encontrado.' });
    }
    return this.candidateFor(client);
  }

  /** Registra la asistencia (recepción decide ante alerta de gracia/vencido). */
  async checkin(
    tenantId: string,
    userId: string,
    input: CheckinInput,
  ): Promise<{ candidate: CheckinCandidate; attendance: AttendanceWithClient }> {
    const candidate = await this.candidate(tenantId, input.clientId);
    const attendance = await this.prisma.withTenant(tenantId, async (tx) => {
      const created = await tx.attendance.create({
        data: {
          tenantId,
          clientId: input.clientId,
          membershipId: candidate.membership?.id ?? null,
          method: input.method,
          result: candidate.decision.result,
          derivedState: candidate.membership?.state ?? 'NONE',
          recordedById: userId,
        },
        include: { client: { select: { firstName: true, lastName: true, documentNumber: true } } },
      });
      await this.audit.record(
        {
          action: 'attendance.checkin',
          entity: 'attendance',
          entityId: created.id,
          userId,
          metadata: {
            clientId: input.clientId,
            result: candidate.decision.result,
            method: input.method,
          },
        },
        tx,
      );
      return created;
    });
    return { candidate, attendance };
  }

  /** Asistencias de hoy (zona de Lima), más reciente primero. */
  recentCheckins(tenantId: string): Promise<AttendanceWithClient[]> {
    const start = limaDayStartUtc();
    const end = new Date(start.getTime() + 86_400_000);
    return this.prisma.db.attendance.findMany({
      where: { tenantId, checkedInAt: { gte: start, lt: end } },
      orderBy: { checkedInAt: 'desc' },
      take: 100,
      include: { client: { select: { firstName: true, lastName: true, documentNumber: true } } },
    });
  }

  /** Historial de asistencias de un cliente (para la ficha). */
  attendanceByClient(tenantId: string, clientId: string): Promise<AttendanceWithClient[]> {
    return this.prisma.db.attendance.findMany({
      where: { tenantId, clientId },
      orderBy: { checkedInAt: 'desc' },
      take: 50,
      include: { client: { select: { firstName: true, lastName: true, documentNumber: true } } },
    });
  }

  /** Listas de seguimiento: por vencer, morosos y riesgo de abandono. */
  async followUp(tenantId: string): Promise<FollowUpLists> {
    const today = limaToday();
    const now = new Date();
    const memberships = await this.prisma.db.membership.findMany({
      where: { tenantId, status: { in: ['ACTIVE', 'FROZEN'] } },
      include: {
        plan: { select: { name: true } },
        client: { select: { code: true, firstName: true, lastName: true, documentNumber: true } },
      },
    });
    const lastByClient = await this.lastAttendanceByClient(tenantId);

    const upcoming: FollowUpItem[] = [];
    const overdue: FollowUpItem[] = [];
    const atRisk: FollowUpItem[] = [];

    for (const m of memberships as (MembershipWithPlan & {
      client: Pick<Client, 'code' | 'firstName' | 'lastName' | 'documentNumber'>;
    })[]) {
      const state = deriveMembershipState(
        today,
        m.endDate,
        m.status,
        { graceDays: GRACE_PERIOD_DAYS, upcomingDays: UPCOMING_EXPIRATION_DAYS },
        m.frozenUntil,
      );
      const base: FollowUpItem = {
        membershipId: m.id,
        clientId: m.clientId,
        clientCode: m.client.code,
        clientName: `${m.client.firstName} ${m.client.lastName}`,
        documentNumber: m.client.documentNumber,
        planName: m.plan.name,
        endDate: toYmd(m.endDate),
        state,
        daysSinceLastAttendance: null,
      };

      if (state === 'UPCOMING') upcoming.push(base);
      else if (state === 'GRACE' || state === 'EXPIRED') overdue.push(base);

      // Riesgo de abandono: solo clientes con membresía aún vigente.
      if (state === 'ACTIVE' || state === 'UPCOMING' || state === 'FROZEN') {
        const risk = computeAbandonmentRisk(lastByClient.get(m.clientId) ?? null, now);
        if (risk.atRisk) atRisk.push({ ...base, daysSinceLastAttendance: risk.daysSinceLast });
      }
    }

    // endDate es 'YYYY-MM-DD': el orden lexicográfico coincide con el cronológico.
    upcoming.sort((a, b) => a.endDate.localeCompare(b.endDate));
    overdue.sort((a, b) => a.endDate.localeCompare(b.endDate));
    atRisk.sort(
      (a, b) => (b.daysSinceLastAttendance ?? Infinity) - (a.daysSinceLastAttendance ?? Infinity),
    );

    return { upcoming, overdue, atRisk };
  }

  /** Estadísticas de asistencia por hora y día de la semana (horas pico). */
  async stats(tenantId: string, { from, to }: AttendanceStatsInput): Promise<AttendanceStats> {
    const end = to ?? new Date();
    const start = from ?? new Date(limaDayStartUtc(end).getTime() - 29 * 86_400_000);
    const rows = await this.prisma.db.attendance.findMany({
      where: {
        tenantId,
        result: { in: ['ALLOWED', 'GRACE'] },
        checkedInAt: { gte: start, lte: end },
      },
      select: { checkedInAt: true },
    });

    const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
    const byWeekday = Array.from({ length: 7 }, (_, weekday) => ({ weekday, count: 0 }));
    for (const row of rows) {
      byHour[limaHour(row.checkedInAt)].count += 1;
      byWeekday[limaWeekday(row.checkedInAt)].count += 1;
    }

    return { from: start, to: end, total: rows.length, byHour, byWeekday };
  }

  // --- helpers --------------------------------------------------------------
  private async candidateFor(
    client: Pick<Client, 'id' | 'firstName' | 'lastName' | 'documentType' | 'documentNumber'>,
  ): Promise<CheckinCandidate> {
    const membership = await this.prisma.db.membership.findFirst({
      where: { clientId: client.id, status: { in: ['ACTIVE', 'FROZEN'] } },
      include: { plan: { select: { name: true } } },
    });
    return toCheckinCandidate(client, membership, limaToday());
  }

  /** Última asistencia efectiva (ALLOWED/GRACE) por cliente. */
  private async lastAttendanceByClient(tenantId: string): Promise<Map<string, Date>> {
    const rows = await this.prisma.db.attendance.groupBy({
      by: ['clientId'],
      where: { tenantId, result: { in: ['ALLOWED', 'GRACE'] } },
      _max: { checkedInAt: true },
    });
    const map = new Map<string, Date>();
    for (const row of rows) {
      if (row._max.checkedInAt) map.set(row.clientId, row._max.checkedInAt);
    }
    return map;
  }
}
