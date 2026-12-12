// Parses the TikTok Shop LIVE performance export (pasted from Excel as tab-separated text, or CSV).

export type LiveRow = {
  room_id: string; title: string; date: string; start_at: string; end_at: string; duration_mins: number;
  gross_pence: number; items_sold: number; orders: number; customers: number; views: number; impressions: number;
  new_followers: number; likes: number; comments: number; shares: number;
};

function splitLine(line: string, sep: string): string[] {
  if (sep === '\t') return line.split('\t');
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}
const num = (v?: string) => { const n = Number(String(v ?? '').replace(/[£$€,%\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const money = (v?: string) => Math.round(num(v) * 100);
const mins = (v?: string) => { const m = String(v ?? '').match(/(?:(\d+)h)?\s*(?:(\d+)m)?/); return m ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : 0; };

const COLS: Record<string, RegExp> = {
  room_id: /^(room id|live id|id)$/i, title: /^(room title|live|live name|live title|title)$/i, start: /^start time$/i, end: /^end time$/i, duration: /^duration$/i,
  gmv: /gmv$/i, items: /items sold|attributed item/i, orders: /^attributed orders$/i, customers: /^customers$/i, views: /^views$/i, impressions: /^impressions$/i,
  followers: /^new followers$/i, likes: /^likes$/i, comments: /^comments$/i, shares: /^shares$/i,
};

export function parseLiveExport(text: string): { rows: LiveRow[]; errors: string[] } {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  const errors: string[] = [];
  const hi = lines.findIndex(l => /(room id|\bid\b)/i.test(l) && /start time/i.test(l));
  if (hi < 0) { const h = parseLiveHistoryText(text); if (h.length) return { rows: h, errors: [] }; }
  if (hi < 0) return { rows: [], errors: ['Could not find the header row. Copy the whole table including the "Room ID, Room Title, Start Time…" row.'] };
  const sep = lines[hi].includes('\t') ? '\t' : ',';
  const head = splitLine(lines[hi], sep).map(h => h.trim());
  const idx: Record<string, number> = {};
  for (const [k, re] of Object.entries(COLS)) idx[k] = head.findIndex(h => re.test(h));
  if (idx.gmv < 0) idx.gmv = head.findIndex(h => /gmv/i.test(h) && !/hour/i.test(h));
  for (const need of ['room_id', 'start', 'gmv']) if (idx[need] < 0) errors.push(`Missing column: ${need.replace('_', ' ')}`);
  if (errors.length) return { rows: [], errors };
  const rows: LiveRow[] = [];
  for (const line of lines.slice(hi + 1)) {
    const c = splitLine(line, sep).map(x => x.trim());
    const g = (k: string) => (idx[k] >= 0 ? c[idx[k]] ?? '' : '');
    const room = g('room_id').replace(/\D/g, '');
    const start = normStart(g('start'));
    if (!room || !/^\d{4}-\d{2}-\d{2}/.test(start)) { if (line.trim()) errors.push(`Skipped a line that didn't look like a stream: "${line.slice(0, 40)}…"`); continue; }
    const date = start.slice(0, 10);
    rows.push({
      room_id: room, title: g('title') || `Live ${new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`, date, start_at: start, end_at: g('end'), duration_mins: mins(g('duration')),
      gross_pence: money(g('gmv')), items_sold: Math.round(num(g('items'))), orders: Math.round(num(g('orders'))), customers: Math.round(num(g('customers'))),
      views: Math.round(num(g('views'))), impressions: Math.round(num(g('impressions'))), new_followers: Math.round(num(g('followers'))),
      likes: Math.round(num(g('likes'))), comments: Math.round(num(g('comments'))), shares: Math.round(num(g('shares'))),
    });
  }
  return { rows, errors };
}

/** "20:47 12/11/2026", "12/11/2026 20:47", "2026/12/11 20:47" → "2026-12-11 20:47". TikTok LIVE Manager writes dates month first. */
export function normStart(v: string): string {
  v = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v;
  let m = v.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})\s*(\d{1,2}:\d{2})?/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}${m[4] ? ' ' + m[4] : ''}`;
  const t = (v.match(/\b(\d{1,2}:\d{2})(?::\d{2})?\b/) || [])[1] || '';
  m = v.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) { let mo = Number(m[1]), d = Number(m[2]); if (mo > 12) [mo, d] = [d, mo]; return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}${t ? ' ' + t : ''}`; }
  return v;
}

/** The LIVE history page in TikTok LIVE Manager / Streamer Desktop, selected and copied straight from the browser. */
export function parseLiveHistoryText(text: string): LiveRow[] {
  const t = text.replace(/\r/g, '');
  const ids = [...t.matchAll(/ID:\s*(\d{12,})/g)];
  const rows: LiveRow[] = [];
  ids.forEach((m, i) => {
    const prevEnd = i === 0 ? 0 : (ids[i - 1].index! + ids[i - 1][0].length);
    const before = t.slice(prevEnd, m.index!);
    const after = t.slice(m.index! + m[0].length, i + 1 < ids.length ? ids[i + 1].index! : t.length);
    // title = the last text lines just before "ID:" (skip the previous row's trailing numbers / "LIVE dashboard")
    const tl = before.split(/\n|\t/).map(x => x.trim()).filter(x => x && !/^(LIVE dashboard|[\d.,]+K?|£[\d,.]+|Duration.*|\d{1,2}:\d{2}.*|LIVE|LIVE i.*|Start time.*|Attributed.*|Views.*|Action|Metrics|Export)$/i.test(x));
    const title = tl.slice(-2).join(' ').replace(/\s+/g, ' ').trim();
    const st = after.match(/(\d{1,2}:\d{2})\s+(\d{1,2}\/\d{1,2}\/\d{4})/) || after.match(/(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})/);
    if (!st) return;
    const start = normStart(st[0]);
    const du = after.match(/Duration\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/i);
    const rest = after.slice(after.indexOf(du ? du[0] : st[0]) + (du ? du[0] : st[0]).length);
    const gm = rest.match(/£\s?([\d,]+(?:\.\d+)?)/);
    const afterG = gm ? rest.slice(rest.indexOf(gm[0]) + gm[0].length) : rest;
    const nums = afterG.split(/\s+/).filter(Boolean);
    const k = (x?: string) => { if (!x) return 0; const n = Number(x.replace(/[,K]/gi, '')); return Math.round(/k$/i.test(x) ? n * 1000 : n) || 0; };
    rows.push({ room_id: m[1], title: title || 'TikTok LIVE', date: start.slice(0, 10), start_at: start, end_at: '', duration_mins: du ? Number(du[1] || 0) * 60 + Number(du[2] || 0) : 0,
      gross_pence: gm ? Math.round(Number(gm[1].replace(/,/g, '')) * 100) : 0, items_sold: k(nums[0]), orders: 0, customers: 0, views: k(nums[1]), impressions: 0,
      new_followers: 0, likes: 0, comments: 0, shares: 0 });
  });
  return rows.filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && (r.gross_pence > 0 || r.items_sold > 0));
}
