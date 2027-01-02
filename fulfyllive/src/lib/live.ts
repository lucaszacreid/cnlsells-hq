import 'server-only';
import { db } from './db';

/* ---------- helpers ---------- */
export const londonDay = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const isCancelled = (s: string) => /cancel/i.test(s || '');
export const isUnpaid = (s: string) => /unpaid/i.test(s || '');
const LOT_RE = /\blot\s*#?\s*(\d{1,4})\b/i;
/** TikTok sometimes sends no display name, only a long number. Show something a packer can read. */
export const buyerName = (name: string, id?: string | null) => {
  const n = String(name || '').trim();
  if (n && !/^\d{8,}$/.test(n)) return n;
  const d = (n || id || '').replace(/\D/g, '');
  return d ? `Buyer ···${d.slice(-4)}` : 'Buyer';
};
const keyOf = (o: any) => (o.buyer_id ? `id:${o.buyer_id}` : `n:${String(o.buyer || '').trim().toLowerCase()}`);

export async function settings() { const [s] = await db()`select * from settings where id = 1`; return s as any; }
export async function currentStream() { const [s] = await db()`select * from streams where ended_at is null order by started_at desc limit 1`; return s as any; }

/* ---------- starting and ending ---------- */
export async function startStream(o: { title?: string; cpu?: number | null; practice?: boolean; at?: Date; auto?: boolean }) {
  const s = await settings();
  const cpu = o.cpu ?? Number(s.default_cpu_pence) ?? 0;
  const at = o.at ?? new Date();
  const title = o.title?.trim() || (o.practice ? 'Practice run' : 'Live ' + at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' }));
  const [st] = await db()`insert into streams (title, started_at, cpu_pence, cpu_set, fee_pct, practice, auto)
    values (${title}, ${at}, ${cpu || 0}, ${o.cpu != null}, ${Number(s.fee_pct) || 9}, ${!!o.practice}, ${!!o.auto}) returning *`;
  if (!o.practice) await db()`update orders set stream_id = ${st.id} where stream_id is null and not practice and created_at >= ${at}`;
  return st;
}

const QUIET_MIN = 20;
export async function autoEnd() {
  const s = await currentStream();
  if (!s || s.practice) return;
  const [last] = await db()`select max(created_at) t from orders where stream_id = ${s.id}`;
  const lastAt = last?.t ? new Date(last.t) : null;
  const idle = (Date.now() - (lastAt ?? new Date(s.started_at)).getTime()) / 60e3;
  if ((lastAt && idle >= QUIET_MIN) || (!lastAt && idle >= 60)) await db()`update streams set ended_at = ${lastAt ? new Date(lastAt.getTime() + 5 * 60e3) : new Date()} where id = ${s.id}`;
}

/** A LIVE order (or 5 orders in 10 minutes) with no stream open starts one. Its cost per item is flagged as not set yet. */
export async function autoStart(orderAt: Date, isLive: boolean) {
  if (Date.now() - orderAt.getTime() > 30 * 60e3) return;
  await autoEnd();
  if (await currentStream()) return;
  const [burst] = await db()`select count(*)::int n, min(created_at) first from orders where stream_id is null and not practice and created_at >= ${new Date(orderAt.getTime() - 10 * 60e3)}`;
  if (!isLive && burst.n < 5) return;
  const at = new Date(Math.min(orderAt.getTime(), burst.first ? new Date(burst.first).getTime() : orderAt.getTime()) - 60e3);
  await startStream({ at, auto: true });
}

/* ---------- lot numbers ---------- */
/** Each order gets a lot number: "Lot 12" in the listing name wins; otherwise the lot counter (Next ▶) if used this stream;
 *  otherwise the order it sold in (1, 2, 3…). Cancelled orders keep their number. */
async function assignLots(streamId: number) {
  const sql = db();
  const all: any[] = await sql`select order_id, created_at, title, lines, lot_no, lot_set from orders where stream_id = ${streamId} order by created_at, order_id`;
  const marks: any[] = await sql`select at, lot_no from lot_marks where stream_id = ${streamId} order by at, id`;
  const todo = all.filter(o => o.lot_no == null && !o.lot_set);
  const t = (o: any) => new Date(o.created_at).getTime();
  // the counter mark in force when an order came in
  const markFor = (o: any) => { let hit: any = null; for (const m of marks) { if (new Date(m.at).getTime() <= t(o)) hit = m; else break; } return hit?.lot_no ? hit : null; };
  // sales since that mark, before this one: the counter moves on by one with each sale
  const since = (m: any, o: any) => all.filter(x => t(x) >= new Date(m.at).getTime() && (t(x) < t(o) || (t(x) === t(o) && x.order_id < o.order_id))).length;
  let mx = all.reduce((v, o) => Math.max(v, Number(o.lot_no) || 0), 0);
  for (const o of todo) {
    const names = [o.title, ...(Array.isArray(o.lines) ? o.lines.map((l: any) => l?.name) : [])].filter(Boolean).join(' ');
    const m = LOT_RE.exec(names), mark = markFor(o);
    const lot = m ? Number(m[1]) : mark ? mark.lot_no + since(mark, o) : mx + 1;
    mx = Math.max(mx, lot); o.lot_no = lot;
    await sql`update orders set lot_no = ${lot} where order_id = ${o.order_id} and not lot_set`;
  }
  // keep "up next" on the counter in step with the sales
  const last = marks[marks.length - 1];
  if (last?.lot_no && todo.length) await sql`update streams set lot_now = ${last.lot_no + since(last, { created_at: new Date(8.64e15), order_id: '~' })} where id = ${streamId}`;
}

/* ---------- profit ---------- */
export async function streamStats(s: any) {
  await assignLots(s.id);
  const sql = db();
  const orders: any[] = await sql`select * from orders where stream_id = ${s.id} order by created_at desc, order_id desc`;
  const ranges: any[] = await sql`select id, lot_from, lot_to, cost_pence, label from stream_lots where stream_id = ${s.id} order by lot_from`;
  const cpu = Number(s.cpu_pence) || 0, fee = Number(s.fee_pct) || 0;
  const costOf = (lot: number | null) => { const r = lot != null ? ranges.find(x => lot >= x.lot_from && lot <= x.lot_to) : null; return r ? Number(r.cost_pence) : cpu; };
  const rows = orders.map(o => {
    const live = !isCancelled(o.status) && !isUnpaid(o.status);
    const gross = Number(o.subtotal_pence) || 0, n = Math.max(1, Number(o.items) || 1);
    const each = costOf(o.lot_no), cost = each * n, fees = Math.round(gross * fee / 100);
    const be = each ? Math.ceil(each / (1 - fee / 100)) : 0;
    return { id: o.order_id, at: new Date(o.created_at).toISOString(), buyer: buyerName(o.buyer, o.buyer_id), lot: o.lot_no, items: n, status: o.status || '', live,
      gross, fees, cost, profit: gross - fees - cost, under: live && be > 0 && gross / n < be };
  });
  const ok = rows.filter(r => r.live);
  const sum = (k: 'gross' | 'fees' | 'cost' | 'profit' | 'items') => ok.reduce((a, r) => a + r[k], 0);
  const end = s.ended_at ? new Date(s.ended_at) : new Date();
  const hours = Math.max(1 / 60, (end.getTime() - new Date(s.started_at).getTime()) / 3600e3);
  const t = { items: sum('items'), gross: sum('gross'), fees: sum('fees'), cost: sum('cost'), profit: sum('profit') };
  const buyers = new Set(ok.map(r => r.buyer)).size;
  return {
    stream: { id: s.id, title: s.title, startedAt: new Date(s.started_at).toISOString(), endedAt: s.ended_at ? new Date(s.ended_at).toISOString() : null,
      practice: s.practice, auto: s.auto, cpu, cpuSet: !!s.cpu_set, feePct: fee, breakEven: cpu ? Math.ceil(cpu / (1 - fee / 100)) : 0, lotNow: Number(s.lot_now) || 0 },
    ranges: ranges.map(r => ({ id: r.id, from: r.lot_from, to: r.lot_to, cost: Number(r.cost_pence), label: r.label })),
    totals: { ...t, orders: ok.length, cancelled: rows.length - ok.length, buyers, margin: t.gross ? t.profit / t.gross : 0, perHour: Math.round(t.profit / hours),
      avgItem: t.items ? Math.round(t.gross / t.items) : 0, under: ok.filter(r => r.under).length, minutes: Math.round(hours * 60) },
    feed: rows.slice(0, 60),
  };
}

/* ---------- bins ---------- */
export type BinItem = { orderId: string; at: string; lot: number | null; label: string; qty: number; status: string };
export type Bin = { no: number; buyer: string; packed: boolean; items: BinItem[]; unpaid: number; cancelled: number };

/** First time a buyer wins on a day they get the next bin; everything else they win that day goes in the same bin. */
export async function binBoard(day = londonDay()) {
  const sql = db();
  const open = await currentStream(); if (open) await assignLots(open.id);
  const orders: any[] = await sql`select order_id, created_at, status, buyer, buyer_id, items, title, lot_no, stream_id
    from orders where (created_at at time zone 'Europe/London')::date = ${day} and stream_id is not null order by created_at, order_id`;
  const need = orders.filter(o => !isCancelled(o.status));
  await sql.begin(async (t: any) => {
    await t`select pg_advisory_xact_lock(hashtext(${'bins:' + day}))`;
    const have: any[] = await t`select buyer_key, bin_no from bins where day = ${day}`;
    const known = new Set(have.map(b => b.buyer_key));
    let next = have.reduce((m, b) => Math.max(m, b.bin_no), 0);
    for (const o of need) {
      const k = keyOf(o); if (known.has(k)) continue;
      known.add(k); next++;
      await t`insert into bins (day, buyer_key, buyer, bin_no) values (${day}, ${k}, ${buyerName(o.buyer, o.buyer_id)}, ${next}) on conflict do nothing`;
    }
  });
  const rows: any[] = await sql`select buyer_key, buyer, bin_no, packed_at from bins where day = ${day} order by bin_no`;
  const byKey = new Map(rows.map(b => [b.buyer_key, b]));
  const bins = new Map<number, Bin>();
  for (const b of rows) bins.set(b.bin_no, { no: b.bin_no, buyer: b.buyer, packed: !!b.packed_at, items: [], unpaid: 0, cancelled: 0 });
  const latest: (BinItem & { bin: number | null; buyer: string; nth: number })[] = [];
  for (const o of orders) {
    const b = byKey.get(keyOf(o)); const bin = b ? bins.get(b.bin_no)! : null;
    const it: BinItem = { orderId: o.order_id, at: new Date(o.created_at).toISOString(), lot: o.lot_no, label: o.title || '', qty: Number(o.items) || 1, status: o.status || '' };
    if (bin) { bin.items.push(it); if (isUnpaid(it.status)) bin.unpaid++; if (isCancelled(it.status)) bin.cancelled++; }
    latest.push({ ...it, bin: bin?.no ?? null, buyer: bin?.buyer ?? buyerName(o.buyer, o.buyer_id), nth: bin ? bin.items.filter(x => !isCancelled(x.status)).length : 0 });
  }
  return { day, bins: [...bins.values()], latest: latest.slice(-12).reverse(), orders: orders.length };
}
