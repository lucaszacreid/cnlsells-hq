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
  room_id: /^room id$/i, title: /^room title$/i, start: /^start time$/i, end: /^end time$/i, duration: /^duration$/i,
  gmv: /gmv$/i, items: /items sold/i, orders: /^attributed orders$/i, customers: /^customers$/i, views: /^views$/i, impressions: /^impressions$/i,
  followers: /^new followers$/i, likes: /^likes$/i, comments: /^comments$/i, shares: /^shares$/i,
};

export function parseLiveExport(text: string): { rows: LiveRow[]; errors: string[] } {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  const errors: string[] = [];
  const hi = lines.findIndex(l => /room id/i.test(l) && /start time/i.test(l));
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
    const start = g('start');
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
