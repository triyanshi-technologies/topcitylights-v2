import type { ExecutionContext } from '@nestjs/common';
import { ipKey, RateLimitGuard } from './rate-limit.guard.js';

class Ctrl {}
function login() {}
function reset() {}

describe('RateLimitGuard', () => {
  const setHeader = vi.fn();
  let guard: RateLimitGuard;
  const hit = (ip: string, email?: unknown, handler = login) =>
    guard.canActivate({
      getClass: () => Ctrl,
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({ ip, body: email === undefined ? undefined : { email } }),
        getResponse: () => ({ setHeader }),
      }),
    } as unknown as ExecutionContext);
  const times = (n: number, f: (i: number) => void) => Array.from({ length: n }, (_, i) => f(i));

  beforeEach(() => {
    vi.useFakeTimers();
    guard = new RateLimitGuard();
  });
  afterEach(() => void vi.useRealTimers());

  it('refuses the 11th request of an IP with 429, and accepts it a minute later', () => {
    times(10, () => hit('1.2.3.4'));
    expect(() => hit('1.2.3.4')).toThrow(expect.objectContaining({ status: 429 }));
    expect(setHeader).toHaveBeenCalledWith('Retry-After', 60);
    expect(hit('5.6.7.8')).toBe(true);
    expect(hit('1.2.3.4', undefined, reset)).toBe(true);
    vi.advanceTimersByTime(60_001);
    expect(hit('1.2.3.4')).toBe(true);
  });

  it('counts an email across IPs, ignoring case and spaces', () => {
    times(10, (i) => hit(`10.0.0.${i}`, 'a@b.com'));
    expect(() => hit('10.0.1.1', ' A@B.com ')).toThrow();
    expect(hit('10.0.1.2', { not: 'a string' })).toBe(true);
  });

  it('groups IPv6 by /64 and unwraps mapped IPv4', () => {
    expect(ipKey('2001:db8::1')).toBe(ipKey('2001:0db8:0:0:ffff::2'));
    expect(ipKey('2001:db8:0:1::1')).not.toBe(ipKey('2001:db8::1'));
    expect(ipKey('::ffff:1.2.3.4')).toBe('1.2.3.4');
  });
});
