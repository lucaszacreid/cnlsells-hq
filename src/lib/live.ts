import 'server-only';
import { db } from './db';
import { BLENDED } from './finance';
import { costResolver, platformFees, SOURCE_LABEL, type Line, type CostSource } from './costing';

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
  const cpu = Number(s.cpu_pence) || 0;
  const fees = await platformFees();
  const feeOf = (platform: string) => platform === 'tiktok' || !platform ? { pct: Number(s.fee_pct), fixed: 0 } : fees[platform] ?? { pct: Number(s.fee_pct), fixed: 0 };
  const breakEven = cpu ? Math.ceil(cpu / (1 - Number(s.fee_pct) / 100)) : 0;
  const resolve = await costResolver(s.id, cpu);
  const bySource: Record<string, number> = {};
  const rows = orders.map((o: any) => {
    const live = !DEAD.has(String(o.status).toUpperCase());
    const gross = Number(o.subtotal_pence), n = Math.max(1, Number(o.items));
    const lines: Line[] = Array.isArray(o.lines) && o.lines.length ? o.lines : [{ name: o.title, qty: n, price: Math.round(gross / n) }];
    const f = feeOf(o.platform);
    let cost = 0, under = false; const srcs = new Set<CostSource>();
    for (const l of lines) {
      const c = resolve(l); cost += c.each * (l.qty || 1); srcs.add(c.source);
      if (live) bySource[c.source] = (bySource[c.source] || 0) + (l.qty || 1);
      const be = c.each ? Math.ceil((c.each + f.fixed / Math.max(1, lines.length)) / (1 - f.pct / 100)) : 0;
      if (live && be && (l.price || 0) < be) under = true;
    }
    const fee = Math.round(gross * f.pct / 100) + (gross > 0 ? f.fixed : 0);
    return { id: o.order_id, at: new Date(o.created_at).toISOString(), buyer: o.buyer, title: o.title, items: n, status: o.status, live, platform: o.platform || 'tiktok',
      gross, fees: fee, cost, profit: gross - fee - cost, under, costedBy: [...srcs].map(x => SOURCE_LABEL[x]).join(', ') };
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
    costing: (() => { const total = Object.values(bySource).reduce((a, b) => a + b, 0) || 0; const exact = (bySource.sku || 0) + (bySource.lots || 0) + (bySource.rule || 0);
      return { total, exactShare: total ? exact / total : 0, bySource: Object.entries(bySource).map(([k, v]) => ({ source: SOURCE_LABEL[k as CostSource], items: v })), missing: bySource.none || 0 }; })(),
    lots: (await db()`select id, lot_from, lot_to, cost_pence, label from session_lots where session_id = ${s.id} order by lot_from`).map((l: any) => ({ id: l.id, from: l.lot_from, to: l.lot_to, cost: Number(l.cost_pence), label: l.label })),
    platforms: [...new Set(rows.filter(r => r.live).map(r => r.platform))],
    session: { id: s.id, title: s.title, startedAt: new Date(s.started_at).toISOString(), endedAt: s.ended_at ? new Date(s.ended_at).toISOString() : null, practice: s.practice, cpu, feePct: Number(s.fee_pct), breakEven },
    totals: { ...t, orders: ok.length, cancelled: rows.length - ok.length, margin: t.gross ? t.profit / t.gross : 0, perHour: Math.round(t.profit / hours), avgItem: t.items ? Math.round(t.gross / t.items) : 0,
      under: ok.filter(r => r.under).length, last15Items: last15.reduce((a, r) => a + r.items, 0), last15Avg: last15.length ? Math.round(last15.reduce((a, r) => a + r.gross, 0) / Math.max(1, last15.reduce((a, r) => a + r.items, 0))) : 0, minutes: Math.round(hours * 60) },
    feed: rows.slice(0, 40),
  };
}

import { giveawayLift } from './engagement';

/** Closes a session and, if it had sales, saves it into Sales as a stream. Returns the new stream id, if any. */
export async function finishSession(id: number, endAt?: Date) {
  const [s] = await db()`select * from live_sessions where id = ${id}`;
  if (!s || s.ended_at) return null;
  await db()`update live_sessions set ended_at = ${endAt ?? new Date()} where id = ${id}`;
  const [done] = await db()`select * from live_sessions where id = ${id}`;
  const st = await sessionStats(done);
  if (s.practice || st.totals.orders === 0) return null;
  const local = new Date(new Date(s.started_at).toLocaleString('en-US', { timeZone: 'Europe/London' }));
  const p2 = (n: number) => String(n).padStart(2, '0');
  const date = `${local.getFullYear()}-${p2(local.getMonth() + 1)}-${p2(local.getDate())}`;
  const [r] = await db()`insert into streams (date, title, platform, source, items_sold, orders, gross_pence, fees_pence, cogs_pence, start_at, duration_mins, notes)
    values (${date}, ${s.title}, 'tiktok', 'live', ${st.totals.items}, ${st.totals.orders}, ${st.totals.gross}, ${st.totals.fees}, ${st.totals.cost},
      ${date + ' ' + p2(local.getHours()) + ':' + p2(local.getMinutes())}, ${st.totals.minutes},
      ${'Saved from the live profit screen' + (s.auto ? ' (started and ended automatically)' : '') + '. Fees are estimated at ' + s.fee_pct + '%: replace them with the settlement figures when they arrive.'}) returning id`;
  const [ev] = await db()`select count(*) filter (where kind = 'giveaway')::int g, count(*) filter (where kind = 'bundle')::int b from live_events where session_id = ${id}`;
  await db()`update streams set giveaways = ${ev.g}, bundles = ${ev.b}, giveaway_lift = ${await giveawayLift(id)} where id = ${r.id}`;
  await db()`update live_sessions set stream_id = ${r.id} where id = ${id}`;
  return r.id as number;
}

const QUIET_MIN = 20;
/** Ends a real session after 20 minutes without an order (60 if it never had one). Safe to call often. */
export async function autoEnd() {
  const s = await currentSession();
  if (!s || s.practice) return;
  const [last] = await db()`select max(created_at) t from live_orders where session_id = ${s.id}`;
  const lastAt = last?.t ? new Date(last.t) : null;
  const idle = (Date.now() - (lastAt ?? new Date(s.started_at)).getTime()) / 60e3;
  if ((lastAt && idle >= QUIET_MIN) || (!lastAt && idle >= 60)) await finishSession(s.id, lastAt ? new Date(lastAt.getTime() + 5 * 60e3) : undefined);
}

/** Starts a session by itself when an order comes from a LIVE room (or a burst of 5 orders in 10 minutes) and none is open. */
export async function autoStart(orderAt: Date, isLive: boolean) {
  if (Date.now() - orderAt.getTime() > 30 * 60e3) return; // only react to fresh orders
  await autoEnd();
  if (await currentSession()) return;
  const [burst] = await db()`select count(*)::int n, min(created_at) first from live_orders where session_id is null and created_at >= ${new Date(orderAt.getTime() - 10 * 60e3)}`;
  if (!isLive && burst.n < 5) return;
  const [st] = await db()`select fee_pct from settings where id = 1`;
  const cpu = await blendedCpu();
  const start = new Date(Math.min(orderAt.getTime(), burst.first ? new Date(burst.first).getTime() : orderAt.getTime()) - 60e3);
  const title = 'TikTok LIVE ' + start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  const [s] = await db()`insert into live_sessions (title, cpu_pence, fee_pct, started_at, auto) values (${title}, ${cpu}, ${Number(st?.fee_pct) || 5.1}, ${start}, true) returning id`;
  await db()`update live_orders set session_id = ${s.id} where session_id is null and created_at >= ${start}`;
}
