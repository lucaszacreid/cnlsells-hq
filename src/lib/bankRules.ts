// Suggests what each bank transaction is. The user can always change it before recording.

export const EXP_KEYWORDS: [RegExp, string][] = [
  [/royal ?mail|post ?office|parcel ?force|evri|hermes|dpd|yodel|inpost|parcel2go|shipping/i, 'Postage & shipping'],
  [/packaging|mailing bags|boxes|tape|ribbon|label|zebra|dymo|rajapack/i, 'Packaging & postage supplies'],
  [/adobe|canva|shopify|google|microsoft|apple\.com|icloud|chatgpt|openai|anthropic|claude|capcut|notion|vercel|github|zoom|slack|dropbox/i, 'Software & subscriptions'],
  [/\bee\b|vodafone|o2|three|giffgaff|bt\b|virgin media|sky\b|plusnet|talktalk/i, 'Phone & internet'],
  [/rent|landlord|storage|unit\b|big yellow|safestore/i, 'Rent & premises'],
  [/octopus|british gas|edf|e\.on|ovo|scottish power|water/i, 'Utilities'],
  [/meta|facebook|instagram|tiktok ads|promote|advert/i, 'Marketing & promotion'],
  [/shell|bp\b|esso|texaco|fuel|petrol|uber|trainline|scotrail|parking|ringgo|lothian|first bus/i, 'Travel & vehicle'],
  [/accountant|burgoyne|companies house|legal|solicitor/i, 'Accountancy & legal'],
  [/fee|charge|interest|monthly plan|account fee/i, 'Bank charges'],
  [/insurance|hiscox|simply business|axa|aviva/i, 'Insurance'],
  [/amazon|amzn|argos|currys|ikea|b&q|screwfix|tesco|asda|sainsbury|morrisons|lidl|aldi|poundland|home bargains|b&m|wilko|staples|ryman/i, 'Office & sundries'],
];

export type Ctx = { suppliers: { id: number; supplier: string; owed: number }[]; customers: { id: number; name: string; business: string; owed: number }[];
  people: { id: number; name: string }[]; overheads: { id: number; name: string; amount_pence: number }[] };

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
  if (inn) {
    const cu = c.customers.filter(x => mentions(d, x.name) || (x.business && mentions(d, x.business))).sort((a, b) => Math.abs(a.owed - amt) - Math.abs(b.owed - amt))[0];
    if (cu) return { value: `cust:${cu.id}`, why: `from wholesale customer ${cu.name}` };
    if (/refund|reversal|returned/i.test(d)) return { value: 'refund', why: 'refund' };
    return { value: '', why: '' };
  }
  const st = c.suppliers.filter(x => mentions(d, x.supplier)).sort((a, b) => Math.abs(a.owed - amt) - Math.abs(b.owed - amt))[0];
  if (st) return { value: `stock:${st.id}`, why: `paying stock supplier ${st.supplier}` };
  const oh = c.overheads.find(x => mentions(d, x.name) || Math.abs(x.amount_pence - amt) <= 1 && mentions(d, x.name.split(' ')[0]));
  if (oh) return { value: `oh:${oh.id}`, why: `regular cost: ${oh.name}` };
  const pe = c.people.find(x => mentions(d, x.name) || mentions(d, x.name.split(' ').at(-1) || ''));
  if (pe) return { value: `team:${pe.id}`, why: `paying ${pe.name}` };
  for (const [re, cat] of EXP_KEYWORDS) if (re.test(d)) return { value: `exp:${cat}`, why: 'from the description' };
  return { value: '', why: '' };
}
