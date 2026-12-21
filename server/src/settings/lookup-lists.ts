import type { PrismaClient } from '../generated/prisma/client.js';
import type { LookupList } from '../generated/prisma/enums.js';

/** URL slug → list (`/lookups/business-type`). */
export const LOOKUP_SLUGS = {
  type: 'TYPE',
  source: 'SOURCE',
  grade: 'GRADE',
  'business-type': 'BUSINESS_TYPE',
  country: 'COUNTRY',
} as const satisfies Record<string, LookupList>;

export function listFromSlug(slug: string): LookupList | undefined {
  return Object.hasOwn(LOOKUP_SLUGS, slug)
    ? LOOKUP_SLUGS[slug as keyof typeof LOOKUP_SLUGS]
    : undefined;
}

/** ISO 3166-1 alpha-2: the 249 officially assigned codes. */
export const ISO_COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

const regionNames = new Intl.DisplayNames('en', { type: 'region' });
export const countryName = (code: string) => regionNames.of(code) ?? code;

/** Starting values. Admins rename, reorder, deactivate or delete them freely. */
const STARTER: Record<Exclude<LookupList, 'COUNTRY'>, string[]> = {
  TYPE: ['Lead', 'Prospect', 'Customer', 'Supplier'],
  SOURCE: ['Website', 'Referral', 'Exhibition', 'Cold call'],
  GRADE: ['A', 'B', 'C'],
  BUSINESS_TYPE: ['Retailer', 'Wholesaler', 'Distributor', 'Manufacturer'],
};

export function lookupSeedRows(): {
  list: LookupList;
  name: string;
  code: string | null;
  sortOrder: number;
}[] {
  return [
    ...Object.entries(STARTER).flatMap(([list, names]) =>
      names.map((name, i) => ({
        list: list as LookupList,
        name,
        code: null,
        sortOrder: i,
      })),
    ),
    ...ISO_COUNTRY_CODES.map((code) => ({
      list: 'COUNTRY' as const,
      name: countryName(code),
      code,
      sortOrder: 0,
    })),
  ];
}

/**
 * Fills each EMPTY list with its starting values. A list that already has values is left
 * alone, so re-running the seed never undoes an admin's renames or deletions.
 */
export async function seedLookups(prisma: PrismaClient): Promise<number> {
  const rows = lookupSeedRows();
  let added = 0;
  for (const list of new Set(rows.map((r) => r.list))) {
    if (await prisma.lookupValue.count({ where: { list } })) continue;
    added += (
      await prisma.lookupValue.createMany({
        data: rows.filter((r) => r.list === list),
      })
    ).count;
  }
  return added;
}
