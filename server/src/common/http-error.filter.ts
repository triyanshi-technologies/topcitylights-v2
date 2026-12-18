import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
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

/** One error shape for the whole API: { statusCode, message, errorCode, requestId }. */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = RequestContext.get()?.requestId;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse() as string | { message?: string | string[]; errorCode?: string; error?: string };
      const message = typeof body === 'string' ? body : [body.message ?? exception.message].flat().join('; ');
      const errorCode = typeof body === 'object' ? (body.errorCode ?? body.error) : undefined;
      res.status(status).json({ statusCode: status, message, errorCode: errorCode ?? HttpStatus[status], requestId });
      return;
    }

    const code = pgCode(exception);
    if (code === '23505' || code === '23503') {
      const message = code === '23505' ? 'Already exists' : 'Still in use, or refers to a record that does not exist';
      res.status(409).json({ statusCode: 409, message, errorCode: 'CONFLICT', requestId });
      return;
    }

    this.logger.error(exception);
    res.status(500).json({ statusCode: 500, message: 'Internal server error', errorCode: 'INTERNAL_SERVER_ERROR', requestId });
  }
}
