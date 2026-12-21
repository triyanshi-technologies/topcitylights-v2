import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { RawResponse } from '../common/api-response.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { customerFilterSchema } from './customer.schemas.js';
import type { CustomerFilter } from './customer.schemas.js';
import { CustomerIoService } from './customer-io.service.js';

const importQuerySchema = z.object({ dryRun: z.stringbool().default(false) });

/** Registered before CustomersController (customers.module.ts), so /customers/export is not read as an id. */
@ApiCookieAuth()
@Controller('customers')
export class CustomerIoController {
  constructor(private readonly io: CustomerIoService) {}

  /** A CSV download, outside the JSON envelope. Errors before the first byte still get the error envelope. */
  @Get('export')
  @RawResponse()
  @RequirePermission('customer.export')
  export(
    @Query({ schema: customerFilterSchema }) f: CustomerFilter,
    @CurrentUser() user: AuthUser,
  ) {
    return this.io.export(user, f);
  }

  /**
   * Guards run before the interceptor: a caller without customer.import never uploads.
   * multer keeps the file in memory (it is parsed whole, then dropped); over 10 MB is a 413.
   */
  @Post('import')
  @HttpCode(200)
  @RequirePermission('customer.import')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  import(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query({ schema: importQuerySchema }) q: z.infer<typeof importQuerySchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.io.import(user, file, q.dryRun);
  }
}
