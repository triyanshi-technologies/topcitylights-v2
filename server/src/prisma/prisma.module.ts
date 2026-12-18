import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Infrastructure, not a feature: global so every feature module gets the one client. */
@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
