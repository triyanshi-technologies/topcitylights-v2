import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Every `errorCode` the API returns. The frontend switches on these; never rename one.
 * Generic codes come from the HTTP status; domain codes are thrown by services.
 */
export const ErrorCode = {
  // generic, by status
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  IN_USE: 'IN_USE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  // auth (the first three come from @nestjs/authentication, upper-cased by HttpErrorFilter)
  MISSING_CREDENTIALS: 'MISSING_CREDENTIALS',
  MFA_REQUIRED: 'MFA_REQUIRED',
  EMAIL_UNVERIFIED: 'EMAIL_UNVERIFIED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  INVALID_TOKEN: 'INVALID_TOKEN',
  INVALID_MFA_CODE: 'INVALID_MFA_CODE',
  MFA_ALREADY_ENABLED: 'MFA_ALREADY_ENABLED',
  // roles & users
  ROLE_NOT_FOUND: 'ROLE_NOT_FOUND',
  ROLE_LOCKED: 'ROLE_LOCKED',
  ROLE_IN_USE: 'ROLE_IN_USE',
  UNKNOWN_PERMISSION: 'UNKNOWN_PERMISSION',
  LAST_ADMIN: 'LAST_ADMIN',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  CANNOT_DISABLE_SELF: 'CANNOT_DISABLE_SELF',
  INVITE_ALREADY_ACCEPTED: 'INVITE_ALREADY_ACCEPTED',
  INVALID_REFERENCE: 'INVALID_REFERENCE',
  // departments
  DEPARTMENT_NOT_FOUND: 'DEPARTMENT_NOT_FOUND',
  INVALID_PARENT: 'INVALID_PARENT',
  DEPARTMENT_IN_USE: 'DEPARTMENT_IN_USE',
  // profile & devices
  INVALID_CURRENT_PASSWORD: 'INVALID_CURRENT_PASSWORD',
  PASSWORD_NOT_SET: 'PASSWORD_NOT_SET',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  // settings
  LOOKUP_NOT_FOUND: 'LOOKUP_NOT_FOUND',
  // customers
  CUSTOMER_NOT_FOUND: 'CUSTOMER_NOT_FOUND',
  CONTACT_NOT_FOUND: 'CONTACT_NOT_FOUND',
  NOTE_NOT_FOUND: 'NOTE_NOT_FOUND',
  ALREADY_CLAIMED: 'ALREADY_CLAIMED',
  INVALID_STATUS: 'INVALID_STATUS',
  NEXT_NUMBER_TOO_LOW: 'NEXT_NUMBER_TOO_LOW',
  IMPORT_INVALID: 'IMPORT_INVALID',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  // products & Google Drive
  PRODUCT_NOT_FOUND: 'PRODUCT_NOT_FOUND',
  PRODUCT_IN_USE: 'PRODUCT_IN_USE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  DRIVE_NOT_CONNECTED: 'DRIVE_NOT_CONNECTED',
  DRIVE_ERROR: 'DRIVE_ERROR',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ErrorDetail {
  field?: string;
  message: string;
  /** CSV imports: the spreadsheet row (the header is row 1). */
  row?: number;
}

/** A domain error: the status, a stable code, and a message for people. */
export class AppError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly errorCode: ErrorCode,
    message: string,
    details?: ErrorDetail[],
  ) {
    super({ errorCode, message, details }, status);
  }
}

export const DEFAULT_CODE: Partial<Record<number, ErrorCode>> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.UNAUTHENTICATED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  413: ErrorCode.PAYLOAD_TOO_LARGE,
  429: ErrorCode.RATE_LIMITED,
};
