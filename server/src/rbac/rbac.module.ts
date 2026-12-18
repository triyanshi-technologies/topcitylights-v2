import { Module } from '@nestjs/common';
import { PermissionPolicy } from './permission.policy.js';
import { RolesController } from './roles.controller.js';
import { RolesService } from './roles.service.js';

@Module({
  controllers: [RolesController],
  providers: [RolesService, PermissionPolicy],
})
export class RbacModule {}
