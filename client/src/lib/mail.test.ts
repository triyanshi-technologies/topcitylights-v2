import { describe, expect, it } from 'vitest'
import { accountsOf, dayGroup, inMailboxes, messagesWith, pageNumbers, parseAddresses, readMailQuery, replyFields, selectMessages, type Message } from './mail'
import { SAMPLE_ACCOUNTS } from './mail-sample'

const mine = new Set(['sales@topcity.example'])
const msg = (over: Partial<Message>): Message => ({
  id: '1', folder: 'inbox', accountId: 'sales', from: { name: 'Ann', email: 'ann@x.example' }, to: [{ name: '', email: 'sales@topcity.example' }],
  cc: [], bcc: [], subject: 'Hello', body: 'Text', date: '2026-01-01T00:00:00.000Z', unread: false, starred: false, labels: [], attachments: [], ...over,
})
const query = (s: string, others = true) => readMailQuery(new URLSearchParams(s), others)
const ids = (list: Message[], s: string) => selectMessages(list, query(s), mine).map((m) => m.id)

it('without mail.read_others the URL cannot open another mailbox', () => {
  expect(query('owner=li').owner).toBe('li')
  expect(query('owner=all').owner).toBeUndefined()
  for (const s of ['owner=li', 'owner=all', 'owner=li&account=liwei']) {
    const visible = inMailboxes([msg({ accountId: 'liwei' })], accountsOf(SAMPLE_ACCOUNTS, query(s, false)))
    expect(visible).toEqual([])
  }
})

describe('selectMessages', () => {
  const list = [
    msg({ id: 'a', date: '2026-01-01T00:00:00.000Z', unread: true, labels: ['x'], attachments: [{ name: 'Quote.pdf', size: 1, url: '' }] }),
    msg({ id: 'b', date: '2026-01-03T00:00:00.000Z', subject: 'Zebra' }),
    msg({ id: 'c', date: '2026-01-02T00:00:00.000Z', folder: 'trash', unread: true, starred: true, labels: ['x'] }),
    msg({ id: 'd', date: '2026-01-04T00:00:00.000Z', folder: 'orders', starred: true }),
  ]
  it('reads folders and cross-folder views, which leave the trash out', () => {
    expect(ids(list, '')).toEqual(['b', 'a'])
    expect(ids(list, 'folder=orders')).toEqual(['d'])
    expect(ids(list, 'folder=unread')).toEqual(['a'])
    expect(ids(list, 'folder=starred')).toEqual(['d'])
    expect(ids(list, 'folder=label:x')).toEqual(['a'])
    expect(ids(list, 'folder=all')).toEqual(['d', 'b', 'a'])
  })
  it('searches attachment names, filters and sorts', () => {
    expect(ids(list, 'q=quote')).toEqual(['a'])
    expect(ids(list, 'files=1')).toEqual(['a'])
    expect(ids(list, 'dir=asc')).toEqual(['a', 'b'])
    expect(ids(list, 'sort=subject&dir=desc')).toEqual(['b', 'a'])
  })
})

it('finds mail with a customer contact, in any letter case, outside the trash', () => {
  const list = [msg({ id: 'in' }), msg({ id: 'bin', folder: 'trash' }), msg({ id: 'other', from: { name: '', email: 'z@x.example' } }), msg({ id: 'cc', date: '2026-02-01T00:00:00.000Z', from: { name: '', email: 'z@x.example' }, cc: [{ name: '', email: 'Ann@X.example' }] })]
  expect(messagesWith(list, ['ANN@x.example']).map((m) => m.id)).toEqual(['cc', 'in'])
  expect(messagesWith(list, [])).toEqual([])
})

it('groups by local day', () => {
  const now = new Date(2026, 0, 10, 9)
  const group = (d: number, h: number) => dayGroup(new Date(2026, 0, d, h).toISOString(), now)
  expect([group(10, 12), group(10, 0), group(9, 23), group(3, 0), group(2, 23)]).toEqual(['scheduled', 'today', 'yesterday', 'week', 'older'])
})

it('pageNumbers leaves gaps', () => {
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3])
  expect(pageNumbers(5, 12)).toEqual([1, 'gap', 4, 5, 6, 'gap', 12])
  expect(pageNumbers(1, 0)).toEqual([])
})

it('parses names and bare addresses', () => {
  expect(parseAddresses('"Ann B" <ann@x.example>; bob@x.example, ')).toEqual([
    { name: 'Ann B', email: 'ann@x.example' },
    { name: '', email: 'bob@x.example' },
  ])
})

describe('replyFields', () => {
  const bob = { name: 'Bob', email: 'bob@x.example' }
  const m = msg({ cc: [bob, { name: '', email: 'ann@x.example' }] })
  it('reply all leaves out ourselves and duplicates', () => {
    expect(replyFields(m, 'replyAll', mine)).toEqual({ to: [m.from], cc: [bob], subject: 'Re: Hello' })
  })
  it('keeps one prefix, and answers our own mail to its recipients', () => {
    const sent = msg({ from: m.to[0], to: [bob], subject: 'Re: Hello' })
    expect(replyFields(sent, 'reply', mine)).toEqual({ to: [bob], cc: [], subject: 'Re: Hello' })
    expect(replyFields(sent, 'forward', mine)).toEqual({ to: [], cc: [], subject: 'Fwd: Re: Hello' })
  })
})
