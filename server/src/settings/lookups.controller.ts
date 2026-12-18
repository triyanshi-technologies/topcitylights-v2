import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiCookieAuth, ApiParam } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { hasPermission, RequirePermission } from '../rbac/permission.policy.js';
import { LOOKUP_SLUGS } from './lookup-lists.js';
import {
  lookupCreateSchema,
  lookupQuerySchema,
  LookupsService,
  lookupUpdateSchema,
} from './lookups.service.js';

const id = z.uuid();

@ApiCookieAuth()
@ApiParam({ name: 'list', enum: Object.keys(LOOKUP_SLUGS) })
@Controller('lookups')
export class LookupsController {
  constructor(private readonly lookups: LookupsService) {}

  @Get(':list')
  @Can.Anyone()
  list(
    @Param('list') list: string,
    @Query({ schema: lookupQuerySchema })
    query: z.infer<typeof lookupQuerySchema>,
    @CurrentUser() user: AuthUser,
  ) {
    if (query.all && !hasPermission(user, 'settings.manage'))
      throw new AppError(
        403,
        ErrorCode.FORBIDDEN,
        'Inactive values are visible to settings managers only',
      );
    return this.lookups.list(list, query.all);
  }

  @Post(':list')
  @RequirePermission('settings.manage')
  create(
    @Param('list') list: string,
    @Body({ schema: lookupCreateSchema })
    body: z.infer<typeof lookupCreateSchema>,
  ) {
    return this.lookups.create(list, body);
  }

  @Patch(':list/:id')
  @RequirePermission('settings.manage')
  update(
    @Param('list') list: string,
    @Param('id', { schema: id }) valueId: string,
    @Body({ schema: lookupUpdateSchema })
    body: z.infer<typeof lookupUpdateSchema>,
  ) {
    return this.lookups.update(list, valueId, body);
  }

  @Delete(':list/:id')
  @RequirePermission('settings.manage')
  remove(
    @Param('list') list: string,
    @Param('id', { schema: id }) valueId: string,
  ) {
    return this.lookups.remove(list, valueId);
  }
}
