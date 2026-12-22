import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Env } from '../config/env.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true';
/** Every files call: without it Drive answers 404 for anything in a Shared Drive. */
const ALL_DRIVES = 'supportsAllDrives=true';
const TIMEOUT = 30_000;

/** The grant was revoked or expired: an admin must connect Drive again. */
export class DriveGrantRevoked extends Error {}

/** Google refused a Drive call. `googleStatus` lets callers tell "no access" (403/404) from an outage. */
export class DriveHttpError extends AppError {
  /** Google's own reason, e.g. accessNotConfigured (Drive API off) or insufficientPermissions. */
  googleReason?: string;
  constructor(readonly googleStatus: number) {
    super(502, ErrorCode.DRIVE_ERROR, 'Google Drive did not accept the request. Try again later.');
  }
}

export interface GoogleTokens {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
  email?: string;
  /** Space-separated scopes Google granted: the user may untick Drive on the consent screen. */
  scope?: string;
}

/**
 * Every call to Google (OAuth + Drive v3), over plain fetch: no SDK for a handful of endpoints.
 * Tests stub these methods on the prototype, so nothing here is reached from a test.
 */
@Injectable()
export class DriveClient {
  private readonly logger = new Logger(DriveClient.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** The authorization code from the callback → tokens, and the account's email from the id_token. */
  async exchangeCode(code: string, redirectUri: string): Promise<GoogleTokens> {
    return this.token({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
  }

  async refresh(refreshToken: string): Promise<GoogleTokens> {
    return this.token({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  async revoke(token: string): Promise<void> {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
  }

  /** In My Drive's root, or in `parentId` (a Shared Drive's id is also its root folder's id). */
  async createFolder(accessToken: string, name: string, parentId?: string): Promise<{ id: string; driveId?: string }> {
    const res = await this.call(`${FILES_URL}?fields=id,driveId&${ALL_DRIVES}`, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId && { parents: [parentId] }),
      }),
    });
    return (await res.json()) as { id: string; driveId?: string };
  }

  /** A multipart/related upload (metadata + bytes in one request): fine up to Drive's 5 MB limit for it. */
  async upload(accessToken: string, folderId: string, name: string, mime: string, data: Buffer): Promise<string> {
    const b = `topcity-${randomUUID()}`;
    const meta = JSON.stringify({ name, parents: [folderId] });
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`),
      data,
      Buffer.from(`\r\n--${b}--`),
    ]);
    const res = await this.call(UPLOAD_URL, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${b}` },
      body,
    });
    return ((await res.json()) as { id: string }).id;
  }

  /** The file's bytes, as a response to stream on. */
  download(accessToken: string, fileId: string): Promise<Response> {
    return this.call(`${FILES_URL}/${encodeURIComponent(fileId)}?alt=media&${ALL_DRIVES}`, accessToken);
  }

  /**
   * Moves the file to Drive's trash (emptied after 30 days). Trash, not delete: in a Shared Drive only
   * managers may delete, while a Content manager may trash. Already gone counts as removed.
   */
  async remove(accessToken: string, fileId: string): Promise<void> {
    await this.call(
      `${FILES_URL}/${encodeURIComponent(fileId)}?fields=id&${ALL_DRIVES}`,
      accessToken,
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) },
      [404],
    );
  }

  private async token(params: Record<string, string>): Promise<GoogleTokens> {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.get('GOOGLE_CLIENT_ID', { infer: true })!,
        client_secret: this.config.get('GOOGLE_CLIENT_SECRET', { infer: true })!,
        ...params,
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.error === 'invalid_grant') throw new DriveGrantRevoked();
    if (!res.ok) throw this.failed(`token ${res.status} ${String(body.error)}`);
    return {
      accessToken: String(body.access_token),
      expiresIn: Number(body.expires_in) || 3600,
      refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : undefined,
      email: typeof body.id_token === 'string' ? emailOf(body.id_token) : undefined,
      scope: typeof body.scope === 'string' ? body.scope : undefined,
    };
  }

  private async call(url: string, accessToken: string, init: RequestInit = {}, okAlso: number[] = []) {
    const res = await fetch(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok && !okAlso.includes(res.status)) {
      const text = await res.text().catch(() => '');
      this.logger.error(`Google Drive: ${init.method ?? 'GET'} ${url.split('?')[0]} ${res.status} ${text.slice(0, 300)}`);
      const err = new DriveHttpError(res.status);
      err.googleReason = googleReasonOf(text);
      throw err;
    }
    return res;
  }

  private failed(detail: string) {
    this.logger.error(`Google Drive: ${detail}`);
    return new AppError(502, ErrorCode.DRIVE_ERROR, 'Google Drive did not accept the request. Try again later.');
  }
}

/**
 * The id_token comes straight from Google's token endpoint over TLS, in answer to our client secret,
 * so its payload is read without checking the signature (as OpenID Connect Core §3.1.3.7 allows).
 */
export function emailOf(idToken: string): string | undefined {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString()) as { email?: unknown };
    return typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

/** The reason in a Google API error body: `error.errors[0].reason`, else `error.details[].reason`, else `error.status`. */
export function googleReasonOf(text: string): string | undefined {
  try {
    const e = (JSON.parse(text) as { error?: { errors?: { reason?: string }[]; details?: { reason?: string }[]; status?: string } }).error;
    return e?.errors?.[0]?.reason ?? e?.details?.find((d) => d.reason)?.reason ?? e?.status;
  } catch {
    return undefined;
  }
}

/** Why connecting Drive failed, as a short code for the web app (never a secret or a raw message). */
export function connectFailureReason(e: unknown): 'code' | 'api_disabled' | 'scope' | 'google' | 'unknown' {
  if (e instanceof DriveGrantRevoked) return 'code';
  if (e instanceof DriveHttpError) {
    if (e.googleReason === 'accessNotConfigured' || e.googleReason === 'SERVICE_DISABLED') return 'api_disabled';
    if (e.googleReason === 'insufficientPermissions' || e.googleReason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') return 'scope';
    return 'google';
  }
  return 'unknown';
}
