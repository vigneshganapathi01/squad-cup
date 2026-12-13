import { Injectable } from '@nestjs/common';
import { PrismaService, Tx } from '../prisma/prisma.service';
import type { Principal } from '../auth/principal';

export interface AuditEntry {
  action: string;
  entity?: string;
  entityId?: string;
  summary?: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
}

/** The one place that writes the audit log. Pass the transaction so the log commits with the change. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(actor: Principal | null, entry: AuditEntry, tx?: Tx) {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        actorType: actor ? actor.type : 'public',
        actorId: actor ? actor.id : null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        summary: entry.summary?.slice(0, 255),
        before: entry.before === undefined ? undefined : (entry.before as object),
        after: entry.after === undefined ? undefined : (entry.after as object),
        ip: entry.ip?.slice(0, 45),
      },
    });
  }
}
