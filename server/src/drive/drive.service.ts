import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { connectFailureReason, DriveClient, DriveGrantRevoked, DriveHttpError } from './drive.client.js';
import { seal, signState, unseal, verifyState } from './drive-crypto.js';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SCOPES = `openid email ${DRIVE_SCOPE}`;
const FOLDER = 'TopCity CRM Products';

/** A Shared Drive id, or a link to one (https://drive.google.com/drive/folders/<id>, /drive/u/1/folders/<id>). */
export function sharedDriveIdOf(input: string): string | null {
  const s = input.trim();
  const fromUrl = /\/folders\/([\w-]+)/.exec(s)?.[1];
  const id = fromUrl ?? s;
  return /^[\w-]{10,100}$/.test(id) ? id : null;
}

const notConnected = (message = 'Google Drive is not connected. An admin can connect it in Settings.') =>
  new AppError(409, ErrorCode.DRIVE_NOT_CONNECTED, message);

const noSharedDrive = () =>
  new AppError(400, ErrorCode.INVALID_REFERENCE, 'Not a Shared Drive the connected account can add files to', [
    { field: 'sharedDrive', message: 'Add the connected Google account to the Shared Drive as a Content manager' },
  ]);

/**
 * The company's one Google Drive, where product images are stored.
 * Without GOOGLE_CLIENT_ID every method answers 404, like Google sign-in.
 */
@Injectable()
export class DriveService {
  private readonly logger = new Logger(DriveService.name);
  private readonly key: string;
  /** Known limit: per-instance cache; each API instance refreshes its own token, which Google allows. */
  private cached?: { secret: string; token: string; until: number };

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly client: DriveClient,
  ) {
    this.key = config.get('ENCRYPTION_KEY', { infer: true });
  }

  private get redirectUri() {
    return `${this.config.get('APP_URL', { infer: true })}/settings/drive/callback`;
  }

  private ensureEnabled() {
    if (!this.config.get('GOOGLE_CLIENT_ID', { infer: true }))
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Google is not configured on this server');
  }

  async status() {
    this.ensureEnabled();
    const row = await this.prisma.base.driveConnection.findUnique({
      where: { id: 1 },
      select: {
        email: true,
        sharedDriveId: true,
        createdAt: true,
        connectedBy: { select: { id: true, name: true } },
      },
    });
    return row
      ? {
          connected: true,
          email: row.email,
          connectedAt: row.createdAt,
          connectedBy: row.connectedBy,
          storage: row.sharedDriveId
            ? { type: 'shared_drive' as const, sharedDriveId: row.sharedDriveId }
            : { type: 'my_drive' as const },
        }
      : { connected: false };
  }

  /** Google's consent page. `prompt=consent` makes Google return a refresh token every time. */
  connectUrl(userId: string) {
    this.ensureEnabled();
    const q = new URLSearchParams({
      client_id: this.config.get('GOOGLE_CLIENT_ID', { infer: true })!,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'false',
      state: signState(this.key, userId),
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` };
  }

  /** The OAuth callback. Returns where to send the browser; never throws past the state check. */
  async connect(userId: string, q: { code?: string; state?: string; error?: string }): Promise<string> {
    this.ensureEnabled();
    const back = (result: string) => `${this.config.get('WEB_ORIGIN', { infer: true })}/settings/drive?${result}`;
    if (!q.state || !verifyState(this.key, q.state, userId)) return back('error=state');
    if (q.error || !q.code) return back('error=denied');
    try {
      const t = await this.client.exchangeCode(q.code, this.redirectUri);
      // Google's consent screen lets the user untick Drive and still continue.
      if (t.scope && !t.scope.split(' ').includes(DRIVE_SCOPE)) return back('error=drive&reason=scope');
      if (!t.refreshToken || !t.email) return back('error=drive&reason=incomplete');
      const { id: folderId } = await this.client.createFolder(t.accessToken, FOLDER);
      // A (re)connect starts in My Drive: the new account may not be a member of the Shared Drive.
      const data = {
        email: t.email,
        secret: seal(this.key, t.refreshToken),
        folderId,
        sharedDriveId: null,
        connectedById: userId,
      };
      await this.prisma.db.driveConnection.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      this.cached = undefined;
      return back('connected=1');
    } catch (e) {
      const reason = connectFailureReason(e);
      this.logger.error(`Drive connect failed (${reason}): ${String(e)}`);
      return back(`error=drive&reason=${reason}`);
    }
  }

  /**
   * Where new images go: a Shared Drive (`sharedDrive` = its id or link), or back to My Drive (null).
   * The connected account must be a Content manager (or above) of the Shared Drive. A products folder is
   * created there, which proves the access. Images already stored stay where they are and keep working.
   */
  async setStorage(sharedDrive: string | null) {
    const { token } = await this.access();
    const target = sharedDrive === null ? null : sharedDriveIdOf(sharedDrive);
    if (sharedDrive !== null && !target)
      throw new AppError(400, ErrorCode.VALIDATION_ERROR, 'Some fields are invalid', [
        { field: 'sharedDrive', message: 'Paste the Shared Drive link or its id' },
      ]);
    let folder: { id: string; driveId?: string };
    try {
      folder = await this.client.createFolder(token, FOLDER, target ?? undefined);
    } catch (e) {
      if (target && e instanceof DriveHttpError && [403, 404].includes(e.googleStatus)) throw noSharedDrive();
      throw e;
    }
    if (target && folder.driveId !== target) {
      // The id was a folder in someone's My Drive, or a folder inside a Shared Drive: not a Shared Drive.
      await this.remove(folder.id);
      throw noSharedDrive();
    }
    await this.prisma.db.driveConnection.update({
      where: { id: 1 },
      data: { folderId: folder.id, sharedDriveId: target },
    });
    return this.status();
  }

  /** Files stay in Drive: connecting the same account again makes them reachable. */
  async disconnect() {
    this.ensureEnabled();
    const row = await this.prisma.base.driveConnection.findUnique({ where: { id: 1 } });
    if (!row) return { connected: false };
    await this.prisma.db.driveConnection.delete({ where: { id: 1 } });
    this.cached = undefined;
    try {
      await this.client.revoke(unseal(this.key, row.secret));
    } catch (e) {
      this.logger.warn(`Drive revoke failed (the grant stays in the Google account): ${String(e)}`);
    }
    return { connected: false };
  }

  async upload(name: string, mime: string, data: Buffer): Promise<string> {
    const { token, folderId } = await this.access();
    return this.client.upload(token, folderId, name, mime, data);
  }

  async download(fileId: string): Promise<Response> {
    const { token } = await this.access();
    return this.client.download(token, fileId);
  }

  /** Best effort: a file left behind costs Drive space, not correctness. */
  async remove(fileId: string): Promise<void> {
    try {
      const { token } = await this.access();
      await this.client.remove(token, fileId);
    } catch (e) {
      this.logger.warn(`Drive file ${fileId} not deleted: ${String(e)}`);
    }
  }

  /** A valid access token for the connected account, refreshed a minute before it expires. */
  private async access(): Promise<{ token: string; folderId: string }> {
    this.ensureEnabled();
    const row = await this.prisma.base.driveConnection.findUnique({
      where: { id: 1 },
      select: { secret: true, folderId: true },
    });
    if (!row) throw notConnected();
    const c = this.cached;
    if (c && c.secret === row.secret && c.until > Date.now()) return { token: c.token, folderId: row.folderId };
    try {
      const t = await this.client.refresh(unseal(this.key, row.secret));
      this.cached = { secret: row.secret, token: t.accessToken, until: Date.now() + (t.expiresIn - 60) * 1000 };
      return { token: t.accessToken, folderId: row.folderId };
    } catch (e) {
      if (e instanceof DriveGrantRevoked)
        throw notConnected('Google Drive access was revoked. An admin must connect it again in Settings.');
      throw e;
    }
  }
}
