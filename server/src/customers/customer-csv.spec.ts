import { describe, expect, it } from 'vitest';
import { buildImport, parseCsv, type ImportRefs } from './customer-csv.js';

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
