import { expect, it } from 'vitest'
import { SAMPLE_ACCOUNTS, SAMPLE_FOLDERS, SAMPLE_LABELS, SAMPLE_OWNERS, sampleMessages } from './mail-sample'
import { ME, mailboxesFor, SYSTEM_FOLDERS } from './mail'

interface Seed {
  TEAM: { name: string; email: string }[]
  PRODUCTS: { sku: string }[]
  CUSTOMERS: { name: string; rep: string; created: string; steps: { contact?: { name: string; email: string }; products?: string[]; owner?: string }[] }[]
}
// Through a variable, so `tsc` doesn't compile the server's files with the client.
const path = new URL('../../../server/src/seed-demo-data.ts', import.meta.url).href
const { TEAM, PRODUCTS, CUSTOMERS } = (await import(/* @vite-ignore */ path)) as Seed

const messages = sampleMessages()

it('the mailboxes are the team of the demo data', () => {
  for (const owner of SAMPLE_OWNERS) {
    const { email } = SAMPLE_ACCOUNTS.find((a) => a.ownerId === owner.id)!
    expect(TEAM.find((t) => t.email === email)?.name).toBe(owner.name)
  }
  expect(SAMPLE_OWNERS).toHaveLength(TEAM.length)
})

it('all mail is with a demo contact, in the mailbox of its salesperson, about products they have', () => {
  const ours = new Set(SAMPLE_ACCOUNTS.map((a) => a.email))
  const written = new Set<string>()
  for (const m of messages) {
    const account = SAMPLE_ACCOUNTS.find((a) => a.id === m.accountId)!
    for (const p of [m.from, ...m.to, ...m.bcc].filter((a) => !ours.has(a.email))) {
      const customer = CUSTOMERS.find((c) => c.steps.some((s) => s.contact?.email === p.email && s.contact.name === p.name))
      expect(customer, `${p.name} <${p.email}>`).toBeDefined()
      written.add(customer!.name)
      // An enquiry comes in on the day the customer is entered, never earlier.
      expect(+new Date(m.date), m.subject).toBeGreaterThanOrEqual(+new Date(`${customer!.created.slice(0, 10)}T00:00+08:00`))
      const reps = [customer!.rep, ...customer!.steps.flatMap((s) => s.owner ?? [])]
      if (account.ownerId !== 'me') expect(reps, m.subject).toContain(SAMPLE_OWNERS.find((o) => o.id === account.ownerId)!.name)
      const linked = customer!.steps.flatMap((s) => s.products ?? [])
      const text = [m.subject, m.body, ...m.attachments.map((a) => decodeURIComponent(a.url))].join('\n')
      for (const [sku] of text.matchAll(/\b(?:[XR]\d{3,4}|T127|LM-053|C62\d|A90\d-[\dA-Z]+(?:-[\dA-Z]+)?)\b/g)) {
        expect(PRODUCTS.map((x) => x.sku), m.subject).toContain(sku)
        expect(linked, `${customer!.name}: ${m.subject}`).toContain(sku)
      }
    }
  }
  expect(CUSTOMERS.map((c) => c.name).filter((n) => !written.has(n))).toEqual([])
})

it('a salesperson owns their mailbox next to the shared ones, and writes from it first', () => {
  const own = (email: string) => mailboxesFor(SAMPLE_ACCOUNTS, email).filter((a) => a.ownerId === ME).map((a) => a.id)
  expect(own('li.wei@topcitylights.com')).toEqual(['liwei', 'info', 'sales'])
  expect(own('someone.else@topcitylights.com')).toEqual(['info', 'sales'])
})

it('is well formed', () => {
  expect(new Set(messages.map((m) => m.id)).size).toBe(messages.length)
  const folders = [...SYSTEM_FOLDERS, ...SAMPLE_FOLDERS.map((f) => f.id)] as string[]
  for (const m of messages) {
    expect(folders).toContain(m.folder)
    for (const l of m.labels) expect(SAMPLE_LABELS.map((x) => x.id)).toContain(l)
  }
})
