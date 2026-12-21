import { describe, expect, it } from 'vitest';
import {
  buildImport,
  csvCell,
  csvLine,
  EXPORT_HEADER,
  parseCsv,
  type ImportRefs,
} from './customer-csv.js';

const refs: ImportRefs = {
  lookups: {
    TYPE: new Map([
      ['lead', 't-lead'],
      ['prospect', 't-prospect'],
    ]),
    SOURCE: new Map([['website', 's-web']]),
    GRADE: new Map(),
    BUSINESS_TYPE: new Map(),
  },
  countries: new Map([
    ['in', 'IN'],
    ['india', 'IN'],
  ]),
  users: new Map([
    ['me@x.test', 'u-me'],
    ['other@x.test', 'u-other'],
  ]),
  importerId: 'u-me',
  canAssign: false,
  defaultTypeId: 't-lead',
};
const csv = (s: string) => parseCsv(Buffer.from(s));

describe('parseCsv', () => {
  it('strips a BOM, normalizes headers, keeps quoted commas and line breaks', () => {
    const { headers, records } = csv(
      '\uFEFFName, Contact Person-Email ,Notes\r\n"Acme, Ltd",a@b.test,"line 1\nline 2"\r\n',
    );
    expect(headers).toEqual(['name', 'contact_person_email', 'notes']);
    expect(records).toEqual([
      {
        name: 'Acme, Ltd',
        contact_person_email: 'a@b.test',
        notes: 'line 1\nline 2',
      },
    ]);
  });
});

describe('buildImport', () => {
  it('maps aliases and names to ids, defaults the type, creates the primary contact', () => {
    const { records } = csv(
      'Company,Province,Country,Status,Source,Contact Person Name,Contact Person Email\n' +
        '"Acme, Ltd",Gujarat,india,prospect,Website,Asha,ASHA@acme.test\n' +
        'Beta,,,,,,\n',
    );
    const { rows, errors } = buildImport(records, refs);
    expect(errors).toEqual([]);
    expect(rows[0]).toEqual({
      customer: expect.objectContaining({
        name: 'Acme, Ltd',
        state: 'Gujarat',
        countryCode: 'IN',
        typeId: 't-prospect',
        sourceId: 's-web',
        ownerId: 'u-me',
      }),
      contact: { name: 'Asha', email: 'asha@acme.test', phone: null },
    });
    expect(rows[1]).toEqual({
      customer: expect.objectContaining({
        name: 'Beta',
        typeId: 't-lead',
        countryCode: null,
        sourceId: null,
      }),
      contact: null,
    });
  });

  it('name wins over company; company fills an empty name', () => {
    const { rows } = buildImport(
      csv('name,company\nPerson,Firm\n,Only Firm\n').records,
      refs,
    );
    expect(rows.map((r) => r.customer.name)).toEqual(['Person', 'Only Firm']);
  });

  it('reports every problem with its spreadsheet row and column, and keeps only clean rows', () => {
    const { records } = csv(
      'name,email,type,country,owner_email,contact_email\n' +
        'Ok,,,,,\n' +
        ',bad,Nope,Atlantis,other@x.test,x@y.test\n',
    );
    const { rows, errors } = buildImport(records, refs);
    expect(rows).toHaveLength(1);
    expect(errors.map((e) => `${e.row}:${e.field}`)).toEqual([
      '3:name',
      '3:email',
      '3:type',
      '3:country',
      '3:owner_email',
      '3:contact_name',
    ]);
  });

  it("owner_email may name someone else with customer.transfer_pool; the export's injection guard is undone", () => {
    const { rows, errors } = buildImport(
      csv("name,owner_email\n'=SUM(1),other@x.test\n").records,
      { ...refs, canAssign: true },
    );
    expect(errors).toEqual([]);
    expect(rows[0]!.customer).toMatchObject({
      name: '=SUM(1)',
      ownerId: 'u-other',
    });
  });
});

describe('csvCell', () => {
  it('guards formulas (CSV injection) and quotes per RFC 4180', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+91 98765')).toBe("'+91 98765");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe('');
    expect(csvLine(['a', null, 'b'])).toBe('a,,b\r\n');
  });

  it('an exported file re-imports to the same values', () => {
    const line = csvLine(['CUST-0001', '=HYPERLINK("x")', '+91 1', 'a, b']);
    const { records } = parseCsv(
      Buffer.from(csvLine(['code', 'name', 'phone', 'notes']) + line),
    );
    expect(records[0]).toEqual({
      code: 'CUST-0001',
      name: '\'=HYPERLINK("x")',
      phone: "'+91 1",
      notes: 'a, b',
    });
    expect(buildImport(records, refs).rows[0]!.customer).toMatchObject({
      name: '=HYPERLINK("x")',
      phone: '+91 1',
      notes: 'a, b',
    });
  });

  it('the export header is the import columns plus code, owner and creation time', () => {
    expect(EXPORT_HEADER[0]).toBe('code');
    expect(EXPORT_HEADER).toContain('owner_email');
    expect(EXPORT_HEADER.at(-1)).toBe('created_at');
  });
});
