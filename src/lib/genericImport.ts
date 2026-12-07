// Universal paste reader: finds rows that have a date and some numbers, whatever the layout.
// Used for Whatnot show exports and anything else that isn't a known format.

export type Tok = { raw: string; v: number; kind: 'money' | 'pct' | 'int' | 'dec' };
export type GRow = { date: string; title: string; nums: Tok[] };
export type Field = 'gross' | 'net' | 'items' | 'views' | 'ignore';

const MON: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
const DATE_RES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/\b(\d{4})-(\d{2})-(\d{2})\b/, m => `${m[1]}-${m[2]}-${m[3]}`],
  [/\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\b/, m => `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`],
  [/\b(\d{1,2})(?:st|nd|rd|th)? (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{4})\b/i, m => `${m[3]}-${MON[m[2].slice(0, 3).toLowerCase()]}-${m[1].padStart(2, '0')}`],
];
const NUM = /^[-–]?[£$€]?\d[\d,]*(\.\d+)?%?$/;
const tok = (raw: string): Tok => {
  const v = Number(raw.replace(/[£$€,%–]/g, '').replace(/^-/, '-'));
  const kind = raw.endsWith('%') ? 'pct' : /[£$€]/.test(raw) ? 'money' : raw.includes('.') ? 'dec' : 'int';
  return { raw, v: Number.isFinite(v) ? v : 0, kind };
};
const findDate = (s: string) => { for (const [re, f] of DATE_RES) { const m = s.match(re); if (m) return { iso: f(m), at: m.index!, len: m[0].length }; } return null; };
const isJunk = (s: string) => /^(show thumbnail|thumbnail|view|details|more|edit|delete|share)$/i.test(s.trim());

export function parseGeneric(text: string): { rows: GRow[]; platform: 'whatnot' | 'tiktok' | 'other' } {
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  const rows: GRow[] = [];
  let pendingTitle = '', cur: GRow | null = null;
  for (const line of lines) {
    const d = findDate(line);
    if (d) {
      const before = line.slice(0, d.at).split(/\t+/).map(s => s.trim()).filter(s => s && !NUM.test(s) && !isJunk(s)).join(' ');
      const after = line.slice(d.at + d.len).split(/[\s\t]+/).filter(Boolean);
      cur = { date: d.iso, title: (before || pendingTitle).slice(0, 200), nums: after.filter(t => NUM.test(t)).map(tok) };
      rows.push(cur); pendingTitle = '';
      continue;
    }
    const parts = line.split(/[\s\t]+/).filter(Boolean);
    if (parts.length && parts.every(p => NUM.test(p))) { if (cur) cur.nums.push(...parts.map(tok)); continue; }
    if (isJunk(line)) { cur = null; continue; }
    // a line of words: the title of the next row
    cur = null; pendingTitle = line;
  }
  const platform = /show thumbnail|whatnot|givvy|giveaway/i.test(text) ? 'whatnot' : /room id|tiktok/i.test(text) ? 'tiktok' : 'other';
  return { rows: rows.filter(r => r.nums.some(n => n.kind === 'money')), platform };
}

/** Guess what each numbered column means from the first row's shape. */
export function guessFields(r: GRow | undefined): Field[] {
  if (!r) return [];
  const f: Field[] = r.nums.map(() => 'ignore');
  const money = r.nums.map((n, i) => (n.kind === 'money' ? i : -1)).filter(i => i >= 0);
  if (money[0] !== undefined) f[money[0]] = 'gross';
  if (money[1] !== undefined && r.nums[money[1]].v <= r.nums[money[0]].v && r.nums[money[1]].v > r.nums[money[0]].v * 0.4) f[money[1]] = 'net';
  const firstMoney = money[0] ?? r.nums.length;
  const ints = r.nums.map((n, i) => (n.kind === 'int' ? i : -1)).filter(i => i >= 0);
  const before = ints.filter(i => i < firstMoney), after = ints.filter(i => i > firstMoney);
  if (before.length) f[before[0]] = 'views';
  if (after.length) f[after[0]] = 'items';
  return f;
}
