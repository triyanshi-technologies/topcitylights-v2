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
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { idParam } from './customer.schemas.js';
import {
  CustomerTimelineService,
  eventIdParam,
  eventsQuerySchema,
  noteSchema,
  noteUpdateSchema,
} from './customer-timeline.service.js';
import type {
  EventsQuery,
  NoteInput,
  NoteUpdate,
} from './customer-timeline.service.js';

@ApiCookieAuth()
@Controller('customers/:id')
export class CustomerTimelineController {
  constructor(private readonly timeline: CustomerTimelineService) {}

  @Get('events')
  @RequirePermission('customer.read')
  list(
    @Param('id', { schema: idParam }) id: string,
    @Query({ schema: eventsQuerySchema }) q: EventsQuery,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.list(user, id, q);
  }

  @Post('notes')
  @RequirePermission('customer.update')
  add(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: noteSchema }) body: NoteInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.add(user, id, body);
  }

  @Patch('notes/:eventId')
  @RequirePermission('customer.update')
  edit(
    @Param('id', { schema: idParam }) id: string,
    @Param('eventId', { schema: eventIdParam }) eventId: string,
    @Body({ schema: noteUpdateSchema }) body: NoteUpdate,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.edit(user, id, eventId, body);
  }

  @Delete('notes/:eventId')
  @RequirePermission('customer.update')
  remove(
    @Param('id', { schema: idParam }) id: string,
    @Param('eventId', { schema: eventIdParam }) eventId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.remove(user, id, eventId);
  }
}
