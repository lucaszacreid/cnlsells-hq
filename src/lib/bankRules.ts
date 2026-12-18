/** Lines from an earlier, misread PDF upload (amounts cut at the thousands, fees on their own line). */
export const MISREAD = `description like '%Completed Main%' or description like 'Fee:%'`;

// Suggests what each bank transaction is. The user can always change it before recording.

export const EXP_KEYWORDS: [RegExp, string][] = [
  [/royal ?mail|post ?office|parcel ?force|evri|hermes|dpd|yodel|inpost|parcel2go|shipping|logistics|courier/i, 'Postage & shipping'],
  [/tiktok shop seller|tiktok ads|whatnot fee|stripe fee/i, 'Platform & payment fees'],
  [/packaging|mailing bags|boxes|tape|ribbon|label|zebra|dymo|rajapack/i, 'Packaging & postage supplies'],
  [/anthropic|claude sub|adobe|canva|shopify|google|microsoft|apple\.com|icloud|chatgpt|openai|anthropic|claude|capcut|notion|vercel|github|zoom|slack|dropbox/i, 'Software & subscriptions'],
  [/\bee\b|vodafone|o2|three|giffgaff|bt\b|virgin media|sky\b|plusnet|talktalk/i, 'Phone & internet'],
  [/rent|landlord|storage|unit\b|big yellow|safestore/i, 'Rent & premises'],
  [/octopus|british gas|edf|e\.on|ovo|scottish power|water/i, 'Utilities'],
  [/meta|facebook|instagram|promote|advert/i, 'Marketing & promotion'],
  [/shell|bp\b|esso|texaco|fuel|petrol|uber|bolt|trainline|scotrail|\bspt\b|subway|parking|ringgo|lothian|first bus/i, 'Travel & vehicle'],
  [/accountant|burgoyne|companies house|legal|solicitor/i, 'Accountancy & legal'],
  [/revolut business fee|plan fee|\bfee\b|\bcharges?\b|interest|monthly plan|account fee/i, 'Bank charges'],
  [/insurance|hiscox|simply business|axa|aviva/i, 'Insurance'],
  [/amazon|amzn|argos|currys|ikea|b&q|screwfix|the range|poundland|home bargains|b&m|wilko|staples|ryman|hobbycraft/i, 'Office & sundries'],
];

export const FOOD = /waitrose|starbucks|costa|greggs|pret|mcdonald|kfc|subway sandwich|tesco|asda|sainsbury|morrisons|lidl|aldi|co-?op|m&s simply|grill|cafe|coffee|deliveroo|just eat|uber \*?eats|the mess/i;

export type Ctx = { suppliers: { id: number; supplier: string; owed: number }[]; customers: { id: number; name: string; business: string; owed: number }[];
  people: { id: number; name: string }[]; directors?: string[]; overheads: { id: number; name: string; amount_pence: number }[] };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(ltd|limited|uk|plc|llp|the)\b/g, '').replace(/\s+/g, ' ').trim();
const STOP = new Set(['wholesale', 'trading', 'supplies', 'supply', 'group', 'company', 'clothing', 'fashion', 'kids', 'store', 'shop', 'limited', 'services']);
const mentions = (desc: string, name: string) => {
  const n = norm(name), d = ' ' + norm(desc) + ' ';
  if (n.length >= 3 && d.includes(' ' + n + ' ')) return true;
  // otherwise any distinctive word of the name (4+ letters, not a generic word) as a whole word
  return n.split(' ').some(w => w.length >= 4 && !STOP.has(w) && d.includes(' ' + w + ' '));
};

/** Returns a suggestion like "exp:Postage & shipping", "stock:12", "tiktok" … plus a short reason. */
export function suggest(t: { description: string; amount_pence: number }, c: Ctx): { value: string; why: string } {
  const d = t.description, inn = t.amount_pence > 0, amt = Math.abs(t.amount_pence);
  if (/tiktok|bytedance/i.test(d) && inn) return { value: 'tiktok', why: 'TikTok in the description' };
  if (/whatnot/i.test(d) && inn) return { value: 'whatnot', why: 'Whatnot in the description' };
  if (/hmrc|hm revenue/i.test(d)) return { value: 'tax', why: 'HMRC' };
  if (/transfer to savings|savings|own account|pot\b|to pot|from pot/i.test(d)) return { value: 'transfer', why: 'looks like a transfer between your own accounts' };
  if (/director|loan|dividend|drawings/i.test(d)) return { value: 'director', why: 'looks like a director payment' };
  if (/cash at|atm|cash withdrawal/i.test(d) && !inn) return { value: 'cash', why: 'cash taken out: say what it paid for' };
  const toName = (d.match(/^(?:To|From)\s+([^•]+?)\s*(?:•|$)/i) || [])[1]?.trim() || '';
  if (inn) {
    const cu = c.customers.filter(x => mentions(d, x.name) || (x.business && mentions(d, x.business))).sort((a, b) => Math.abs(a.owed - amt) - Math.abs(b.owed - amt))[0];
    if (cu) return { value: `cust:${cu.id}`, why: `from wholesale customer ${cu.name}` };
    if (/refund|reversal|returned/i.test(d)) return { value: 'refund', why: 'refund' };
    if (c.directors?.some(n => toName && norm(toName) === norm(n))) return { value: 'director', why: 'from a director' };
    const payer = (d.match(/money added from\s+([^•]+)/i) || [])[1]?.trim() || toName;
    if (payer) return { value: 'wnew', why: `looks like a wholesale customer paying (${payer})` };
    return { value: '', why: '' };
  }
  if (toName && c.directors?.some(n => norm(toName) === norm(n))) return { value: 'director', why: `paid to director ${toName}: set to an expense if it was a business cost` };
  const st = c.suppliers.filter(x => mentions(d, x.supplier)).sort((a, b) => Math.abs(a.owed - amt) - Math.abs(b.owed - amt))[0];
  if (st) return { value: `stock:${st.id}`, why: `paying stock supplier ${st.supplier}` };
  const oh = c.overheads.find(x => mentions(d, x.name) || Math.abs(x.amount_pence - amt) <= 1 && mentions(d, x.name.split(' ')[0]));
  if (oh) return { value: `oh:${oh.id}`, why: `regular cost: ${oh.name}` };
  if (/\bstock\b|wholesale|clothing limited|trading ltd/i.test(d)) return { value: 'stockpay', why: 'stock payment: upload the invoice so it can be matched' };
  const pe = c.people.find(x => mentions(d, x.name) || mentions(d, x.name.split(' ').at(-1) || ''));
  if (pe) return { value: `team:${pe.id}`, why: `paying ${pe.name}` };
  if (toName && /work|wages?|shift|hour|pay(ment)?\b|bags?\b|packing/i.test(d)) return { value: 'teamnew', why: `paying ${toName} for work` };
  if (FOOD.test(d)) return { value: 'personal', why: 'food & drink: usually a personal cost, not the business' };
  for (const [re, cat] of EXP_KEYWORDS) if (re.test(d)) return { value: `exp:${cat}`, why: 'from the description' };
  return { value: '', why: '' };
}

const RESELLER_KINDS = new Set(['tiktok', 'whatnot', 'wnew', 'cust', 'stock', 'stockpay']);
/** Academy version: a payment mentioning a parent's or player's name is that family's fees; reseller-only suggestions are dropped. */
export function suggestAcademy(t: { description: string; amount_pence: number }, c: Ctx & { players?: { id: number; first_name: string; last_name: string; parent_name: string; owed: number }[] }) {
  if (t.amount_pence > 0 && c.players?.length) {
    const hit = c.players.filter(p => (p.parent_name && mentions(t.description, p.parent_name)) || mentions(t.description, `${p.first_name} ${p.last_name}`.trim()) || (p.last_name && p.last_name.length >= 4 && mentions(t.description, p.last_name)))
      .sort((a, b) => (b.owed > 0 ? 1 : 0) - (a.owed > 0 ? 1 : 0) || Math.abs(a.owed - t.amount_pence) - Math.abs(b.owed - t.amount_pence))[0];
    if (hit) return { value: `fee:${hit.id}`, why: `looks like fees for ${hit.first_name}${hit.parent_name ? ` (from ${hit.parent_name})` : ''}` };
  }
  const s = suggest(t, c);
  return RESELLER_KINDS.has(s.value.split(':')[0]) ? { value: '', why: '' } : s;
}
