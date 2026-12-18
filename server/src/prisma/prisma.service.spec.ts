import { describe, expect, it } from 'vitest';
import { RequestContext } from '../common/request-context.js';
import { auditSettings } from './prisma.service.js';

describe('auditSettings', () => {
  it('carries the signed-in actor and the request metadata', () => {
    const sql = RequestContext.run({ requestId: 'r1', ip: '10.0.0.1', userAgent: 'ua' }, () => auditSettings('u1'));
    expect(sql.values).toEqual(['u1', 'r1', '10.0.0.1', 'ua']);
  });

  it('falls back to the request actor (public routes acting for a user)', () => {
    const sql = RequestContext.run({ requestId: 'r2' }, () => {
      RequestContext.setActor('u2');
      return auditSettings(undefined);
    });
    expect(sql.values).toEqual(['u2', 'r2', '', '']);
  });

  it('sends empty strings outside a request, which the trigger logs as SYSTEM', () => {
    expect(auditSettings(undefined).values).toEqual(['', '', '', '']);
  });
});
