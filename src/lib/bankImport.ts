// Reads business bank statements: CSV exports from any UK bank (pasted or uploaded), or text lines from a PDF statement.

export type BankRow = { date: string; description: string; amount_pence: number; balance_pence: number | null; ext_key: string };

const MON: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
export function toIsoDate(s: string, fallbackYear?: number): string {
  s = s.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-]([A-Za-z]{3})[a-z]*[\s\-,]*(\d{2,4})?/);
  if (m && MON[m[2].toLowerCase()]) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(fallbackYear ?? new Date().getFullYear()); return `${y}-${MON[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`; }
  return '';
}
const money = (s: string | undefined) => {
  if (s == null) return null;
  const t = String(s).trim(); if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || /^-|-$|^−/.test(t) || /\bDR\b/i.test(t);
  const n = Number(t.replace(/[£$€,()\s−\-]|CR|DR/gi, ''));
  return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : null;
};
function split(line: string, sep: string) {
  if (sep === '\t') return line.split('\t');
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) { const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { out.push(cur); cur = ''; } else cur += c; }
  out.push(cur); return out.map(x => x.trim());
}
const key = (r: { date: string; description: string; amount_pence: number }, n: number) => `bank:${r.date}:${r.amount_pence}:${r.description.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40)}:${n}`;
function withKeys(rows: Omit<BankRow, 'ext_key'>[]): BankRow[] {
  const seen = new Map<string, number>();
  return rows.map(r => { const k0 = key(r, 0); const n = seen.get(k0) ?? 0; seen.set(k0, n + 1); return { ...r, ext_key: key(r, n) }; });
}

/** CSV / pasted table with a header row. */
export function parseBankTable(text: string): { rows: BankRow[]; error?: string } {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  const hi = lines.findIndex(l => /date/i.test(l) && /(amount|paid in|paid out|money in|money out|debit|credit|value|in\b|out\b)/i.test(l));
  if (hi < 0) return { rows: [], error: 'No header row found (looking for columns like Date, Description, Amount or Paid in / Paid out).' };
  const sep = lines[hi].includes('\t') ? '\t' : lines[hi].includes(';') && !lines[hi].includes(',') ? ';' : ',';
  const h = split(lines[hi], sep).map(x => x.toLowerCase());
  const find = (...res: RegExp[]) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
  const iDate = find(/^(transaction |posting |value )?date$/, /date/);
  const iDesc = [find(/counter ?party|payee|^name$|merchant/), find(/description|details|narrative|memo/), find(/reference|^ref/)].filter(i => i >= 0);
  const iAmt = find(/^amount|amount \(|^value$|^gbp amount/);
  const iIn = find(/paid in|money in|credit|^in$|deposits?/), iOut = find(/paid out|money out|debit|^out$|withdrawals?/);
  const iBal = find(/balance/);
  if (iDate < 0 || (iAmt < 0 && iIn < 0 && iOut < 0)) return { rows: [], error: 'Could not find the date and amount columns.' };
  const rows: Omit<BankRow, 'ext_key'>[] = [];
  for (const line of lines.slice(hi + 1)) {
    const c = split(line, sep);
    const date = toIsoDate(c[iDate] ?? '');
    if (!date) continue;
    let amt: number | null = null;
    if (iAmt >= 0) amt = money(c[iAmt]);
    else { const a = money(c[iIn]) ?? 0, b = money(c[iOut]) ?? 0; amt = Math.abs(a) - Math.abs(b); }
    if (amt == null || amt === 0) continue;
    const description = [...new Set(iDesc.map(i => c[i]).filter(Boolean))].join(' · ').replace(/\s+/g, ' ').slice(0, 250) || '(no description)';
    rows.push({ date, description, amount_pence: amt, balance_pence: iBal >= 0 ? money(c[iBal]) : null });
  }
  return { rows: withKeys(rows) };
}

/** Text lines from a PDF statement: date … description … amount … balance. The direction (in/out) comes from the change in balance. */
export function parseBankLines(lines: string[]): { rows: BankRow[]; error?: string } {
  const yearHint = Number((lines.join(' ').match(/\b(20\d{2})\b/) || [])[1]) || new Date().getFullYear();
  const AMT = /^[£]?\d{1,3}(,\d{3})*\.\d{2}$|^[£]?\d+\.\d{2}$/;
  const raw: { date: string; description: string; amounts: number[] }[] = [];
  let lastDate = '';
  for (const line of lines) {
    const tokens = line.trim().split(/\s+/);
    const head = tokens.slice(0, 3).join(' ');
    const d = toIsoDate(head, yearHint);
    let rest = tokens;
    if (d) { lastDate = d; const m = head.match(/^(\S+(?:\s+[A-Za-z]{3,9})?(?:\s+\d{2,4})?)/); rest = line.trim().slice((m?.[1] ?? '').length).trim().split(/\s+/); }
    else if (!lastDate) continue;
    const amts: number[] = []; while (rest.length && AMT.test(rest[rest.length - 1].replace(/CR|DR/i, ''))) amts.unshift(Math.round(Number(rest.pop()!.replace(/[£,]|CR|DR/gi, '')) * 100));
    if (!amts.length) continue;
    const desc = rest.join(' ').trim();
    if (/balance (brought|carried) forward|opening balance|closing balance/i.test(desc)) { raw.push({ date: d || lastDate, description: '__BAL__', amounts: amts }); continue; }
    if (!desc) continue;
    raw.push({ date: d || lastDate, description: desc.slice(0, 250), amounts: amts });
  }
  const rows: Omit<BankRow, 'ext_key'>[] = [];
  let prevBal: number | null = null;
  for (const r of raw) {
    if (r.description === '__BAL__') { prevBal = r.amounts.at(-1)!; continue; }
    const bal = r.amounts.length >= 2 ? r.amounts.at(-1)! : null;
    const amtAbs = r.amounts.length >= 2 ? r.amounts.at(-2)! : r.amounts[0];
    let amt = -amtAbs; // default: money out
    if (bal != null && prevBal != null) amt = bal - prevBal; // trust the balance movement
    else if (/credit|received|transfer from|payment from|faster payment in|tiktok|whatnot|refund/i.test(r.description)) amt = amtAbs;
    if (bal != null) prevBal = bal;
    if (amt !== 0) rows.push({ date: r.date, description: r.description, amount_pence: amt, balance_pence: bal });
  }
  return rows.length ? { rows: withKeys(rows) } : { rows: [], error: 'No transactions found in that PDF. If it is a scan, download the statement as CSV from your banking app instead.' };
}
