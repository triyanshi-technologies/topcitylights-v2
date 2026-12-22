import { describe, expect, it } from 'vitest';
import {
  connectFailureReason,
  DriveGrantRevoked,
  DriveHttpError,
  googleReasonOf,
} from './drive.client.js';

const httpError = (status: number, body: object) => {
  const e = new DriveHttpError(status);
  e.googleReason = googleReasonOf(JSON.stringify(body));
  return e;
};

describe('Drive connect failures', () => {
  it('reads the reason from both Google error formats', () => {
    expect(
      googleReasonOf(
        JSON.stringify({
          error: { errors: [{ reason: 'accessNotConfigured' }] },
        }),
      ),
    ).toBe('accessNotConfigured');
    expect(
      googleReasonOf(
        JSON.stringify({
          error: { details: [{}, { reason: 'SERVICE_DISABLED' }] },
        }),
      ),
    ).toBe('SERVICE_DISABLED');
    expect(googleReasonOf('not json')).toBeUndefined();
  });

  it('turns them into codes the web app explains', () => {
    expect(
      connectFailureReason(
        httpError(403, {
          error: { errors: [{ reason: 'accessNotConfigured' }] },
        }),
      ),
    ).toBe('api_disabled');
    expect(
      connectFailureReason(
        httpError(403, {
          error: {
            status: 'PERMISSION_DENIED',
            details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }],
          },
        }),
      ),
    ).toBe('scope');
    expect(connectFailureReason(httpError(500, {}))).toBe('google');
    expect(connectFailureReason(new DriveGrantRevoked())).toBe('code');
    expect(connectFailureReason(new Error('boom'))).toBe('unknown');
  });
});
