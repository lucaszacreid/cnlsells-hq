// Parses Whatnot payout history copied from the Whatnot seller app/site, e.g.
// "-£40.35 Bank account 19 Nov 2026 at 18:44 GMT Completed 20 Nov 2026 at 08:14 GMT Completed"

export type Payout = { amount_pence: number; date: string; initiated_at: string; completed_at: string; status: string; ext_key: string };

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
const iso = (d: string, mon: string, y: string) => `${y}-${MONTHS[mon.slice(0, 3).toLowerCase()]}-${d.padStart(2, '0')}`;

export function looksLikeWhatnot(text: string) { return /£\s?[\d,]+\.\d{2}\s*Bank account/i.test(text); }

export function parseWhatnot(text: string): { rows: Payout[]; errors: string[] } {
  const t = text.replace(/\s+/g, ' ');
  const DT = String.raw`(\d{1,2}) ([A-Za-z]{3,9}) (\d{4}) at (\d{1,2}:\d{2})(?: ?(?:GMT|BST|UTC))?`;
  const re = new RegExp(String.raw`(-?)£\s?([\d,]+\.\d{2})\s*Bank account\s*${DT}\s*(Completed|Pending|Processing|Failed|Cancelled|In progress)?\s*(?:${DT})?`, 'gi');
  const rows: Payout[] = [];
  for (const m of t.matchAll(re)) {
    const amount = Math.round(Number(m[2].replace(/,/g, '')) * 100);
    const [d1, m1, y1, h1] = [m[3], m[4], m[5], m[6]];
    if (!MONTHS[m1.slice(0, 3).toLowerCase()]) continue;
    const date = iso(d1, m1, y1);
    const completed = m[8] ? `${iso(m[8], m[9], m[10])} ${m[11]}` : '';
    rows.push({ amount_pence: amount, date, initiated_at: `${date} ${h1}`, completed_at: completed, status: (m[7] || (completed ? 'Completed' : '')).replace(/^\w/, c => c.toUpperCase()), ext_key: `whatnot:${date}T${h1}:${amount}` });
  }
  const errors = rows.length ? [] : ['No Whatnot payouts found. Copy the payout list including the amounts, "Bank account" and dates.'];
  return { rows, errors };
}
