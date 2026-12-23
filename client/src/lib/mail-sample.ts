import type { Account, Address, Folder, Label, Message, Template } from './mail'

/** Made-up mail (reserved example domains) shown until the server has a mail API. */

export const SAMPLE_OWNERS = [
  { id: 'li', name: 'Li Wei' },
  { id: 'chen', name: 'Chen Jie' },
]
export const SAMPLE_ACCOUNTS: Account[] = [
  { id: 'sales', email: 'sales@topcity.example', ownerId: 'me' },
  { id: 'info', email: 'info@topcity.example', ownerId: 'me' },
  { id: 'liwei', email: 'li.wei@topcity.example', ownerId: 'li' },
  { id: 'chenjie', email: 'chen.jie@topcity.example', ownerId: 'chen' },
]
export const SAMPLE_FOLDERS: Folder[] = [
  { id: 'orders', name: 'Orders' },
  { id: 'fairs', name: 'Trade fairs' },
]
export const SAMPLE_LABELS: Label[] = [
  { id: 'urgent', name: 'Urgent' },
  { id: 'quote', name: 'Quotation' },
  { id: 'paid', name: 'Payment' },
]
export const SAMPLE_SIGNATURE = 'TopCity Lighting\nsales@topcity.example'
export const SAMPLE_TEMPLATES: Template[] = [
  { id: 'intro', name: 'Introduction', body: 'Hello,\n\nThank you for your interest in our LED lighting. Please find our catalog attached, and let me know which products suit your market.' },
  { id: 'quote', name: 'Quotation', body: 'Hello,\n\nPlease find our quotation attached. Prices are valid for 30 days, and production takes 25 days after the deposit.' },
  { id: 'follow', name: 'Follow-up', body: 'Hello,\n\nI wanted to check whether you had time to review our last message. I am happy to answer any questions.' },
]

const PEOPLE: Address[] = [
  { name: 'Maria Lopez', email: 'maria@autoparts.example' },
  { name: 'John Carter', email: 'john@offroad.example' },
  { name: 'Anna Schmidt', email: 'anna@lichtwerk.example' },
  { name: 'Rahul Mehta', email: 'rahul@brightcars.example' },
  { name: 'Sofia Rossi', email: 'sofia@motorluce.example' },
  { name: 'Omar Haddad', email: 'omar@gulfauto.example' },
]
const TOPICS: [subject: string, body: string, file?: string][] = [
  ['Quotation for LED headlight bulbs', 'Please send your best price for 2,000 pairs of H7 LED bulbs, delivered to Valencia.\n\nWe need E-mark certification and retail boxes with our logo.', 'bulb-specification.txt'],
  ['Sample order: off-road light bars', 'We would like to order 10 samples of the 20 inch light bar before placing a full order.\n\nCan you ship them this week?'],
  ['Question about CANbus compatibility', 'Do your T10 bulbs work without errors on 2018 and newer cars? Our customers reported warnings with another brand.'],
  ['Purchase order 4518', 'Attached is our purchase order for 500 rock light kits. Please confirm the price and the delivery date.', 'PO-4518.txt'],
  ['Shipping schedule for December', 'Could you share the vessel details and the expected arrival date for our last order?'],
  ['Catalog and price list request', 'We are a distributor of car accessories and would like to receive your latest catalog and price list.'],
  ['Payment confirmation', 'The 30% deposit was sent this morning. The bank slip is attached.', 'bank-slip.txt'],
  ['Meeting at the lighting fair', 'We will visit your booth on the second day of the fair. Does 10:30 work for you?'],
]

const HOUR = 3600_000

export function sampleMessages(now = Date.now()): Message[] {
  const at = (hoursAgo: number) => new Date(now - hoursAgo * HOUR).toISOString()
  const message = (id: string, folder: string, i: number, hoursAgo: number, extra: Partial<Message> = {}): Message => {
    const [subject, body, file] = TOPICS[i % TOPICS.length]
    const person = PEOPLE[i % PEOPLE.length]
    const account = SAMPLE_ACCOUNTS.find((a) => a.id === (extra.accountId ?? (i % 5 === 4 ? 'info' : 'sales')))!
    const us: Address = { name: 'TopCity Lighting', email: account.email }
    const outgoing = folder === 'sent' || folder === 'drafts' || folder === 'outbox'
    return {
      id,
      folder,
      accountId: account.id,
      from: outgoing ? us : person,
      to: [outgoing ? person : us],
      cc: !outgoing && i % 4 === 0 ? [PEOPLE[(i + 1) % PEOPLE.length]] : [],
      bcc: [],
      subject: outgoing ? `Re: ${subject}` : subject,
      body: outgoing ? `Hello ${person.name.split(' ')[0]},\n\nThank you for your message. We are checking this and will get back to you with the details.\n\n--\n${SAMPLE_SIGNATURE}` : `Hello,\n\n${body}\n\nBest regards,\n${person.name}`,
      date: at(hoursAgo),
      unread: false,
      starred: false,
      labels: i % 8 === 0 ? ['quote'] : i % 8 === 6 ? ['paid'] : [],
      attachments: file && !outgoing ? [{ name: file, size: body.length, url: `data:text/plain,${encodeURIComponent(body)}` }] : [],
      ...extra,
    }
  }
  return [
    message('html-0', 'inbox', 4, 0.1, {
      unread: true,
      labels: ['urgent'],
      subject: 'New season lighting offer',
      body: 'New season lighting offer. H7 LED bulbs: 9.80 USD. 20 inch light bar: 34.50 USD.',
      // The script, the click handler and the remote image are here to show they are stopped.
      html: `<h2 style="color:#0b5">New season lighting offer</h2><p>Hello, here are our <b>current prices</b>:</p><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Product</th><th>Price</th></tr><tr><td>H7 LED bulbs</td><td>9.80 USD</td></tr><tr><td>20 inch light bar</td><td>34.50 USD</td></tr></table><p><a href="https://example.com" onclick="alert(1)">See the offer</a></p><img src="https://example.com/banner.png" alt="Banner"><script>alert(1)</script>`,
    }),
    ...Array.from({ length: 34 }, (_, i) => message(`in-${i}`, 'inbox', i, 0.3 + i * 5.7, { unread: i < 4 || i === 9, starred: i === 2 || i === 11 })),
    ...Array.from({ length: 12 }, (_, i) => message(`sent-${i}`, 'sent', i, 3 + i * 14)),
    ...Array.from({ length: 2 }, (_, i) => message(`draft-${i}`, 'drafts', i + 3, 2 + i * 30)),
    message('outbox-0', 'outbox', 5, -26),
    ...Array.from({ length: 3 }, (_, i) => message(`order-${i}`, 'orders', i * 8 + 3, 40 + i * 50)),
    ...Array.from({ length: 2 }, (_, i) => message(`fair-${i}`, 'fairs', i * 8 + 7, 90 + i * 60)),
    ...Array.from({ length: 2 }, (_, i) => message(`trash-${i}`, 'trash', i + 4, 120 + i * 30)),
    ...Array.from({ length: 6 }, (_, i) => message(`li-${i}`, 'inbox', i + 2, 1 + i * 11, { accountId: 'liwei', unread: i === 0 })),
    ...Array.from({ length: 4 }, (_, i) => message(`chen-${i}`, 'inbox', i + 5, 4 + i * 17, { accountId: 'chenjie' })),
  ]
}
