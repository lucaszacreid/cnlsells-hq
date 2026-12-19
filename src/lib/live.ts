import 'server-only';
import { db } from './db';
import { BLENDED } from './finance';

const DEAD = new Set(['CANCELLED', 'CANCEL', 'UNPAID']);

export async function blendedCpu() {
  const [r] = await db().unsafe(`select round(${BLENDED})::int c`);
  return Number(r?.c) || 0;
}

export async function currentSession() {
  const [s] = await db()`select * from live_sessions where ended_at is null order by started_at desc limit 1`;
  return s as any;
}

/** Everything the live screen shows for one session. */
export async function sessionStats(s: any) {
  const orders = await db()`select * from live_orders where session_id = ${s.id} order by created_at desc`;
  const fee = Number(s.fee_pct) / 100, cpu = Number(s.cpu_pence) || 0;
  const breakEven = cpu ? Math.ceil(cpu / (1 - fee)) : 0;
  const rows = orders.map((o: any) => {
    const live = !DEAD.has(String(o.status).toUpperCase());
    const gross = Number(o.subtotal_pence), fees = Math.round(gross * fee), cost = cpu * Number(o.items);
    const each = Math.round(gross / Math.max(1, Number(o.items)));
    return { id: o.order_id, at: new Date(o.created_at).toISOString(), buyer: o.buyer, title: o.title, items: Number(o.items), status: o.status, live,
      gross, fees, cost, profit: gross - fees - cost, under: live && breakEven > 0 && each < breakEven };
  });
  const ok = rows.filter(r => r.live);
  const sum = (k: 'gross' | 'fees' | 'cost' | 'profit' | 'items') => ok.reduce((a, r) => a + r[k], 0);
  const end = s.ended_at ? new Date(s.ended_at) : new Date();
  const hours = Math.max(1 / 60, (end.getTime() - new Date(s.started_at).getTime()) / 3600e3);
  const last15 = ok.filter(r => end.getTime() - new Date(r.at).getTime() < 15 * 60e3);
  const t = { items: sum('items'), gross: sum('gross'), fees: sum('fees'), cost: sum('cost'), profit: sum('profit') };
  // ---- prompts from the sales feed ----
  const events = await db()`select kind, at from live_events where session_id = ${s.id} order by at desc`;
  const nowMs = end.getTime(), mins = hours * 60;
  const lastSale = ok[0] ? (nowMs - new Date(ok[0].at).getTime()) / 60e3 : mins;
  const prompts: { tone: 'go' | 'warn' | 'info'; text: string }[] = [];
  if (!s.ended_at && mins >= 5 && lastSale >= 4) prompts.push({ tone: 'warn', text: `No sale for ${Math.floor(lastSale)} minutes. Run a giveaway or a flash deal to wake the room up.` });
  const perQuarter = mins > 0 ? t.items / (mins / 15) : 0;
  if (!s.ended_at && mins >= 30 && last15.reduce((a, r) => a + r.items, 0) < perQuarter * 0.5) prompts.push({ tone: 'warn', text: `Sales have halved in the last 15 minutes. Time for a giveaway, or move to a stronger lot.` });
  const l15 = last15.reduce((a, r) => a + r.items, 0);
  const l15avg = l15 ? last15.reduce((a, r) => a + r.gross, 0) / l15 : 0;
  if (breakEven && l15 >= 5 && l15avg < breakEven * 1.25) prompts.push({ tone: 'warn', text: `Prices are slipping: £${(l15avg / 100).toFixed(2)} an item over the last 15 minutes, close to break-even (£${(breakEven / 100).toFixed(2)}). Raise the start price or switch to Buy Now.` });
  const lastGive = events.find((e: any) => e.kind === 'giveaway');
  if (!s.ended_at && mins >= 20 && (!lastGive || (nowMs - new Date(lastGive.at).getTime()) / 60e3 >= 30) && !prompts.length) prompts.push({ tone: 'info', text: `${lastGive ? 'It has been 30+ minutes since the last giveaway' : 'No giveaway yet'}. Viewers are most likely to stay for one in the first half hour and when sales dip.` });
  // buyers with 2+ items: bundle candidates
  const byBuyer = new Map<string, { items: number; spend: number }>();
  for (const r of ok) if (r.buyer) { const b = byBuyer.get(r.buyer) ?? { items: 0, spend: 0 }; b.items += r.items; b.spend += r.gross; byBuyer.set(r.buyer, b); }
  const multi = [...byBuyer.entries()].filter(([, b]) => b.items >= 2).sort((a, b) => b[1].items - a[1].items);
  if (multi.length) prompts.push({ tone: 'go', text: `Bundle chance: ${multi.slice(0, 3).map(([n, b]) => `${n} (${b.items} items, £${(b.spend / 100).toFixed(0)})`).join(', ')}. Offer them a bundle deal on their next pick.` });
  // pace against your usual items per minute (last 10 TikTok streams with a length)
  const [usual] = await db()`select avg(items_sold::numeric / nullif(duration_mins,0)) r from (select items_sold, duration_mins from streams where coalesce(platform,'tiktok')='tiktok' and duration_mins > 30 order by date desc limit 10) x`;
  const expected = Number(usual?.r || 0) * mins;
  const pace = expected > 5 ? t.items / expected - 1 : null;
  const repeatShare = byBuyer.size ? multi.length / byBuyer.size : 0;

  return {
    events: events.map((e: any) => ({ kind: e.kind, at: new Date(e.at).toISOString() })),
    prompts, pace, repeatShare, buyers: byBuyer.size,
    session: { id: s.id, title: s.title, startedAt: new Date(s.started_at).toISOString(), endedAt: s.ended_at ? new Date(s.ended_at).toISOString() : null, practice: s.practice, cpu, feePct: Number(s.fee_pct), breakEven },
    totals: { ...t, orders: ok.length, cancelled: rows.length - ok.length, margin: t.gross ? t.profit / t.gross : 0, perHour: Math.round(t.profit / hours), avgItem: t.items ? Math.round(t.gross / t.items) : 0,
      under: ok.filter(r => r.under).length, last15Items: last15.reduce((a, r) => a + r.items, 0), last15Avg: last15.length ? Math.round(last15.reduce((a, r) => a + r.gross, 0) / Math.max(1, last15.reduce((a, r) => a + r.items, 0))) : 0, minutes: Math.round(hours * 60) },
    feed: rows.slice(0, 40),
  };
}
