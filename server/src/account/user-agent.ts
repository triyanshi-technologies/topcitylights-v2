export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown';
export interface DeviceInfo {
  browser: string | null;
  os: string | null;
  deviceType: DeviceType;
}

// Order matters: Edge, Opera and Samsung Internet also say "Chrome"; Chrome also says "Safari".
const BROWSERS: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
  [/(?:CriOS|Chrome)\/(\d+)/, 'Chrome'],
  [/(?:FxiOS|Firefox)\/(\d+)/, 'Firefox'],
  [/Version\/(\d+).*Safari\//, 'Safari'],
];

// Browsers freeze "Windows NT 10.0" (Windows 10 and 11) and "Mac OS X 10_15_7", so no versions there.
// Order matters: iOS says "like Mac OS X", Android says "Linux".
const SYSTEMS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/iPad.*? OS (\d+)_/, (m) => `iPadOS ${m[1]}`],
  [/iPhone OS (\d+)_/, (m) => `iOS ${m[1]}`],
  [/Android (\d+)/, (m) => `Android ${m[1]}`],
  [/Windows NT/, () => 'Windows'],
  [/CrOS/, () => 'ChromeOS'],
  [/Mac OS X/, () => 'macOS'],
  [/Linux/, () => 'Linux'],
];

/**
 * "Chrome 131" on "Windows", for login history and device lists. Best effort: the raw
 * user-agent is stored next to it. Known limit: covers the major browsers; use a UA library
 * (or client hints) if exact versions or rare browsers ever matter.
 */
export function parseUserAgent(ua: string | null | undefined): DeviceInfo {
  if (!ua) return { browser: null, os: null, deviceType: 'unknown' };
  let browser: string | null = null;
  for (const [re, name] of BROWSERS) {
    const m = ua.match(re);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  let os: string | null = null;
  for (const [re, label] of SYSTEMS) {
    const m = ua.match(re);
    if (m) {
      os = label(m);
      break;
    }
  }
  return { browser, os, deviceType: deviceTypeOf(ua, os) };
}

function deviceTypeOf(ua: string, os: string | null): DeviceType {
  if (/bot|crawl|spider|slurp|curl|wget|python-requests|httpclient/i.test(ua))
    return 'bot';
  if (/iPad|Tablet/i.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)))
    return 'tablet';
  if (/Mobi|iPhone/.test(ua)) return 'mobile';
  return os ? 'desktop' : 'unknown';
}
