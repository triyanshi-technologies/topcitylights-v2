import type { Account, Address, Attachment, Folder, Label, Message, Template } from './mail'

/**
 * Mail shown until the server has a mail API. It is the mail behind the server's demo customers
 * (server/src/seed-demo-data.ts, `npm run seed:demo`): same team, contacts, products, orders and dates,
 * so the Mail tab of a customer tells the same story as its timeline. mail-sample.test.ts compares the two.
 */

export const SAMPLE_OWNERS = [
  { id: 'zhang', name: 'Zhang Min' },
  { id: 'li', name: 'Li Wei' },
  { id: 'chen', name: 'Chen Jie' },
  { id: 'huang', name: 'Huang Lin' },
]
/** The first two are the shared mailboxes: everyone's own. */
export const SAMPLE_ACCOUNTS: Account[] = [
  { id: 'info', email: 'info@topcitylights.com', ownerId: 'me' },
  { id: 'sales', email: 'sales5@topcitylights.com', ownerId: 'me' },
  { id: 'zhangmin', email: 'zhang.min@topcitylights.com', ownerId: 'zhang' },
  { id: 'liwei', email: 'li.wei@topcitylights.com', ownerId: 'li' },
  { id: 'chenjie', email: 'chen.jie@topcitylights.com', ownerId: 'chen' },
  { id: 'huanglin', email: 'huang.lin@topcitylights.com', ownerId: 'huang' },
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
export const SAMPLE_SIGNATURE = 'TOPCITY GROUP LIMITED\nBaiyun District, Guangzhou, China\n+86 20 3751 4986 | topcitylights.com'
export const SAMPLE_TEMPLATES: Template[] = [
  { id: 'intro', name: 'Introduction', body: 'Hello,\n\nThank you for your interest in TOPCITY. We make LED headlight bulbs, CANbus signal bulbs and rock lights in Guangzhou. Which vehicles and bulb bases do your customers ask for most? I will send the matching data sheets.' },
  { id: 'quote', name: 'Quotation', body: 'Hello,\n\nPlease find our quotation attached. To confirm the order, send us your purchase order; production starts when the 30% deposit arrives.' },
  { id: 'follow', name: 'Sample follow-up', body: 'Hello,\n\nHave you been able to test the samples? I would like to hear how they performed on your vehicles, and I am happy to answer any questions.' },
]

const P = {
  karen: ['Karen Vandermeer', 'kvandermeer@lakeshoreautolighting.com'],
  greg: ['Greg Tolman', 'ap@lakeshoreautolighting.com'],
  priya: ['Priya Raman', 'praman@northgateautodistributors.ca'],
  travis: ['Travis Boone', 'travis@ridgelineoffroadsupply.com'],
  marcus: ['Marcus Hale', 'mhale@tidewaterfleetparts.com'],
  elena: ['Elena Baca', 'elena@bluemesa4x4outfitters.com'],
  doug: ['Doug Friesen', 'doug@prairielinetruck.ca'],
  ruben: ['Ruben Castillo', 'ruben@copperheadtruckaccessories.com'],
  kelsey: ['Kelsey Draper', 'kelsey@sawtoothutv.com'],
  janelle: ['Janelle Rhodes', 'jrhodes@palmettomotorsupply.com'],
  simon: ['Simon Hartley', 'simon@hartleymotorfactors.co.uk'],
  jens: ['Jens Petersen', 'j.petersen@nordlicht-fahrzeugtechnik.de'],
  olivier: ['Olivier Marchand', 'o.marchand@distri-lum-auto.fr'],
  gareth: ['Gareth Lomax', 'gareth@pennine4x4centre.co.uk'],
  annika: ['Annika Sjöberg', 'annika.sjoberg@vastkustfordonsbelysning.se'],
  sabine: ['Sabine Keller', 's.keller@brandt-keller-autoteile.de'],
  camille: ['Camille Roux', 'camille@phares-confluence.fr'],
  tomasz: ['Tomasz Zieliński', 't.zielinski@wawelmotoswiatlo.pl'],
  imran: ['Imran Sheikh', 'imran@bexleybulbcompany.co.uk'],
  aoife: ['Aoife Collins', 'aoife@carberymotorparts.ie'],
  faisal: ['Faisal Rahman', 'faisal@rimalkhaleejparts.ae'],
  steve: ['Steve Kalafatis', 'steve@redgum4wd.com.au'],
  megan: ['Megan Doyle', 'megan@redgum4wd.com.au'],
  alejandra: ['Alejandra Muñoz', 'amunoz@iluminacionbajio.com.mx'],
  leanne: ['Leanne Porter', 'leanne@capricornautoelectrical.com.au'],
  thabo: ['Thabo Molefe', 'thabo@highveldmotorlighting.co.za'],
  renata: ['Renata Siqueira', 'renata@luzdovaleautopecas.com.br'],
  craig: ['Craig Nunn', 'craig@swanriverautoparts.com.au'],
  liang: ['Liang Guohua', 'liang@mingquandiecasting.cn'],
  deng: ['Deng Yan', 'dengyan@yuecaicolorbox.cn'],
} as const
type Person = keyof typeof P
type Box = 'info' | 'sales' | 'zhangmin' | 'liwei' | 'chenjie' | 'huanglin'
const SENDER: Record<Box, string> = { info: 'TOPCITY', sales: 'TOPCITY Sales', zhangmin: 'Zhang Min', liwei: 'Li Wei', chenjie: 'Chen Jie', huanglin: 'Huang Lin' }

const person = (p: Person): Address => ({ name: P[p][0], email: P[p][1] })
const file = (name: string, text: string): Attachment => ({ name, size: new Blob([text]).size, url: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}` })
/** `YYYY-MM-DD HH:mm` in Guangzhou. */
const iso = (at: string) => new Date(`${at.replace(' ', 'T')}:00+08:00`).toISOString()

const base = (box: Box, at: string, subject: string): Omit<Message, 'from' | 'to' | 'body' | 'folder'> => ({
  id: `${box}-${at.replace(/\D/g, '')}`,
  accountId: box, cc: [], bcc: [], subject, date: iso(at), unread: false, starred: false, labels: [], attachments: [],
})
const us = (box: Box): Address => ({ name: SENDER[box], email: SAMPLE_ACCOUNTS.find((a) => a.id === box)!.email })
/** Received. */
const from = (p: Person, box: Box, at: string, subject: string, text: string, extra: Partial<Message> = {}): Message => ({
  ...base(box, at, subject), folder: 'inbox', from: person(p), to: [us(box)], body: `Hello,\n\n${text}\n\nBest regards,\n${P[p][0]}`, ...extra,
})
/** Written by us. */
const to = (p: Person, box: Box, at: string, subject: string, text: string, extra: Partial<Message> = {}): Message => ({
  ...base(box, at, subject), folder: 'sent', from: us(box), to: [person(p)],
  body: `Hello ${P[p][0].split(' ')[0]},\n\n${text}\n\n--\n${SENDER[box].startsWith('TOPCITY') ? '' : `${SENDER[box]}\n`}${SAMPLE_SIGNATURE}`, ...extra,
})
/** A website enquiry, and the answer that says who takes it. */
const enquiry = (p: Person, at: string, answered: string, rep: Box, subject: string, text: string): Message[] => [
  from(p, 'info', at, subject, text),
  to(p, 'info', answered, `Re: ${subject}`, `Thank you for your message. Your contact here is ${SENDER[rep]} (${us(rep).email}), who will get in touch with you shortly.`),
]

export const sampleMessages = (): Message[] => [
  // --- Shared mailboxes ---
  ...enquiry('karen', '2026-03-10 08:40', '2026-03-10 09:50', 'liwei', 'LED headlight bulbs for independent garages', 'We supply independent garages around the Great Lakes and are looking for one 65W headlight range in H7, H11 and 9005. Can you pack it in our own box?'),
  ...enquiry('simon', '2026-03-12 15:05', '2026-03-12 15:45', 'chenjie', 'W5W bulbs without dashboard warnings', 'We run four trade counters in Yorkshire. Our customers want W5W LED bulbs that do not trigger a warning on the dashboard. What can you offer?'),
  ...enquiry('priya', '2026-03-18 09:20', '2026-03-18 10:30', 'liwei', 'Signal bulbs without load resistors', 'We distribute to parts stores in Ontario and Quebec. Do your 1157 and 7443 bulbs work without load resistors? All labels would have to be in English and French.'),
  ...enquiry('travis', '2026-04-07 08:35', '2026-04-07 09:50', 'liwei', 'Rock lights for long-wheelbase trucks', 'We sell to 4x4 shops in Colorado and Utah. The rock lights we carry now leave dark spots under longer trucks. Does your 232.8-degree kit solve that?'),
  ...enquiry('jens', '2026-04-14 14:30', '2026-04-14 15:30', 'chenjie', 'LM-053 and T127 for BMW specialists', 'We supply BMW specialists and are interested in LM-053 for show cars and T127 for interiors. Please send the CE and RoHS certificates.'),
  ...enquiry('alejandra', '2026-07-14 08:25', '2026-07-14 09:30', 'huanglin', 'H4 LED bulbs for Mexico', 'We supply accessory shops in Guanajuato and Jalisco. H4 is the base we sell most. Do you have two price levels?'),
  ...enquiry('annika', '2026-08-11 14:40', '2026-08-11 15:35', 'chenjie', 'White rock lights for tow trucks', 'We equip tow trucks and trailers and would like to use white rock lights to light the ground around the vehicle. What is the lowest working temperature?'),
  ...enquiry('leanne', '2026-08-18 14:10', '2026-08-18 15:05', 'huanglin', 'Lights for mine and station vehicles', 'Red Gum 4WD in Victoria gave me your name; they do not deliver to Queensland. We need white rock lights and H4 bulbs that work on 12V and 24V.'),
  ...enquiry('tomasz', '2026-10-28 14:50', '2026-10-28 15:45', 'chenjie', 'Mixed carton of LED bulbs', 'We sell mostly online and would like to start with a mixed carton of 1156, 1157 and W5W bulbs. Could we also have product photos without your logo?'),
  ...enquiry('imran', '2026-12-02 15:55', '2026-12-02 16:40', 'chenjie', 'Price for 200 T127', 'I run an online bulb shop. What would 200 pieces of T127 cost, and do you deliver small quantities by courier?'),
  ...enquiry('craig', '2026-12-08 09:50', '2026-12-08 11:00', 'huanglin', '6-pod rock light kits', 'We are a wholesaler in Perth. Is the 6-pod RGBW kit available for Western Australia?'),
  ...enquiry('janelle', '2026-12-11 08:30', '2026-12-11 09:45', 'liwei', '75W headlight range', 'Please send your full 75W list for H7, H11, 9005 and 9006 with carton quantities.'),
  ...enquiry('aoife', '2026-12-16 15:20', '2026-12-16 16:05', 'chenjie', 'LED bulbs for tractors', 'Farmers here ask us for LED headlight bulbs for their tractors. Do you have something suitable?'),

  from('greg', 'sales', '2026-05-12 08:50', 'Deposit for our first order', 'The 30% deposit for our first order was sent today. The bank reference is in the attached note.', { folder: 'orders', labels: ['paid'], attachments: [file('deposit-reference.txt', 'Lakeshore Auto Lighting Inc.\n30% deposit, first order\nX321, X323, X327: 300 pairs each')] }),
  to('greg', 'sales', '2026-05-12 10:20', 'Re: Deposit for our first order', 'Thank you, the deposit has arrived. Production of your 900 pairs starts this week.', { labels: ['paid'] }),
  from('greg', 'sales', '2026-06-18 09:10', 'Balance payment', 'The balance for the first order went out this morning. Please release the goods to the forwarder.', { folder: 'orders', labels: ['paid'] }),
  from('simon', 'sales', '2026-09-03 16:40', 'Automechanika on Thursday the 10th', 'I will be in Frankfurt for Automechanika and would like to talk about a fifth trade counter. Does Thursday at 11:00 work for Chen Jie?', { folder: 'fairs' }),
  to('simon', 'sales', '2026-09-03 17:15', 'Re: Automechanika on Thursday the 10th', 'Thursday the 10th at 11:00 is in the diary. Chen Jie looks forward to seeing you there.'),
  from('faisal', 'sales', '2026-10-13 15:10', 'Canton Fair on Friday', 'I arrive in Guangzhou on Thursday evening and will come to your stand on Friday morning at 10:30. I want to see X1527.', { folder: 'fairs' }),
  from('jens', 'sales', '2026-12-21 15:20', 'Automatic reply: Season\'s greetings', 'Our office is closed from December 21 to January 1. Your message will be answered from January 4.', { folder: 'trash' }),
  from('greg', 'sales', '2026-12-21 22:10', 'Automatic reply: Season\'s greetings', 'Accounts payable is closed until January 4. Invoices received before then are processed in the first January run.', { folder: 'trash' }),
  {
    ...from('deng', 'info', '2026-12-22 10:15', 'Private-label box: logo placement and cut-off dates', 'Below are the last order dates for boxes before Spring Festival. H7 headlight box: January 8. T10 trade pack: January 12. The picture shows how we would place your logo.', { unread: true, labels: ['urgent'], starred: true }),
    // The script, the click handler and the remote image are here to show they are stopped.
    html: `<p>Hello,</p><p>Below are the <b>last order dates</b> for boxes before Spring Festival:</p><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Box</th><th>Order by</th></tr><tr><td>H7 headlight box</td><td>January 8</td></tr><tr><td>T10 trade pack</td><td>January 12</td></tr></table><p>This is how we would place your logo:</p><img src="https://topcitylights.com/wp-content/uploads/2024/03/topcity-lighting-manufacturer-exporter-logo.jpg" alt="TOPCITY logo"><p><a href="https://topcitylights.com/" onclick="alert(1)">topcitylights.com</a></p><p>Best regards,<br>Deng Yan</p><script>alert(1)</script>`,
  },
  to('deng', 'info', '2026-12-22 11:05', 'Re: Private-label box: logo placement and cut-off dates', 'Thank you. Please move the logo a little higher, so that it stays visible when the box hangs on a rack. We will send the quantities', { folder: 'drafts' }),
  to('karen', 'sales', '2026-12-31 09:00', 'Happy New Year, and our Spring Festival dates', 'Happy New Year from all of us in Guangzhou. Our factory closes for Spring Festival at the beginning of February. For delivery before the holiday, please send your orders by January 15.', { folder: 'outbox', bcc: (['simon', 'faisal', 'steve', 'priya', 'travis'] as const).map(person) }),

  // --- Zhang Min: suppliers ---
  from('deng', 'zhangmin', '2026-05-26 17:10', 'Corrected proof: Lakeshore box', 'The barcode is now on the side panel. Please approve the proof so that we can deliver on June 5.', { attachments: [file('lakeshore-box-proof-2.txt', 'Lakeshore private-label box, proof 2\nBarcode moved to the side panel\nDelivery: June 5')] }),
  to('deng', 'zhangmin', '2026-05-27 09:35', 'Re: Corrected proof: Lakeshore box', 'Approved. Please deliver to our warehouse on June 5 as planned.'),
  from('liang', 'zhangmin', '2026-12-10 15:50', 'Spring Festival shutdown', 'Our shutdown plan is attached. Housing orders for January have to reach us before the end of the year.', { labels: ['urgent'], starred: true, attachments: [file('shutdown-plan.txt', 'Foshan Mingquan Die-Casting Co., Ltd.\nSpring Festival shutdown plan\nJanuary housings: order before year end')] }),

  // --- Li Wei: North America ---
  from('karen', 'liwei', '2026-04-08 08:20', 'Samples passed', 'The garages tried your samples on several vehicles: no flicker and no dashboard warnings. Please quote X321, X323 and X327 in our own box.', { labels: ['quote'] }),
  to('karen', 'liwei', '2026-04-08 11:30', 'Re: Samples passed', 'Good to hear. The private-label quotation for the three models is attached. Our printer will prepare a proof of your box as soon as you confirm.', { labels: ['quote'], attachments: [file('quotation-lakeshore.txt', 'Quotation: Lakeshore Auto Lighting Inc.\nX321 H7, X323 H8/H9/H11, X327 HB3/9005\nPrivate-label box, barcode on the side panel')] }),
  from('karen', 'liwei', '2026-09-09 07:50', 'Reorder', 'We need 500 pairs each of X321 and X323 and 300 pairs of X327. Some garages also ask for cancellers for 9005. Can you call me?', { folder: 'orders' }),
  from('karen', 'liwei', '2026-12-15 08:15', 'Q1 forecast', 'The September order is selling well. We count our stock in the first week of January, and you will have my Q1 forecast right after that.'),
  from('priya', 'liwei', '2026-04-22 08:45', 'Label artwork approved, first order', 'The English and French labels are approved. Please book 1,000 pairs across the three signal bulbs.', { folder: 'orders', attachments: [file('northgate-first-order.txt', 'Northgate Automotive Distributors Ltd.\n1,000 pairs in total\nA904-1157-43570W, A904-7443-43570W, A901-1157-43570WA\nBilingual labels EN/FR')] }),
  from('priya', 'liwei', '2026-08-26 08:30', 'X1521 and X1523 approved', 'Both headlight samples are approved. We take 400 pairs of each, in one shipment with the signal bulb reorder.', { folder: 'orders' }),
  from('priya', 'liwei', '2026-11-18 08:10', 'Two pairs of X1523 with damaged fans', 'Everything arrived, but two pairs of X1523 have a damaged fan. How do we handle this?', { labels: ['urgent'] }),
  to('priya', 'liwei', '2026-11-18 10:05', 'Re: Two pairs of X1523 with damaged fans', 'I am sorry about that. As agreed on the phone, two replacement pairs go with your next shipment, free of charge.'),
  from('priya', 'liwei', '2026-12-16 08:25', 'Reorder of switchback bulbs', 'Please confirm the reorder of A901-1157-43570WA for January, and that the two replacement pairs of X1523 are on the packing list.', { folder: 'orders' }),
  to('priya', 'liwei', '2026-12-16 11:20', 'Re: Reorder of switchback bulbs', 'Both confirmed: the bulbs are planned for production in January, and the replacement pairs are on the packing list.'),
  from('travis', 'liwei', '2026-05-14 08:55', 'Samples after one week of pressure washing', 'We fitted R820 and R821 on two trucks and washed them hard for a week. No water inside, and the app stays connected.'),
  from('travis', 'liwei', '2026-06-03 08:30', 'Purchase order: 200 x R820, 100 x R821', 'Our first purchase order is attached. The deposit is on its way.', { folder: 'orders', attachments: [file('ridgeline-purchase-order.txt', 'Ridgeline Off-Road Supply LLC\nR820: 200 kits\nR821: 100 kits')] }),
  to('travis', 'liwei', '2026-11-17 15:25', 'Longer rear cable for R821', 'As discussed at SEMA: we can supply R821 with longer rear cables for orders of 300 kits or more. The drawing is attached; please check the length.', { attachments: [file('R821-rear-cable.txt', 'R821, 6 pods\nLonger cable for the rear pods\nFrom 300 kits per order')] }),
  from('travis', 'liwei', '2026-12-17 08:40', 'Re: Longer rear cable for R821', 'The drawing looks right. Call me when you are in the office, and we will go through the spring order.', { starred: true }),
  to('marcus', 'liwei', '2026-08-12 10:20', 'Specifications for your tender file', 'Attached are the specifications of A903-1156-W and A904-1157-43570W, so that you have them on file before the tender.', { attachments: [file('signal-bulbs-1156-1157.txt', 'A903-1156-W: 1156/BA15S, 21W, 9V-18V\nA904-1157-43570W: 1157/BAY15D, 21W, 9V-18V')] }),
  from('elena', 'liwei', '2026-08-20 09:05', 'Order for 40 rock light kits', 'I would like 40 kits of R806. Travis says they can travel with the Ridgeline reorder.', { folder: 'orders' }),
  to('elena', 'liwei', '2026-11-24 09:50', 'White kit: R812 data sheet', 'Here is the data sheet of the white kit your customers ask for.', { attachments: [file('R812-data-sheet.txt', 'R812: 4 white pods, CREE XQ-E\nDC 9V-32V, 120-degree beam, IP67\n-25 to 65 °C')] }),
  to('doug', 'liwei', '2026-10-20 14:20', 'Test bulbs for the winter', 'Two pairs each of X420 and X427 left our warehouse today. Both accept 9V-32V, so you can use them on your 24V trucks.'),
  to('kelsey', 'liwei', '2026-11-25 10:05', 'R812 for your UTV frames', 'It was good to meet you at SEMA. Attached are the data sheet and mounting dimensions of R812.', { attachments: [file('R812-mounting.txt', 'R812, each pod: 1.45 x 2.75 x 0.83 in\nDie-cast aluminium housing')] }),
  from('ruben', 'liwei', '2026-12-14 08:20', 'Samples are in the Mesa store', 'R800 and R820 arrived and are on display side by side. I will tell you what customers say after the holidays.'),
  to('janelle', 'liwei', '2026-12-18 09:40', '75W price list', 'As promised on the phone, here is the 75W list: X421 (H7), X423 (H8/H9/H11), X427 (9005) and X428 (9006).', { labels: ['quote'], attachments: [file('75W-headlight-range.txt', 'X421  H7\nX423  H8/H9/H11\nX427  HB3/9005\nX428  HB4/9006\nAll: 75W, 7500 lm per bulb, 9V-32V')] }),
  from('janelle', 'liwei', '2026-12-22 08:35', 'Re: 75W price list', 'Received, thank you. I am comparing offers in January and will come back to you then.', { unread: true, labels: ['quote'] }),

  // --- Chen Jie: Europe ---
  from('simon', 'chenjie', '2026-04-17 15:35', 'First order: 5,000 x T127', 'Please go ahead with 5,000 T127 in trade packs of 10. The deposit has been paid.', { folder: 'orders', labels: ['paid'] }),
  to('simon', 'chenjie', '2026-12-11 16:48', 'Opening stock for Hull', 'Here is our proposal for the opening stock in Hull: T127 and the cancellers C621 (H7) and C624 (H11).', { labels: ['quote'], attachments: [file('hull-opening-stock.txt', 'T127  T10/W5W, trade pack of 10\nC621  canceller H7\nC624  canceller H11')] }),
  from('simon', 'chenjie', '2026-12-21 16:55', 'Re: Opening stock for Hull', 'Thanks, that looks sensible. I will go through it with the Hull manager after Christmas.', { unread: true }),
  to('jens', 'chenjie', '2026-04-17 15:10', 'CE and RoHS certificates', 'The certificates are on their way to you together with the samples of LM-053 and T127.'),
  from('jens', 'chenjie', '2026-06-11 15:50', 'Order: LM-053 and T127', 'The samples are approved. We order 150 pairs of LM-053 and 2,000 pieces of T127. Please put the CE and RoHS references on the invoice.', { folder: 'orders' }),
  from('jens', 'chenjie', '2026-12-03 15:25', 'Fitment table approved', 'The fitment table for LM-053 is correct. Please print it from the next order.'),
  from('olivier', 'chenjie', '2026-09-22 15:30', 'Signal bulbs', 'We are staying with our current supplier this year. Please contact me again when A903-7440-43570W and A904-7443-43570W are available in amber.'),
  from('gareth', 'chenjie', '2026-07-28 15:20', '30 kits of R812', 'I will take 30 kits of the white ones. Can they come by air?', { folder: 'orders' }),
  to('annika', 'chenjie', '2026-08-14 14:55', 'Working temperature of R812', 'I confirm in writing that R812 is specified for -25 to 65 °C. Two sample kits are on the way to Göteborg.'),
  from('annika', 'chenjie', '2026-10-14 15:45', 'Order before the winter season', 'We order 80 kits of R812 and 1,000 pieces of T127. We need them before the season starts.', { folder: 'orders' }),
  to('sabine', 'chenjie', '2026-10-13 15:45', '50 x T127 for your workshops', 'It was a pleasure to see your warehouse in September. 50 pieces of T127 are on the way for the trial with your three workshops.'),
  to('sabine', 'chenjie', '2026-12-04 14:35', 'Quotation: 3,000 x T127 with German label', 'The quotation and a draft of the German label are attached. Please send us your corrections to the text.', { labels: ['quote'], attachments: [file('T127-label-DE-draft.txt', 'T127 LED-Lampe W5W (T10)\n9V-18V, 5W, 6000K-6500K\nEntwurf')] }),
  from('sabine', 'chenjie', '2026-12-17 17:05', 'Re: Quotation: 3,000 x T127 with German label', 'Thank you. The label text is fine. We decide in mid-January, after our annual stocktaking.', { labels: ['quote'], starred: true }),
  from('camille', 'chenjie', '2026-09-14 16:20', 'After Automechanika', 'Thank you for your time in Frankfurt. I would like to try two pairs of LM-053 on E92 headlights we are restoring.', { folder: 'fairs' }),
  to('camille', 'chenjie', '2026-10-15 15:15', 'Your LM-053 samples', 'Your two sample pairs were shipped to Lyon today. Please tell me how the driver box fits.'),
  to('tomasz', 'chenjie', '2026-12-18 15:25', 'Proforma invoice: 2,400 pieces', 'The proforma invoice for your mixed order is attached. Production starts when the deposit arrives.', { labels: ['quote'], attachments: [file('proforma-wawel.txt', 'Mixed order, 2,400 pieces in total\nA903-1156-W, A904-1157-43570W, T127\nOwn barcode for each bulb type')] }),
  to('aoife', 'chenjie', '2026-12-16 16:10', 'Re: LED bulbs for tractors', 'Which bulb bases do you need, and are the tractors 12V? Please note that our headlight bulbs are for field work only, not for the road.'),
  to('aoife', 'chenjie', '2026-12-22 16:50', 'Quotation: X320 for tractors', 'As discussed today, here is the quotation for X320 (H4, 65W, 9V-32V)', { folder: 'drafts', labels: ['quote'] }),

  // --- Huang Lin: rest of the world ---
  from('faisal', 'huanglin', '2026-05-28 13:40', 'Purchase order: X1520 and X1523', 'Please produce 600 pairs of X1520 and 400 pairs of X1523 in plain brown cartons, base label in English and Arabic.', { folder: 'orders', attachments: [file('rimal-purchase-order.txt', 'Rimal Al Khaleej Auto Parts Trading LLC\nX1520 H4: 600 pairs\nX1523 H8/H9/H11: 400 pairs')] }),
  from('faisal', 'huanglin', '2026-12-17 14:05', 'Goods cleared at Jebel Ali', 'Both the X1520 reorder and the X1527 trial have cleared customs. We plan the next order before Ramadan.', { starred: true }),
  from('steve', 'huanglin', '2026-06-24 09:40', 'First order: 250 x R820', 'The demo car convinced us. We order 250 kits of R820, and the deposit is paid.', { folder: 'orders', labels: ['paid'] }),
  from('megan', 'huanglin', '2026-10-21 09:20', 'One remote missing', 'The shipment arrived in Melbourne on time. One R820 kit has no remote control in the box. Could you send one?'),
  to('megan', 'huanglin', '2026-10-21 09:55', 'Re: One remote missing', 'Sorry about that. A remote control left by courier this morning.'),
  from('megan', 'huanglin', '2026-12-22 09:30', 'Stock count', 'I am still counting. You will have the list for the January order in the first week of the year.', { unread: true }),
  from('alejandra', 'huanglin', '2026-08-27 09:55', 'Samples approved, two conditions', 'X320 and X420 are approved. Before we can import we need Spanish instructions and a NOM label on every box.', { labels: ['urgent'] }),
  to('alejandra', 'huanglin', '2026-10-23 14:10', 'Spanish instruction sheet', 'The instruction sheet is finished and attached. Please let us know when the NOM label text has been checked.', { attachments: [file('instrucciones-X320-X420.txt', 'X320 / X420, base H4\nEntrada 9V-32V\nInstrucciones de instalación')] }),
  from('leanne', 'huanglin', '2026-09-23 09:45', 'Order for the workshop', 'Please send 40 kits of R812 and 60 pairs of X420.', { folder: 'orders' }),
  from('thabo', 'huanglin', '2026-10-21 15:30', 'After the Canton Fair', 'It was good to meet you on Monday. We would like samples of X420, X421 and X427 for our 24V trucks.', { folder: 'fairs' }),
  to('thabo', 'huanglin', '2026-12-07 14:50', 'Samples on the way', 'X420, X421 and X427 left by courier today. I look forward to your test results in January.'),
  to('renata', 'huanglin', '2026-11-18 09:40', 'TOPCITY catalog', 'Thank you for the call. You can find our catalog at topcitylights.com. I will contact you again in February, when you review your suppliers.'),
  to('craig', 'huanglin', '2026-12-15 14:20', 'Your R821 sample', 'One R821 kit leaves this week, so that you can show it to your two largest shops.'),
]
