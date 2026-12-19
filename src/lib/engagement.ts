import 'server-only';
import { db } from './db';

/** Per-stream engagement figures from the LIVE stats saved on each stream. */
export type Eng = { id: number; date: string; title: string; start: string; mins: number; views: number; items: number; gross: number; profit: number | null;
  commentRate: number | null; engagement: number | null; per1k: number | null; conversion: number | null; followersHr: number | null; giveaways: number; bundles: number; lift: number | null };

const n = (v: any) => Number(v) || 0;
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

export async function engagementRows(limit = 120): Promise<Eng[]> {
  const rows = await db()`select id, date::text date, title, start_at, duration_mins, views, likes, comments, shares, new_followers, customers, orders, items_sold, gross_pence, fees_pence, cogs_pence,
      coalesce(giveaways,0) giveaways, coalesce(bundles,0) bundles, giveaway_lift
    from streams where coalesce(platform,'tiktok') = 'tiktok' order by date desc, id desc limit ${limit}`;
  return rows.map((r: any) => {
    const views = n(r.views), mins = n(r.duration_mins), gross = n(r.gross_pence);
    return { id: r.id, date: r.date, title: r.title || 'Stream', start: String(r.start_at || ''), mins, views, items: n(r.items_sold), gross,
      profit: r.cogs_pence != null ? gross - n(r.fees_pence) - n(r.cogs_pence) : null,
      commentRate: ratio(n(r.comments), views), engagement: ratio(n(r.likes) + n(r.comments) + n(r.shares), views),
      per1k: views ? (gross / views) * 1000 : null, conversion: ratio(n(r.customers) || n(r.orders), views),
      followersHr: mins ? (n(r.new_followers) / mins) * 60 : null, giveaways: n(r.giveaways), bundles: n(r.bundles), lift: r.giveaway_lift != null ? Number(r.giveaway_lift) : null };
  });
}

const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
export const METRICS = [
  { k: 'commentRate', label: 'Comments per viewer', fmt: (v: number) => (v * 100).toFixed(1) + '%' },
  { k: 'engagement', label: 'Engagement (likes, comments, shares per viewer)', fmt: (v: number) => (v * 100).toFixed(0) + '%' },
  { k: 'per1k', label: 'Sales per 1,000 views', fmt: (v: number) => '£' + (v / 100).toFixed(0) },
  { k: 'conversion', label: 'Viewers who bought', fmt: (v: number) => (v * 100).toFixed(1) + '%' },
  { k: 'followersHr', label: 'New followers an hour', fmt: (v: number) => v.toFixed(0) },
] as const;

export function averages(rows: Eng[]) {
  return Object.fromEntries(METRICS.map(m => [m.k, avg(rows.map(r => (r as any)[m.k]))])) as Record<string, number | null>;
}

/** 0–100: how this stream compares with your usual, averaged across the engagement measures (50 = normal). */
export function score(r: Eng, a: Record<string, number | null>) {
  const parts = METRICS.map(m => { const v = (r as any)[m.k], base = a[m.k]; return v != null && base ? Math.max(0, Math.min(2, v / base)) : null; }).filter((x): x is number => x != null);
  return parts.length ? Math.round((parts.reduce((x, y) => x + y, 0) / parts.length) * 50) : null;
}

/** Plain-English patterns, only where there are enough streams on both sides to mean something. */
export function patterns(rows: Eng[]) {
  const out: string[] = [];
  const withV = rows.filter(r => r.views > 0 && r.mins > 0);
  if (withV.length < 6) return out;
  const hour = (r: Eng) => Number((r.start.match(/(\d{1,2}):\d{2}/) || [])[1] ?? NaN);
  const groups: [string, (r: Eng) => boolean][] = [['evening (6pm or later)', r => hour(r) >= 18], ['daytime (before 6pm)', r => hour(r) < 18]];
  const ph = (xs: Eng[]) => avg(xs.map(r => (r.profit ?? r.gross * 0.45) / (r.mins / 60)));
  const [ev, day] = groups.map(([, f]) => withV.filter(f));
  if (ev.length >= 3 && day.length >= 3) { const a = ph(ev)!, b = ph(day)!; const best = a > b ? 'Evening' : 'Daytime'; const d = Math.abs(a - b) / Math.min(a, b); if (d > 0.1) out.push(`${best} streams make ${Math.round(d * 100)}% more profit an hour (${ev.length} evening vs ${day.length} daytime streams).`); }
  const long = withV.filter(r => r.mins >= 240), short = withV.filter(r => r.mins < 240);
  if (long.length >= 3 && short.length >= 3) { const a = avg(long.map(r => r.engagement)), b = avg(short.map(r => r.engagement)); if (a && b) out.push(a < b * 0.9 ? `Engagement drops on streams over 4 hours (${Math.round((1 - a / b) * 100)}% lower). A giveaway around the 3-hour mark can lift it.` : `Long streams hold engagement well, so length isn't hurting you.`); }
  const sorted = [...withV].filter(r => r.engagement != null).sort((a, b) => b.engagement! - a.engagement!);
  if (sorted.length >= 8) { const q = Math.floor(sorted.length / 4), top = sorted.slice(0, q), bot = sorted.slice(-q); const a = avg(top.map(r => r.per1k)), b = avg(bot.map(r => r.per1k)); if (a && b && a > b * 1.1) out.push(`Your most engaged streams take ${Math.round((a / b - 1) * 100)}% more per 1,000 views than your least engaged. Chat drives sales, so keep the comments going.`); }
  const gw = rows.filter(r => r.lift != null);
  if (gw.length >= 3) { const l = avg(gw.map(r => r.lift))!; out.push(l > 0.05 ? `Giveaways lift sales by about ${Math.round(l * 100)}% in the 15 minutes after them (${gw.length} streams). Use them when sales go quiet.` : `Giveaways aren't lifting sales yet (${gw.length} streams). Try them at a different point, or keep them for building followers.`); }
  else out.push('Tap “Giveaway now” on the live screen each time you run one. After 3 streams the system shows whether they lift sales.');
  const bn = rows.filter(r => r.bundles > 0), nb = rows.filter(r => r.bundles === 0 && r.items > 0);
  if (bn.length >= 3 && nb.length >= 3) { const a = avg(bn.map(r => r.gross / Math.max(1, r.items))), b = avg(nb.map(r => r.gross / Math.max(1, r.items))); if (a && b) out.push(`Streams with bundle offers average £${(a / 100).toFixed(2)} an item vs £${(b / 100).toFixed(2)} without.`); }
  return out;
}

/** Items sold in the 15 minutes after each giveaway vs the 15 before, averaged: e.g. 0.2 = 20% more. */
export async function giveawayLift(sessionId: number) {
  const evs = await db()`select at from live_events where session_id = ${sessionId} and kind = 'giveaway'`;
  if (!evs.length) return null;
  const lifts: number[] = [];
  for (const e of evs) {
    const [r] = await db()`select coalesce(sum(items) filter (where created_at between ${e.at}::timestamptz - interval '15 minutes' and ${e.at}),0)::int b,
      coalesce(sum(items) filter (where created_at > ${e.at} and created_at <= ${e.at}::timestamptz + interval '15 minutes'),0)::int a
      from live_orders where session_id = ${sessionId} and upper(status) not in ('CANCELLED','CANCEL','UNPAID')`;
    if (r.b > 0) lifts.push(r.a / r.b - 1);
  }
  return lifts.length ? lifts.reduce((x, y) => x + y, 0) / lifts.length : null;
}
