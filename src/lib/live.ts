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
  return {
    session: { id: s.id, title: s.title, startedAt: new Date(s.started_at).toISOString(), endedAt: s.ended_at ? new Date(s.ended_at).toISOString() : null, practice: s.practice, cpu, feePct: Number(s.fee_pct), breakEven },
    totals: { ...t, orders: ok.length, cancelled: rows.length - ok.length, margin: t.gross ? t.profit / t.gross : 0, perHour: Math.round(t.profit / hours), avgItem: t.items ? Math.round(t.gross / t.items) : 0,
      under: ok.filter(r => r.under).length, last15Items: last15.reduce((a, r) => a + r.items, 0), last15Avg: last15.length ? Math.round(last15.reduce((a, r) => a + r.gross, 0) / Math.max(1, last15.reduce((a, r) => a + r.items, 0))) : 0, minutes: Math.round(hours * 60) },
    feed: rows.slice(0, 40),
  };
}
