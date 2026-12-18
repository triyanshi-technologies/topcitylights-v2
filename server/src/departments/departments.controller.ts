import { ApiCookieAuth } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RequirePermission } from '../rbac/permission.policy.js';
import {
  departmentSchema,
  departmentUpdateSchema,
  DepartmentsService,
} from './departments.service.js';

const id = z.uuid();

@ApiCookieAuth()
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get()
  @Can.Anyone()
  list() {
    return this.departments.list();
  }

  @Post()
  @RequirePermission('department.manage')
  create(
    @Body({ schema: departmentSchema }) body: z.infer<typeof departmentSchema>,
  ) {
    return this.departments.create(body);
  }

  @Patch(':id')
  @RequirePermission('department.manage')
  update(
    @Param('id', { schema: id }) deptId: string,
    @Body({ schema: departmentUpdateSchema })
    body: z.infer<typeof departmentUpdateSchema>,
  ) {
    return this.departments.update(deptId, body);
  }

  @Delete(':id')
  @RequirePermission('department.manage')
  remove(@Param('id', { schema: id }) deptId: string) {
    return this.departments.remove(deptId);
  }
}
