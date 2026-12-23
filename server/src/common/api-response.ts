import {
  Injectable,
  SetMetadata,
  StandardSchemaValidationPipe,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';
import { AppError, ErrorCode, type ErrorDetail } from './errors.js';
import { RequestContext } from './request-context.js';

/** The one success shape of every JSON route. */
export interface ApiSuccess<T> {
  success: true;
  statusCode: number;
  data: T;
  meta?: Record<string, unknown>;
  requestId?: string;
}

/** The one error shape of every route (see HttpErrorFilter). */
export interface ApiError {
  success: false;
  statusCode: number;
  errorCode: string;
  message: string;
  details?: ErrorDetail[];
  requestId?: string;
}

/**
 * A page of a list: answered as `data: items, meta: { nextCursor, total }`. Lists take either a cursor
 * (cheap at any depth) or a page number; only a page number costs a count, so only it gets a `total`.
 */
export class Page<T> {
  constructor(
    readonly items: T[],
    readonly nextCursor: string | null,
    readonly total?: number,
  ) {}
}

const RAW = 'api:raw-response';
/** Opts a handler out of the envelope: browser redirects (Google sign-in) have no JSON body. */
export const RawResponse = () => SetMetadata(RAW, true);

/** Wraps every handler's return value in ApiSuccess. Errors are shaped by HttpErrorFilter. */
@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http' || this.reflector.getAllAndOverride<boolean>(RAW, [context.getHandler(), context.getClass()])) {
      return next.handle();
    }
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      map((value): ApiSuccess<unknown> => {
        const requestId = RequestContext.get()?.requestId;
        if (value instanceof Page) {
          return { success: true, statusCode: res.statusCode, data: value.items, meta: { nextCursor: value.nextCursor, total: value.total }, requestId };
        }
        return { success: true, statusCode: res.statusCode, data: value ?? null, requestId };
      }),
    );
  }
}

const MAX_DETAILS = 20;

/** Request validation with field-level details: 400 VALIDATION_ERROR. */
export function createValidationPipe() {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) => {
      const details = [...issues].slice(0, MAX_DETAILS).map((issue) => ({
        field: issue.path?.map((p) => (typeof p === 'object' ? String(p.key) : String(p))).join('.') || undefined,
        message: issue.message,
      }));
      return new AppError(400, ErrorCode.VALIDATION_ERROR, 'Some fields are invalid', details);
    },
  });
}
