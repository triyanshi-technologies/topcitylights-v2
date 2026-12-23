/**
 * What `npm run seed:demo` loads. Products are the real catalog of topcitylights.com, with its own
 * ordering numbers and specs. Customers and people are fictional: their domains were unregistered on
 * 2026-12-23, and phones come from the ranges regulators keep for fiction (none exists for PL, AE, MX,
 * ZA, BR and CN, so those have no phone). Never put a real company's contact details here.
 *
 * A customer is its first state plus dated steps. seed-demo.ts replays the steps, so the record, its
 * timeline, contacts and products always agree. seed-demo.spec.ts checks the rest (dates, references).
 */

/** `YYYY-MM-DD HH:mm` in Guangzhou, or an ISO time with its own offset (fairs abroad). */
export type When = string;

export const REPS = ['Zhang Min', 'Li Wei', 'Chen Jie', 'Huang Lin'] as const;
export type Rep = (typeof REPS)[number];
export const TEAM: { name: Rep; email: string; role: string; joined: When }[] = [
  { name: 'Zhang Min', email: 'zhang.min@topcitylights.com', role: 'Manager', joined: '2026-03-02 09:10' },
  { name: 'Li Wei', email: 'li.wei@topcitylights.com', role: 'Salesperson', joined: '2026-03-02 09:35' },
  { name: 'Chen Jie', email: 'chen.jie@topcitylights.com', role: 'Salesperson', joined: '2026-03-02 09:40' },
  { name: 'Huang Lin', email: 'huang.lin@topcitylights.com', role: 'Salesperson', joined: '2026-03-02 09:45' },
];

export interface DemoProduct {
  sku: string;
  name: string;
  description: string;
  isActive?: boolean;
}
const headlight = (sku: string, base: string, watts: number, lumens: string, chip: string, amps: string): DemoProduct => ({
  sku,
  name: `${watts}W CANbus LED Headlight Bulb Kit ${base}`,
  description: `Base ${base}. ${chip} LED chip, ${watts}W, ${lumens} lm per bulb, 6000K-6500K. Input 9V-32V, ${amps}. CANbus compatible, polarity free. For off-road use: no ECE approval.`,
});
const signal = (sku: string, name: string, base: string, colour: string, use: string): DemoProduct => ({
  sku,
  name,
  description: `Base ${base}. 4 x 3570 LED chips, 21W, 2100 lm per bulb, ${colour}. Input 9V-18V, 1.8A-2.0A. CANbus compatible, polarity free. ${use}.`,
});
const canceller = (sku: string, base: string): DemoProduct => ({
  sku,
  name: `CANbus Decoder / Warning Canceller ${base} (Pair)`,
  description: `Stops dashboard bulb warnings and flicker when LED headlight bulbs are fitted. Base ${base}, 12V. Sold in pairs.`,
});

export const PRODUCTS: DemoProduct[] = [
  headlight('X320', 'H4', 65, '6500', '3570', '5.0A-5.5A'),
  headlight('X321', 'H7', 65, '6500', '3570', '5.0A-5.5A'),
  headlight('X323', 'H8/H9/H11', 65, '6500', '3570', '5.0A-5.5A'),
  headlight('X327', 'HB3/9005', 65, '6500', '3570', '5.0A-5.5A'),
  headlight('X420', 'H4', 75, '7500', '4575', '6.0A-6.5A'),
  headlight('X421', 'H7', 75, '7500', '4575', '6.0A-6.5A'),
  headlight('X423', 'H8/H9/H11', 75, '7500', '4575', '6.0A-6.5A'),
  headlight('X427', 'HB3/9005', 75, '7500', '4575', '6.0A-6.5A'),
  headlight('X428', 'HB4/9006', 75, '7500', '4575', '6.0A-6.5A'),
  headlight('X1520', 'H4', 100, '10000', '6676', '8.0A-8.5A'),
  headlight('X1521', 'H7', 100, '10000', '6676', '8.0A-8.5A'),
  headlight('X1523', 'H8/H9/H11', 100, '10000', '6676', '8.0A-8.5A'),
  headlight('X1527', 'HB3/9005', 100, '10000', '6676', '8.0A-8.5A'),
  {
    sku: 'X620',
    name: 'G6 Z-ES LED Headlight Bulb Kit H4-3/9003 Hi/Lo',
    description: 'Base H4-3/9003, high and low beam. Lumileds Z-ES chips, 6000 lm, 6000K. Input 9V-32V. Earlier G6 series: offer X320 or X420 instead.',
    isActive: false,
  },
  {
    sku: 'T127',
    name: 'T10/W5W 10-SMD 3030 CANbus LED Bulb',
    description: 'Base T10/W5W. EMC 3030 chips, 5W, 500 lm, 6000K-6500K. Input 9V-18V. Error free, polarity free. For parking, position, marker, licence plate and interior lights.',
  },
  signal('A903-1156-W', '1156/P21W CANbus LED Bulb, White', '1156/BA15S', '6000K-6500K', 'Turn signal, tail/brake, reverse or daytime running light'),
  signal('A904-1157-43570W', '1157 360-Degree CANbus LED Bulb, White', '1157/BAY15D', '6000K-6500K', 'Turn signal, tail/brake, reverse or daytime running light'),
  signal('A901-1157-43570WA', '1157 Switchback CANbus LED Bulb, White/Amber', '1157/BAY15D', 'white and amber', 'Turn signal with daytime running light'),
  signal('A904-7443-43570W', '7443 360-Degree CANbus LED Bulb, White', '7443/W21/5W', '6000K-6500K', 'Turn signal, tail/brake or reverse light'),
  signal('A903-7440-43570W', '7440 CANbus LED Bulb, White', '7440/W21W', '6000K-6500K', 'Turn signal or tail/brake light'),
  {
    sku: 'LM-053',
    name: 'H8 E92 LED Angel Eye Marker for BMW (Pair)',
    description: 'Base H8, for BMW E92-type halo rings. CREE XT-E 5W chips, 12W, 1200 lm, 6000K-6500K. Input 9V-18V. CANbus compatible.',
  },
  {
    sku: 'R800',
    name: 'RGB LED Rock Light Kit, 4 Pods, Bluetooth',
    description: '4 underglow pods with app and remote control. DC 9V-32V, 120-degree beam, IP67, -25 to 65 °C. Die-cast aluminium housing, 1.45 x 2.75 x 0.83 in per pod. CE, RoHS.',
  },
  {
    sku: 'R806',
    name: 'RGBW LED Rock Light Kit, 4 Pods, Bluetooth',
    description: '4 underglow pods, RGB plus white, with app and remote control. DC 9V-32V, 120-degree beam, IP67, -25 to 65 °C. Die-cast aluminium housing, 1.45 x 2.75 x 0.83 in per pod. CE, RoHS.',
  },
  {
    sku: 'R812',
    name: 'CREE XQ-E White LED Rock Light Kit, 4 Pods',
    description: '4 white pods, 4 CREE XQ-E chips each. DC 9V-32V, 120-degree beam, IP67, -25 to 65 °C. Die-cast aluminium housing, UV-treated PC lens.',
  },
  {
    sku: 'R820',
    name: '232.8-Degree RGBW LED Rock Light Kit, 4 Pods',
    description: '4 pods, 5050 RGBW chips, 20W-24W in total, 500 lm per pod. DC 9V-32V, 1.8A-2.0A, IP68. Bluetooth app and remote control.',
  },
  {
    sku: 'R821',
    name: '232.8-Degree RGBW LED Rock Light Kit, 6 Pods',
    description: '6 pods, 5050 RGBW chips, 30W-36W in total, 500 lm per pod. DC 9V-32V, 2.6A-3.0A. Bluetooth app and remote control.',
  },
  canceller('C621', 'H7'),
  canceller('C624', 'H11'),
  canceller('C627', '9005/HB3'),
  canceller('C628', '9006/HB4'),
];

export interface DemoFields {
  type: 'Lead' | 'Prospect' | 'Customer' | 'Supplier';
  source: 'Website' | 'Referral' | 'Exhibition' | 'Cold call';
  grade: 'A' | 'B' | 'C';
  notes: string;
  address: string;
  postalCode: string;
}
export interface DemoContact {
  name: string;
  title: string;
  email: string;
  phone?: string;
  mobile?: string;
}
export type Step = { at: When; by?: Rep } & (
  | { kind: 'NOTE' | 'CALL' | 'MEETING' | 'VISIT'; body: string }
  | { set: Partial<DemoFields> }
  | { contact: DemoContact }
  | { products: string[]; note?: string }
  | { owner: Rep }
);
export interface DemoCustomer extends Partial<DemoFields> {
  name: string;
  /** Who entered it, and its first owner. Steps without `by` are the owner's of that moment. */
  rep: Rep;
  created: When;
  business: 'Retailer' | 'Wholesaler' | 'Distributor' | 'Manufacturer';
  country: string;
  city: string;
  state?: string;
  domain: string;
  email: string;
  phone?: string;
  steps: Step[];
}

const note = (at: When, body: string, by?: Rep): Step => ({ at, kind: 'NOTE', body, by });
const call = (at: When, body: string, by?: Rep): Step => ({ at, kind: 'CALL', body, by });
const meeting = (at: When, body: string, by?: Rep): Step => ({ at, kind: 'MEETING', body, by });
const visit = (at: When, body: string, by?: Rep): Step => ({ at, kind: 'VISIT', body, by });
const set = (at: When, fields: Partial<DemoFields>): Step => ({ at, set: fields });
const contact = (at: When, c: DemoContact): Step => ({ at, contact: c });
const products = (at: When, skus: string[], text?: string): Step => ({ at, products: skus, note: text });
const transfer = (at: When, owner: Rep, by?: Rep): Step => ({ at, owner, by });

export const CUSTOMERS: DemoCustomer[] = [
  // --- Suppliers (Zhang Min) ---
  {
    name: 'Foshan Mingquan Die-Casting Co., Ltd.', rep: 'Zhang Min', created: '2026-03-03 10:20',
    type: 'Supplier', source: 'Cold call', business: 'Manufacturer',
    country: 'CN', city: 'Foshan', state: 'Guangdong', postalCode: '528200', domain: 'mingquandiecasting.cn', email: 'sales@mingquandiecasting.cn',
    notes: 'Aluminium housings for the R8 rock light series.',
    steps: [
      contact('2026-03-03 10:26', { name: 'Liang Guohua', title: 'Sales manager', email: 'liang@mingquandiecasting.cn' }),
      visit('2026-04-15 14:30', 'Visited the die-casting and coating lines. Salt spray reports for the R806 housing are in order. They can add a second mould if we need more than one batch a month.'),
      call('2026-09-15 11:00', 'Asked for earlier delivery of R820 housings ahead of the autumn fair season. They confirmed two batches before the National Day holiday.'),
      set('2026-09-15 11:12', { grade: 'A' }),
      note('2026-12-10 16:20', 'Spring Festival shutdown plan received. Housing orders for January need to be placed before year end.'),
    ],
  },
  {
    name: 'Dongguan Yuecai Color Box Printing Co., Ltd.', rep: 'Zhang Min', created: '2026-03-04 15:05',
    type: 'Supplier', source: 'Cold call', business: 'Manufacturer', grade: 'B',
    country: 'CN', city: 'Dongguan', state: 'Guangdong', postalCode: '523000', domain: 'yuecaicolorbox.cn', email: 'order@yuecaicolorbox.cn',
    notes: 'Retail boxes and inserts, including private-label packaging for customers.',
    steps: [
      contact('2026-03-04 15:11', { name: 'Deng Yan', title: 'Account manager', email: 'dengyan@yuecaicolorbox.cn' }),
      meeting('2026-05-20 10:00', 'Reviewed proofs for the Lakeshore private-label box. Colour is right; the barcode has to move to the side panel.'),
      note('2026-05-27 09:40', 'Corrected proof approved. Boxes arrive at our warehouse on June 5.'),
    ],
  },

  // --- North America (Li Wei) ---
  {
    name: 'Lakeshore Auto Lighting Inc.', rep: 'Li Wei', created: '2026-03-10 09:30',
    type: 'Lead', source: 'Website', business: 'Wholesaler',
    country: 'US', city: 'Grand Rapids', state: 'MI', address: '2280 Oak Industrial Drive NE', postalCode: '49505',
    domain: 'lakeshoreautolighting.com', email: 'purchasing@lakeshoreautolighting.com', phone: '+1 616-555-0163',
    steps: [
      contact('2026-03-10 09:38', { name: 'Karen Vandermeer', title: 'Purchasing manager', email: 'kvandermeer@lakeshoreautolighting.com', phone: '+1 616-555-0164' }),
      products('2026-03-10 09:45', ['X321', 'X323', 'X327'], 'Core headlight range, private-label box'),
      call('2026-03-12 09:15', 'Supplies about 140 independent garages around the Great Lakes. Wants one 65W range covering H7, H11 and 9005 in their own box. Sending two pairs of each to test.'),
      set('2026-03-12 09:32', { type: 'Prospect', grade: 'B' }),
      note('2026-04-08 10:10', 'Samples passed: no flicker and no dashboard warnings on the vehicles they tried. They asked for a private-label quote.'),
      note('2026-05-12 09:50', 'First order confirmed: 300 pairs each of X321, X323 and X327. 30% deposit received.'),
      set('2026-05-12 09:58', { type: 'Customer', notes: 'Private-label box, barcode on the side panel. Ships by sea to Chicago, then truck to Grand Rapids.' }),
      contact('2026-05-13 09:20', { name: 'Greg Tolman', title: 'Accounts payable', email: 'ap@lakeshoreautolighting.com', phone: '+1 616-555-0167' }),
      note('2026-06-18 15:30', 'Balance paid and goods handed to the forwarder.'),
      call('2026-09-09 09:05', 'Reorder: 500 pairs each of X321 and X323, 300 pairs of X327. Garages ask for cancellers with some 9005 fitments, so C627 is added.'),
      products('2026-09-09 09:20', ['C627'], '100 pairs with the September reorder'),
      set('2026-09-09 09:24', { grade: 'A' }),
      note('2026-12-15 10:40', 'September order is selling well. Karen will send the Q1 forecast after their stock count in the first week of January.'),
    ],
  },
  {
    name: 'Northgate Automotive Distributors Ltd.', rep: 'Li Wei', created: '2026-03-18 10:15',
    type: 'Lead', source: 'Website', business: 'Distributor',
    country: 'CA', city: 'Mississauga', state: 'ON', address: '6150 Kestrel Park Road, Unit 4', postalCode: 'L5T 1S8',
    domain: 'northgateautodistributors.ca', email: 'info@northgateautodistributors.ca', phone: '+1 905-555-0139',
    steps: [
      contact('2026-03-18 10:22', { name: 'Priya Raman', title: 'Category manager, lighting', email: 'praman@northgateautodistributors.ca', phone: '+1 905-555-0141' }),
      call('2026-03-20 09:10', 'Distributes to parts stores in Ontario and Quebec. Looking for signal bulbs that work without load resistors, plus a stronger H7 and H11 headlight bulb. Labels must be in English and French.'),
      products('2026-03-20 09:30', ['A904-1157-43570W', 'A904-7443-43570W', 'A901-1157-43570WA'], 'Signal bulb range, bilingual label'),
      set('2026-03-20 09:34', { type: 'Prospect', grade: 'B' }),
      note('2026-04-22 14:00', 'Bilingual label artwork approved. Order placed for 1,000 pairs across the three signal bulbs.'),
      set('2026-04-22 14:08', { type: 'Customer', notes: 'English and French on every label. Consolidate signal bulbs and headlight kits in one shipment to Toronto.' }),
      call('2026-07-15 09:20', 'Signal bulbs sold through faster than planned. Next step is the 100W headlight range: sending samples of X1521 and X1523.'),
      products('2026-07-15 09:41', ['X1521', 'X1523'], '100W range, samples sent in July'),
      note('2026-08-26 10:30', 'Headlight samples approved. Order for 400 pairs each of X1521 and X1523 together with a signal bulb reorder.'),
      set('2026-08-26 10:36', { grade: 'A' }),
      call('2026-11-18 09:30', 'All goods arrived. Two pairs of X1523 had damaged fans; replacements go with the next shipment.'),
      note('2026-12-16 11:15', 'Reorder of A901-1157-43570WA confirmed for production in January. The two replacement pairs of X1523 are on the packing list.'),
    ],
  },
  {
    name: 'Ridgeline Off-Road Supply LLC', rep: 'Li Wei', created: '2026-04-07 09:25',
    type: 'Lead', source: 'Website', business: 'Distributor',
    country: 'US', city: 'Grand Junction', state: 'CO', address: '741 Bookcliff Yard Court', postalCode: '81501',
    domain: 'ridgelineoffroadsupply.com', email: 'orders@ridgelineoffroadsupply.com', phone: '+1 970-555-0142',
    steps: [
      contact('2026-04-07 09:33', { name: 'Travis Boone', title: 'Owner', email: 'travis@ridgelineoffroadsupply.com', mobile: '+1 970-555-0145' }),
      products('2026-04-07 09:40', ['R820', 'R821'], 'Main interest: wide-angle RGBW kits'),
      call('2026-04-09 09:00', 'Sells to 4x4 shops in Colorado and Utah. Current rock lights leave dark spots under long-wheelbase trucks, so the 232.8-degree kits are a good fit. Wants one sample of each.'),
      set('2026-04-09 09:18', { type: 'Prospect', grade: 'B' }),
      note('2026-05-14 10:05', 'Samples fitted on two trucks and pressure-washed for a week. No water inside, app pairing is stable.'),
      note('2026-06-03 09:45', 'First order: 200 kits of R820 and 100 kits of R821. Deposit received.'),
      set('2026-06-03 09:52', { type: 'Customer', notes: 'Wants the 6-pod kit in stock all year; peak season is April to September.' }),
      contact('2026-06-04 09:15', { name: 'Dana Whitfield', title: 'Office manager', email: 'dana@ridgelineoffroadsupply.com', phone: '+1 970-555-0143' }),
      call('2026-08-19 09:10', 'Reorder of 300 kits of R821. Travis also wants a white-only kit for work trucks: R812 added.'),
      products('2026-08-19 09:26', ['R812'], 'White-only kit for work trucks'),
      set('2026-08-19 09:30', { grade: 'A' }),
      meeting('2026-11-04T10:30-08:00', 'Met Travis at SEMA in Las Vegas. Spring order will be about 500 kits, mostly R821. He asked for a longer cable on the rear pods.'),
      note('2026-11-17 15:20', 'Engineering can supply longer rear cables on R821 for orders of 300 kits or more. Sent the drawing to Travis.'),
      call('2026-12-17 09:20', 'Cable drawing approved. Purchase order for spring will follow in the second week of January.'),
    ],
  },
  {
    name: 'Tidewater Fleet Parts Co.', rep: 'Li Wei', created: '2026-05-19 09:50',
    type: 'Lead', source: 'Cold call', business: 'Distributor',
    country: 'US', city: 'Chesapeake', state: 'VA', postalCode: '23320',
    domain: 'tidewaterfleetparts.com', email: 'sourcing@tidewaterfleetparts.com', phone: '+1 757-555-0186',
    steps: [
      contact('2026-05-19 09:56', { name: 'Marcus Hale', title: 'Sourcing lead', email: 'mhale@tidewaterfleetparts.com', phone: '+1 757-555-0188' }),
      call('2026-05-20 09:20', 'Supplies delivery fleets. Interested in 1156 and 1157 bulbs for 12V vans, but they run a yearly tender and the current supplier is under contract until December.'),
      products('2026-05-20 09:35', ['A903-1156-W', 'A904-1157-43570W'], 'For the next yearly tender'),
      set('2026-05-20 09:38', { type: 'Prospect', grade: 'C' }),
      note('2026-08-12 10:25', 'Sent specifications and test reports so they have them on file before the tender.'),
      call('2026-12-08 09:15', 'Tender papers go out in the second half of January. Marcus will add us to the list.'),
    ],
  },
  {
    name: 'Blue Mesa 4x4 Outfitters', rep: 'Li Wei', created: '2026-07-08 09:40',
    type: 'Lead', source: 'Referral', business: 'Retailer',
    country: 'US', city: 'Farmington', state: 'NM', address: '1106 Pinon Hills Service Road', postalCode: '87401',
    domain: 'bluemesa4x4outfitters.com', email: 'shop@bluemesa4x4outfitters.com', phone: '+1 505-555-0128',
    notes: 'Referred by Ridgeline Off-Road Supply. Agreed with Ridgeline: small orders ship together with theirs.',
    steps: [
      contact('2026-07-08 09:46', { name: 'Elena Baca', title: 'Owner', email: 'elena@bluemesa4x4outfitters.com', mobile: '+1 505-555-0129' }),
      call('2026-07-09 09:05', 'Travis at Ridgeline gave her our name. One shop with a fitting bay. Wants RGBW rock lights at an entry price, so R806 rather than R820.'),
      products('2026-07-09 09:22', ['R806'], 'Entry-price RGBW kit'),
      set('2026-07-09 09:25', { type: 'Prospect', grade: 'C' }),
      note('2026-08-20 10:15', 'Order for 40 kits of R806, packed in the same shipment as the Ridgeline reorder.'),
      set('2026-08-20 10:20', { type: 'Customer' }),
      call('2026-11-24 09:30', '28 of the 40 kits sold. Customers ask for a plain white kit as well; sent her the R812 data sheet.'),
      products('2026-11-24 09:44', ['R812'], 'Asked for by walk-in customers'),
    ],
  },
  {
    name: 'Prairie Line Truck & Trailer Ltd.', rep: 'Li Wei', created: '2026-09-16 09:35',
    type: 'Lead', source: 'Referral', business: 'Retailer',
    country: 'CA', city: 'Saskatoon', state: 'SK', postalCode: 'S7K 3J7',
    domain: 'prairielinetruck.ca', email: 'parts@prairielinetruck.ca', phone: '+1 306-555-0120',
    notes: 'Referred by Northgate Automotive Distributors, who do not cover Saskatchewan.',
    steps: [
      contact('2026-09-16 09:41', { name: 'Doug Friesen', title: 'Parts manager', email: 'doug@prairielinetruck.ca', phone: '+1 306-555-0122' }),
      call('2026-09-17 09:25', 'Works on farm and oilfield trucks, many on 24V. Headlight bulbs with 9V-32V input suit him; the signal bulbs do not, because they stop at 18V. Winter starts at -40 °C are normal there.'),
      products('2026-09-17 09:40', ['X420', 'X427'], '24V trucks'),
      set('2026-09-17 09:43', { type: 'Prospect', grade: 'C' }),
      note('2026-10-20 14:15', 'Sent two pairs each of X420 and X427 for a cold-start test over the winter.'),
      call('2026-12-09 09:35', 'First cold weeks went well: both sets start at full brightness at -31 °C. Decision after the test ends in February.'),
    ],
  },
  {
    name: 'Copperhead Truck Accessories', rep: 'Li Wei', created: '2026-11-05T11:20-08:00',
    type: 'Lead', source: 'Exhibition', business: 'Retailer',
    country: 'US', city: 'Mesa', state: 'AZ', address: '918 S Drew Industrial Loop', postalCode: '85210',
    domain: 'copperheadtruckaccessories.com', email: 'buying@copperheadtruckaccessories.com', phone: '+1 480-555-0117',
    steps: [
      contact('2026-11-05T11:24-08:00', { name: 'Ruben Castillo', title: 'Buyer', email: 'ruben@copperheadtruckaccessories.com', mobile: '+1 480-555-0119' }),
      meeting('2026-11-05T11:40-08:00', 'Met at SEMA in Las Vegas. Three stores around Phoenix. Liked the R820 demo and asked how the pods cope with desert heat.'),
      products('2026-11-05T11:55-08:00', ['R800', 'R820'], 'Seen at SEMA'),
      call('2026-11-19 09:15', 'Wants to compare R800 and R820 side by side in the Mesa store before choosing one. Samples go out this week.'),
      set('2026-11-19 09:28', { type: 'Prospect', grade: 'B' }),
      note('2026-12-14 10:50', 'Samples delivered and on display in the Mesa store. Ruben will report customer reactions after the holidays.'),
    ],
  },
  {
    name: 'Sawtooth UTV & Powersports', rep: 'Li Wei', created: '2026-11-06T14:10-08:00',
    type: 'Lead', source: 'Exhibition', business: 'Retailer',
    country: 'US', city: 'Boise', state: 'ID', postalCode: '83705',
    domain: 'sawtoothutv.com', email: 'hello@sawtoothutv.com', phone: '+1 208-555-0174',
    steps: [
      contact('2026-11-06T14:14-08:00', { name: 'Kelsey Draper', title: 'Store manager', email: 'kelsey@sawtoothutv.com' }),
      note('2026-11-06T14:25-08:00', 'Visited our SEMA stand on the last day. Builds UTVs for hunting guides and needs small white lights under the frame.'),
      products('2026-11-06T14:30-08:00', ['R812'], 'Work light under UTV frames'),
      note('2026-11-25 10:00', 'Sent the R812 data sheet and mounting dimensions. No reply yet.'),
    ],
  },
  {
    name: 'Palmetto Motor Supply Inc.', rep: 'Li Wei', created: '2026-12-11 09:20',
    type: 'Lead', source: 'Website', business: 'Wholesaler',
    country: 'US', city: 'Greenville', state: 'SC', postalCode: '29607',
    domain: 'palmettomotorsupply.com', email: 'purchasing@palmettomotorsupply.com', phone: '+1 864-555-0151',
    steps: [
      contact('2026-12-11 09:26', { name: 'Janelle Rhodes', title: 'Buyer', email: 'jrhodes@palmettomotorsupply.com', phone: '+1 864-555-0153' }),
      note('2026-12-11 09:32', 'Website enquiry: wants the full H7, H11, 9005 and 9006 list in 75W with carton quantities.'),
      products('2026-12-11 09:40', ['X421', 'X423', 'X427', 'X428'], 'From the website enquiry'),
      call('2026-12-18 09:10', 'Buys container loads of filters and wipers from China already, so import is no problem. Price list sent after the call; she compares offers in January.'),
    ],
  },

  // --- Europe (Chen Jie) ---
  {
    name: 'Hartley Motor Factors Ltd', rep: 'Chen Jie', created: '2026-03-12 15:30',
    type: 'Lead', source: 'Website', business: 'Wholesaler',
    country: 'GB', city: 'Leeds', state: 'West Yorkshire', address: 'Unit 9, Holbeck Beck Trade Park', postalCode: 'LS11 9XE',
    domain: 'hartleymotorfactors.co.uk', email: 'trade@hartleymotorfactors.co.uk', phone: '+44 113 496 0127',
    steps: [
      contact('2026-03-12 15:36', { name: 'Simon Hartley', title: 'Director', email: 'simon@hartleymotorfactors.co.uk', mobile: '+44 7700 900127' }),
      call('2026-03-16 16:30', 'Four trade counters in Yorkshire. Needs W5W bulbs without dashboard warnings for interior and number plate lights. Explained that our headlight bulbs have no ECE approval; he only wants them for show and off-road customers.'),
      products('2026-03-16 16:52', ['T127'], 'Trade counter pack of 10'),
      set('2026-03-16 16:55', { type: 'Prospect', grade: 'B' }),
      note('2026-04-17 16:10', 'Order for 5,000 pieces of T127 in trade packs of 10. Deposit received.'),
      set('2026-04-17 16:16', { type: 'Customer', notes: 'T127 in trade packs of 10. Headlight kits only with the "off-road use only" sticker on the box.' }),
      contact('2026-04-20 15:45', { name: 'Janet Moorhouse', title: 'Purchase ledger', email: 'accounts@hartleymotorfactors.co.uk', phone: '+44 113 496 0129' }),
      call('2026-07-21 16:20', 'T127 reorder of 8,000 pieces. Also takes 100 pairs of X321 for off-road and show cars, with the sticker on the box.'),
      products('2026-07-21 16:40', ['X321'], 'Off-road use only sticker on the box'),
      set('2026-07-21 16:44', { grade: 'A' }),
      meeting('2026-09-10T11:00+02:00', 'Met Simon at Automechanika in Frankfurt. He plans a fifth trade counter in Hull next spring and wants a ready-made opening stock list from us.'),
      note('2026-12-11 16:45', 'Sent the opening stock proposal for Hull: T127 and the two most common canceller types.'),
      products('2026-12-11 16:52', ['C621', 'C624'], 'Proposed for the Hull opening stock'),
    ],
  },
  {
    name: 'Nordlicht Fahrzeugtechnik GmbH', rep: 'Chen Jie', created: '2026-04-14 15:10',
    type: 'Lead', source: 'Website', business: 'Distributor',
    country: 'DE', city: 'Hamburg', address: 'Billhafenring 27', postalCode: '22113',
    domain: 'nordlicht-fahrzeugtechnik.de', email: 'einkauf@nordlicht-fahrzeugtechnik.de', phone: '+49 40 66969 381',
    steps: [
      contact('2026-04-14 15:16', { name: 'Jens Petersen', title: 'Head of purchasing', email: 'j.petersen@nordlicht-fahrzeugtechnik.de', phone: '+49 40 66969 384' }),
      products('2026-04-14 15:22', ['LM-053', 'T127'], 'BMW show car and interior range'),
      call('2026-04-16 16:00', 'Supplies BMW specialists. Interested in the H8 markers for show cars and in W5W bulbs for interiors. Asked for the CE and RoHS certificates.'),
      set('2026-04-16 16:21', { type: 'Prospect', grade: 'C' }),
      note('2026-04-17 15:05', 'Certificates sent together with samples of LM-053 and T127.'),
      note('2026-06-11 16:30', 'Samples approved. Order for 150 pairs of LM-053 and 2,000 pieces of T127.'),
      set('2026-06-11 16:35', { type: 'Customer', grade: 'B', notes: 'Every invoice needs the CE and RoHS references of the products on it.' }),
      call('2026-10-22 15:40', 'LM-053 sells steadily. Two customers fitted them to E90 cars, where the H8 base does not fit. We agreed to add a fitment table to the box.'),
      note('2026-12-03 16:00', 'Fitment table for LM-053 approved by Jens. It will be printed from the next order.'),
    ],
  },
  {
    name: 'Distri-Lum Auto SAS', rep: 'Zhang Min', created: '2026-05-27 15:20',
    type: 'Lead', source: 'Cold call', business: 'Distributor',
    country: 'FR', city: 'Saint-Denis', state: 'Île-de-France', postalCode: '93200',
    domain: 'distri-lum-auto.fr', email: 'achats@distri-lum-auto.fr', phone: '+33 1 99 00 47 12',
    steps: [
      contact('2026-05-27 15:26', { name: 'Olivier Marchand', title: 'Purchasing manager', email: 'o.marchand@distri-lum-auto.fr' }),
      call('2026-05-28 16:15', 'Open to a second source for signal bulbs. Prefers to work with one contact for Europe.'),
      transfer('2026-05-29 09:30', 'Chen Jie'),
      call('2026-06-04 15:50', 'Introduced myself. He wants the 7440 and 7443 bulbs in amber as well as white; for now we only offer them in white.'),
      products('2026-06-04 16:05', ['A903-7440-43570W', 'A904-7443-43570W'], 'White only; also asked for amber'),
      set('2026-06-04 16:08', { type: 'Prospect', grade: 'C' }),
      note('2026-09-22 16:10', 'He is staying with the current supplier for this year. Contact again when an amber version is available.'),
    ],
  },
  {
    name: 'Pennine 4x4 Centre Ltd', rep: 'Chen Jie', created: '2026-06-16 16:05',
    type: 'Lead', source: 'Referral', business: 'Retailer',
    country: 'GB', city: 'Manchester', address: '14 Ashburton Sidings', postalCode: 'M17 1RR',
    domain: 'pennine4x4centre.co.uk', email: 'info@pennine4x4centre.co.uk', phone: '+44 161 496 0183',
    notes: 'Referred by Hartley Motor Factors.',
    steps: [
      contact('2026-06-16 16:11', { name: 'Gareth Lomax', title: 'Owner', email: 'gareth@pennine4x4centre.co.uk', mobile: '+44 7700 900183' }),
      call('2026-06-18 16:40', 'Prepares Land Rovers for green-laning and pay-and-play sites. Wants white rock lights, no colours.'),
      products('2026-06-18 16:55', ['R812'], 'White only'),
      set('2026-06-18 16:58', { type: 'Prospect', grade: 'C' }),
      note('2026-07-28 15:55', 'Order for 30 kits of R812, sent by air with samples for Hartley.'),
      set('2026-07-28 16:00', { type: 'Customer' }),
      call('2026-11-12 17:00', '21 kits fitted, no complaints. He reorders when the shop opens again after the winter break.'),
    ],
  },
  {
    name: 'Västkust Fordonsbelysning AB', rep: 'Chen Jie', created: '2026-08-11 15:15',
    type: 'Lead', source: 'Website', business: 'Distributor',
    country: 'SE', city: 'Göteborg', address: 'Ringögatan 58', postalCode: '417 07',
    domain: 'vastkustfordonsbelysning.se', email: 'order@vastkustfordonsbelysning.se', phone: '+46 31 390 06 42',
    steps: [
      contact('2026-08-11 15:21', { name: 'Annika Sjöberg', title: 'Product manager', email: 'annika.sjoberg@vastkustfordonsbelysning.se', mobile: '+46 70 174 06 42' }),
      products('2026-08-11 15:28', ['R812', 'T127'], 'For snowmobile trailers and tow trucks'),
      call('2026-08-13 15:45', 'Equips tow trucks and trailers. White rock lights would serve as ground lighting around the vehicle. IP67 is enough, but she needs the lowest working temperature in writing.'),
      set('2026-08-13 16:02', { type: 'Prospect', grade: 'B' }),
      note('2026-08-14 14:50', 'Sent a statement of the -25 °C working temperature for R812 with two sample kits.'),
      note('2026-10-14 16:20', 'Order for 80 kits of R812 and 1,000 pieces of T127. Needed before the winter season.'),
      set('2026-10-14 16:26', { type: 'Customer' }),
      note('2026-11-20 15:30', 'Shipment delivered to Göteborg, all cartons complete.'),
      call('2026-12-21 15:35', 'Kits are being installed on 12 tow trucks. She will share photos and a first reorder in February.'),
    ],
  },
  {
    name: 'Brandt & Keller Autoteile GmbH', rep: 'Chen Jie', created: '2026-09-08T14:20+02:00',
    type: 'Lead', source: 'Exhibition', business: 'Wholesaler',
    country: 'DE', city: 'Frankfurt am Main', state: 'Hessen', address: 'Cassellastraße 41', postalCode: '60386',
    domain: 'brandt-keller-autoteile.de', email: 'info@brandt-keller-autoteile.de', phone: '+49 69 90009 214',
    steps: [
      contact('2026-09-08T14:25+02:00', { name: 'Sabine Keller', title: 'Managing director', email: 's.keller@brandt-keller-autoteile.de', phone: '+49 69 90009 215' }),
      meeting('2026-09-08T14:35+02:00', 'Met at Automechanika in Frankfurt. She would take an H7 range for road use at once, but only with ECE approval, which our bulbs do not have.'),
      visit('2026-09-11T10:00+02:00', 'Visited their warehouse in Fechenheim on the way to the airport. Workshop customers also buy interior and licence plate bulbs, so T127 is a realistic start.'),
      products('2026-09-11T10:40+02:00', ['T127'], 'Start with interior lights'),
      set('2026-09-11T10:44+02:00', { type: 'Prospect', grade: 'B' }),
      note('2026-10-13 15:40', 'Sent 50 pieces of T127 for a trial with three workshops.'),
      call('2026-11-26 16:10', 'Workshops are happy with T127. She asked for a price for 3,000 pieces with a German label.'),
      note('2026-12-04 14:30', 'Quote and German label draft sent. Decision expected in mid-January.'),
    ],
  },
  {
    name: 'Phares de la Confluence SARL', rep: 'Chen Jie', created: '2026-09-09T15:30+02:00',
    type: 'Lead', source: 'Exhibition', business: 'Retailer',
    country: 'FR', city: 'Lyon', state: 'Auvergne-Rhône-Alpes', postalCode: '69007',
    domain: 'phares-confluence.fr', email: 'contact@phares-confluence.fr', phone: '+33 4 65 71 20 46',
    steps: [
      contact('2026-09-09T15:34+02:00', { name: 'Camille Roux', title: 'Co-owner', email: 'camille@phares-confluence.fr', mobile: '+33 6 39 98 20 46' }),
      meeting('2026-09-09T15:45+02:00', 'Met at Automechanika in Frankfurt. Restores BMW headlights and wants LED markers for customers who show their cars.'),
      products('2026-09-09T15:55+02:00', ['LM-053'], 'For E92 headlight restorations'),
      note('2026-10-15 15:10', 'Two sample pairs of LM-053 shipped to Lyon.'),
      call('2026-11-10 16:25', 'Light output is good. The driver box is hard to place in some headlights, so she will test one more car before ordering.'),
      set('2026-11-10 16:41', { type: 'Prospect', grade: 'C' }),
    ],
  },
  {
    name: 'Wawel Moto-Światło sp. z o.o.', rep: 'Chen Jie', created: '2026-10-28 15:25',
    type: 'Lead', source: 'Website', business: 'Wholesaler',
    country: 'PL', city: 'Kraków', state: 'Małopolskie', address: 'ul. Płaszowska 112', postalCode: '30-713',
    domain: 'wawelmotoswiatlo.pl', email: 'biuro@wawelmotoswiatlo.pl',
    steps: [
      contact('2026-10-28 15:31', { name: 'Tomasz Zieliński', title: 'Import manager', email: 't.zielinski@wawelmotoswiatlo.pl' }),
      products('2026-10-28 15:38', ['A903-1156-W', 'A904-1157-43570W', 'T127'], 'Mixed first order'),
      note('2026-10-30 15:00', 'Sells mostly online. Wants a mixed carton of signal and W5W bulbs, and photos without our logo for the shop pages.'),
      call('2026-11-17 16:35', 'Photos received and approved. He asked whether each bulb type can have its own barcode; yes, we print them on the inner box.'),
      set('2026-11-17 16:50', { type: 'Prospect', grade: 'B' }),
      note('2026-12-18 15:20', 'Proforma invoice sent for a mixed order of 2,400 pieces. Waiting for the deposit.'),
    ],
  },
  {
    name: 'Bexley Bulb Company Ltd', rep: 'Chen Jie', created: '2026-12-02 16:15',
    type: 'Lead', source: 'Website', business: 'Retailer',
    country: 'GB', city: 'London', postalCode: 'DA5 1LX',
    domain: 'bexleybulbcompany.co.uk', email: 'sales@bexleybulbcompany.co.uk', phone: '+44 20 7946 0518',
    steps: [
      contact('2026-12-02 16:20', { name: 'Imran Sheikh', title: 'Owner', email: 'imran@bexleybulbcompany.co.uk' }),
      note('2026-12-02 16:28', 'Online bulb shop. Asked for a price on 200 pieces of T127 and whether we deliver small quantities by courier.'),
      products('2026-12-02 16:32', ['T127'], 'Small courier quantity'),
      call('2026-12-07 17:05', 'Courier freight makes 200 pieces too expensive for him. Suggested buying from Hartley Motor Factors in Leeds, or 1,000 pieces direct. He is thinking about it.'),
    ],
  },
  {
    name: 'Carbery Motor Parts Ltd', rep: 'Chen Jie', created: '2026-12-16 15:50',
    type: 'Lead', source: 'Website', business: 'Retailer',
    country: 'IE', city: 'Skibbereen', state: 'Co. Cork',
    domain: 'carberymotorparts.ie', email: 'parts@carberymotorparts.ie', phone: '+353 20 912 4471',
    steps: [
      contact('2026-12-16 15:55', { name: 'Aoife Collins', title: 'Shop manager', email: 'aoife@carberymotorparts.ie' }),
      note('2026-12-16 16:02', 'Website enquiry about LED bulbs for tractors. Asked which bases she needs and whether the tractors are 12V.'),
      call('2026-12-22 16:30', 'All 12V, mostly H4. She understands the bulbs are for field work and not for the road. X320 is the right starting point; quote to follow.'),
      products('2026-12-22 16:42', ['X320'], 'Tractors, field work only'),
    ],
  },

  // --- Rest of the world (Huang Lin) ---
  {
    name: 'Rimal Al Khaleej Auto Parts Trading LLC', rep: 'Huang Lin', created: '2026-04-16 10:40',
    type: 'Lead', source: 'Exhibition', business: 'Wholesaler',
    country: 'AE', city: 'Sharjah', address: 'Industrial Area 6, Warehouse 18',
    domain: 'rimalkhaleejparts.ae', email: 'purchase@rimalkhaleejparts.ae',
    steps: [
      contact('2026-04-16 10:46', { name: 'Faisal Rahman', title: 'Purchasing manager', email: 'faisal@rimalkhaleejparts.ae' }),
      meeting('2026-04-16 11:00', 'Met at our Canton Fair stand. Re-exports to Oman and East Africa. Wants the strongest H4 and H11 bulbs and asked about fan life in heat and dust.'),
      products('2026-04-16 11:25', ['X1520', 'X1523'], '100W range'),
      visit('2026-04-20 10:00', 'Faisal visited our factory in Guangzhou after the fair and saw the ageing test for the 100W range. Took six sample pairs with him.'),
      set('2026-04-20 11:30', { type: 'Prospect', grade: 'B' }),
      note('2026-05-28 14:20', 'Order for 600 pairs of X1520 and 400 pairs of X1523. Deposit received.'),
      set('2026-05-28 14:26', { type: 'Customer', notes: 'Plain brown cartons with a base label in English and Arabic. Ships by sea to Jebel Ali.' }),
      call('2026-09-16 15:30', 'Reorder of 1,000 pairs of X1520. Oman sells more H4 than expected.'),
      set('2026-09-16 15:41', { grade: 'A' }),
      meeting('2026-10-16 10:30', 'Met again at the Canton Fair. He wants X1527 for pickups as a third model, with 200 pairs to start.'),
      products('2026-10-16 10:52', ['X1527'], 'Trial of 200 pairs'),
      note('2026-12-17 14:35', 'The reorder and the X1527 trial cleared customs at Jebel Ali. He expects to place the next order before Ramadan.'),
    ],
  },
  {
    name: 'Red Gum 4WD Accessories Pty Ltd', rep: 'Huang Lin', created: '2026-04-17 14:05',
    type: 'Lead', source: 'Exhibition', business: 'Distributor',
    country: 'AU', city: 'Dandenong South', state: 'VIC', address: '33 Nathan Yard Road', postalCode: '3175',
    domain: 'redgum4wd.com.au', email: 'orders@redgum4wd.com.au', phone: '+61 3 7010 4826',
    steps: [
      contact('2026-04-17 14:10', { name: 'Steve Kalafatis', title: 'General manager', email: 'steve@redgum4wd.com.au', mobile: '+61 491 570 156' }),
      meeting('2026-04-17 14:20', 'Met at our Canton Fair stand. Supplies 4WD shops in Victoria and Tasmania. Their current rock lights corrode after beach driving; the IP68 rating of R820 got his attention.'),
      products('2026-04-17 14:42', ['R820'], 'IP68 kit for beach driving'),
      set('2026-04-17 14:45', { type: 'Prospect', grade: 'B' }),
      call('2026-06-10 11:30', 'Sample kit spent five weeks on a demo car with regular salt water. No corrosion and no water inside. Preparing the first order.'),
      note('2026-06-24 10:15', 'Order for 250 kits of R820. Deposit received.'),
      set('2026-06-24 10:21', { type: 'Customer', notes: 'Main season is September to April. Orders must leave Guangzhou by August.' }),
      contact('2026-06-25 09:30', { name: 'Megan Doyle', title: 'Warehouse and imports', email: 'megan@redgum4wd.com.au', phone: '+61 3 7010 4829' }),
      call('2026-08-05 10:45', 'Reorder of 400 kits of R820 before the season. Adding 65W H4 bulbs for older Land Cruisers used off-road.'),
      products('2026-08-05 11:02', ['X320'], 'Older Land Cruisers, off-road use'),
      set('2026-08-05 11:06', { grade: 'A' }),
      note('2026-10-21 09:50', 'Everything arrived in Melbourne on time. One kit had a missing remote; sent by courier.'),
      call('2026-12-14 11:20', 'Best spring they have had with rock lights. Megan is counting stock and plans one more order in January.'),
    ],
  },
  {
    name: 'Iluminación Automotriz del Bajío S.A. de C.V.', rep: 'Huang Lin', created: '2026-07-14 09:15',
    type: 'Lead', source: 'Website', business: 'Distributor',
    country: 'MX', city: 'León', state: 'Guanajuato', address: 'Blvd. Hilario Medina 4120', postalCode: '37290',
    domain: 'iluminacionbajio.com.mx', email: 'compras@iluminacionbajio.com.mx',
    steps: [
      contact('2026-07-14 09:21', { name: 'Alejandra Muñoz', title: 'Purchasing manager', email: 'amunoz@iluminacionbajio.com.mx' }),
      call('2026-07-16 09:10', 'Supplies accessory shops in Guanajuato and Jalisco. H4 is the base she sells most. Wants two price levels, so we suggested X320 and X420.'),
      products('2026-07-16 09:35', ['X320', 'X420'], 'Two price levels in H4'),
      set('2026-07-16 09:38', { type: 'Prospect', grade: 'B' }),
      note('2026-08-27 10:40', 'Samples approved. She needs Spanish instructions and a NOM label on every box before she can import.'),
      note('2026-10-23 14:05', 'Spanish instruction sheet finished. The importer is checking the NOM label text.'),
      call('2026-12-10 09:25', 'Label text is with their customs broker. If it is approved, the first order is 500 pairs of X320 and 200 pairs of X420.'),
    ],
  },
  {
    name: 'Capricorn Auto Electrical Pty Ltd', rep: 'Li Wei', created: '2026-08-18 14:40',
    type: 'Lead', source: 'Referral', business: 'Retailer',
    country: 'AU', city: 'Rockhampton', state: 'QLD', address: '7 Gladstone Service Lane', postalCode: '4700',
    domain: 'capricornautoelectrical.com.au', email: 'workshop@capricornautoelectrical.com.au', phone: '+61 7 7010 3195',
    notes: 'Referred by Red Gum 4WD Accessories, who do not deliver to Queensland.',
    steps: [
      contact('2026-08-18 14:46', { name: 'Leanne Porter', title: 'Owner', email: 'leanne@capricornautoelectrical.com.au', mobile: '+61 491 570 157' }),
      note('2026-08-18 14:55', 'The enquiry came in through the general mailbox. Australia is Huang Lin\'s region, so I am handing this over.'),
      transfer('2026-08-18 15:00', 'Huang Lin'),
      call('2026-08-20 11:15', 'Workshop for mining and cattle station vehicles, 12V and 24V. Wants white rock lights and H4 bulbs that accept both voltages.'),
      products('2026-08-20 11:30', ['R812', 'X420'], '12V and 24V vehicles'),
      set('2026-08-20 11:33', { type: 'Prospect', grade: 'C' }),
      note('2026-09-23 10:20', 'Order for 40 kits of R812 and 60 pairs of X420.'),
      set('2026-09-23 10:25', { type: 'Customer' }),
      call('2026-11-25 11:40', 'Mine site has asked for 20 more vehicles to be fitted. Reorder expected in January.'),
      set('2026-11-25 11:52', { grade: 'B' }),
    ],
  },
  {
    name: 'Highveld Motor Lighting (Pty) Ltd', rep: 'Huang Lin', created: '2026-10-19 11:10',
    type: 'Lead', source: 'Exhibition', business: 'Distributor',
    country: 'ZA', city: 'Johannesburg', state: 'Gauteng', address: '52 Denver Foundry Street', postalCode: '2094',
    domain: 'highveldmotorlighting.co.za', email: 'imports@highveldmotorlighting.co.za',
    steps: [
      contact('2026-10-19 11:16', { name: 'Thabo Molefe', title: 'Import manager', email: 'thabo@highveldmotorlighting.co.za' }),
      meeting('2026-10-19 11:30', 'Met at our Canton Fair stand on the last day. Looking for a full 75W range because many of their trucks run on 24V.'),
      products('2026-10-19 11:48', ['X420', 'X421', 'X427'], '75W range for 12V and 24V'),
      call('2026-11-11 15:10', 'Wants exclusive distribution in Gauteng. Told him we can discuss it after the first two orders.'),
      set('2026-11-11 15:26', { type: 'Prospect', grade: 'B' }),
      note('2026-12-07 14:45', 'Samples of all three models left by courier. Test results expected in January.'),
    ],
  },
  {
    name: 'Luz do Vale Autopeças Ltda', rep: 'Huang Lin', created: '2026-11-16 09:05',
    type: 'Lead', source: 'Cold call', business: 'Wholesaler', grade: 'C',
    country: 'BR', city: 'São José dos Campos', state: 'SP', postalCode: '12230-000',
    domain: 'luzdovaleautopecas.com.br', email: 'compras@luzdovaleautopecas.com.br',
    steps: [
      contact('2026-11-16 09:11', { name: 'Renata Siqueira', title: 'Buyer', email: 'renata@luzdovaleautopecas.com.br' }),
      call('2026-11-18 09:20', 'Buys from an importer in São Paulo at the moment and has no import licence of their own. Would need to go through a trading company.'),
      note('2026-11-18 09:35', 'Sent the catalog. Follow up in February, when they review suppliers.'),
    ],
  },
  {
    name: 'Swan River Auto Parts Pty Ltd', rep: 'Huang Lin', created: '2026-12-08 10:30',
    type: 'Lead', source: 'Website', business: 'Wholesaler',
    country: 'AU', city: 'Welshpool', state: 'WA', postalCode: '6106',
    domain: 'swanriverautoparts.com.au', email: 'buyer@swanriverautoparts.com.au', phone: '+61 8 7010 2764',
    steps: [
      contact('2026-12-08 10:36', { name: 'Craig Nunn', title: 'Buyer', email: 'craig@swanriverautoparts.com.au', mobile: '+61 491 570 158' }),
      note('2026-12-08 10:45', 'Website enquiry about 6-pod rock light kits. Western Australia is not covered by Red Gum, so we can supply directly.'),
      products('2026-12-08 10:50', ['R821'], 'From the website enquiry'),
      call('2026-12-15 14:10', 'He wants one R821 kit to show his two largest shops. Sample leaves this week.'),
    ],
  },
];
