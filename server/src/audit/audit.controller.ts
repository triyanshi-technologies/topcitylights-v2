import { ApiCookieAuth } from '@nestjs/swagger';
import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { pageNumber } from '../common/paging.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { AuditService } from './audit.service.js';

const isoDate = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

export const auditQuerySchema = z.object({
  actorId: z.uuid().optional(),
  action: z.string().max(100).optional(),
  entity: z.string().max(100).optional(),
  entityId: z.string().max(100).optional(),
  // ISO 8601 on the wire (e.g. 2026-12-01T00:00:00Z), a Date in the handler.
  from: isoDate.optional(),
  to: isoDate.optional(),
  cursor: z.string().max(200).optional(),
  page: pageNumber,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

@ApiCookieAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermission('audit.view')
  list(
    @Query({ schema: auditQuerySchema })
    query: z.infer<typeof auditQuerySchema>,
  ) {
    return this.audit.list(query);
  }
}
