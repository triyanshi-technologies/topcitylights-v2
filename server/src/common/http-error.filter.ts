import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiError } from './api-response.js';
import { DEFAULT_CODE, ErrorCode, type ErrorDetail } from './errors.js';
import { RequestContext } from './request-context.js';

/** Postgres SQLSTATE, wherever the driver or Prisma put it. */
export function pgCode(error: unknown): string | undefined {
  for (let e: any = error; e; e = e.cause) {
    if (e.code === 'P2002') return '23505'; // Prisma unique violation (P2002 also looks like a SQLSTATE)
    if (e.code === 'P2003') return '23503'; // Prisma foreign key violation
    const code = e.meta?.driverAdapterError?.cause?.originalCode ?? e.code;
    if (typeof code === 'string' && !code.startsWith('P') && /^[0-9A-Z]{5}$/.test(code)) return code;
  }
  return undefined;
}

/** `missing_credentials` (a library's code) → `MISSING_CREDENTIALS`. */
const normalize = (code: string) => code.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase();

/** Every error, from any layer, leaves in the one ApiError shape. */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);
    res.status(body.statusCode).json(body);
  }

  toBody(exception: unknown): ApiError {
    const requestId = RequestContext.get()?.requestId;

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const raw = exception.getResponse() as string | { message?: string | string[]; errorCode?: string; code?: string; details?: ErrorDetail[] };
      const obj = typeof raw === 'object' ? raw : {};
      const message = typeof raw === 'string' ? raw : [obj.message ?? exception.message].flat().join('; ');
      const libCode = obj.errorCode ?? obj.code;
      const errorCode = libCode ? normalize(libCode) : (DEFAULT_CODE[statusCode] ?? (statusCode >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.BAD_REQUEST));
      if (statusCode >= 500) this.logger.error(exception);
      return { success: false, statusCode, errorCode, message, ...(obj.details && { details: obj.details }), requestId };
    }

    const code = pgCode(exception);
    if (code === '23505') return { success: false, statusCode: 409, errorCode: ErrorCode.ALREADY_EXISTS, message: 'A record with these values already exists', requestId };
    if (code === '23503') return { success: false, statusCode: 409, errorCode: ErrorCode.IN_USE, message: 'Still in use, or refers to a record that does not exist', requestId };

    this.logger.error(exception);
    return { success: false, statusCode: 500, errorCode: ErrorCode.INTERNAL_ERROR, message: 'Internal server error', requestId };
  }
}
