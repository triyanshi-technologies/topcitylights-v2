import { Module } from '@nestjs/common';
import { DriveClient } from './drive.client.js';
import { DriveController } from './drive.controller.js';
import { DriveService } from './drive.service.js';

@Module({
  controllers: [DriveController],
  providers: [DriveClient, DriveService],
  exports: [DriveService],
})
export class DriveModule {}
