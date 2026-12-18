import { countryName } from '../settings/lookup-lists.js';

export interface LocationView {
  status: 'PENDING' | 'RESOLVED' | 'UNKNOWN';
  countryCode: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
}

/** The `location` object every API response uses. */
export function locationView(
  r: {
    status: LocationView['status'];
    countryCode: string | null;
    region: string | null;
    city: string | null;
  } | null,
): LocationView {
  if (!r)
    return {
      status: 'UNKNOWN',
      countryCode: null,
      country: null,
      region: null,
      city: null,
    };
  return {
    status: r.status,
    countryCode: r.countryCode,
    country: r.countryCode ? countryName(r.countryCode) : null,
    region: r.region,
    city: r.city,
  };
}
