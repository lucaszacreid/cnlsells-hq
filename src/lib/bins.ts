import { db } from '@/lib/db';

/** Buyer bins. During a live, the first time a buyer wins they get the next bin number for the day,
 *  and every lot they win after that goes in the same bin. After the live, one bin = one parcel.
 *  Lots come from the order itself ("Lot 12" in the listing name) or, failing that, from whatever
 *  run-sheet lot was on the banner when the order came in. */

export const londonDay = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

const LOT_RE = /\blot\s*#?\s*(\d{1,4})\b/i;
const keyOf = (o: any) => (o.buyer_id ? `id:${o.buyer_id}` : `n:${String(o.buyer || '').trim().toLowerCase()}`);
export const isCancelled = (s: string) => /cancel/i.test(s || '');
export const isUnpaid = (s: string) => /unpaid/i.test(s || '');

export type BinItem = { orderId: string; at: string; lot: number | null; label: string; qty: number; status: string };
export type Bin = { no: number; buyer: string; packed: boolean; items: BinItem[]; unpaid: number; cancelled: number };

export async function binBoard(day = londonDay()) {
  const sql = db();
  const orders: any[] = await sql`select order_id, created_at, status, buyer, buyer_id, items, title, lines, lot_no, lot_label, lot_set
    from live_orders where (created_at at time zone 'Europe/London')::date = ${day} and (is_live or session_id is not null or practice)
    order by created_at, order_id`;

  // 1. Work out each new order's lot.
  const todo = orders.filter(o => o.lot_no == null && !o.lot_set && !o.lot_label);
  if (todo.length) {
    const log: any[] = await sql`(select at, lot_no, label from lot_log where at < ${day}::date order by at desc limit 1)
      union all (select at, lot_no, label from lot_log where (at at time zone 'Europe/London')::date = ${day}) order by at`;
    for (const o of todo) {
      const names = [o.title, ...(Array.isArray(o.lines) ? o.lines.map((l: any) => l?.name) : [])].filter(Boolean).join(' ');
      const m = LOT_RE.exec(names);
      let lot: number | null = m ? Number(m[1]) : null, label = '';
      if (lot == null) {
        const t = new Date(o.created_at).getTime() + 3000; // allow a few seconds of clock drift
        let hit: any = null; for (const e of log) { if (new Date(e.at).getTime() <= t) hit = e; else break; }
        if (hit && t - new Date(hit.at).getTime() < 6 * 3600e3) { lot = hit.lot_no ?? null; label = hit.label || ''; }
      }
      label = label || String(o.title || '').slice(0, 80);
      await sql`update live_orders set lot_no = ${lot}, lot_label = ${label} where order_id = ${o.order_id} and not lot_set`;
      o.lot_no = lot; o.lot_label = label;
    }
  }

  // 2. Give each buyer a bin (first come, first served), inside a lock so two screens can't clash.
  const need = orders.filter(o => !isCancelled(o.status));
  await sql.begin(async (t: any) => {
    await t`select pg_advisory_xact_lock(hashtext(${'bins:' + day}))`;
    const have: any[] = await t`select buyer_key, bin_no from live_bins where day = ${day}`;
    const known = new Set(have.map(b => b.buyer_key));
    let next = have.reduce((m, b) => Math.max(m, b.bin_no), 0);
    for (const o of need) {
      const k = keyOf(o); if (known.has(k)) continue;
      known.add(k); next++;
      await t`insert into live_bins (day, buyer_key, buyer, bin_no) values (${day}, ${k}, ${o.buyer || ''}, ${next}) on conflict do nothing`;
    }
  });
  const binsRows: any[] = await sql`select buyer_key, buyer, bin_no, packed_at from live_bins where day = ${day} order by bin_no`;
  const byKey = new Map(binsRows.map(b => [b.buyer_key, b]));

  const bins = new Map<number, Bin>();
  for (const b of binsRows) bins.set(b.bin_no, { no: b.bin_no, buyer: b.buyer, packed: !!b.packed_at, items: [], unpaid: 0, cancelled: 0 });
  const latest: (BinItem & { bin: number | null; buyer: string; nth: number })[] = [];
  for (const o of orders) {
    const b = byKey.get(keyOf(o)); const bin = b ? bins.get(b.bin_no)! : null;
    const it: BinItem = { orderId: o.order_id, at: new Date(o.created_at).toISOString(), lot: o.lot_no, label: o.lot_label || o.title || '', qty: Number(o.items) || 1, status: o.status || '' };
    if (bin) { bin.items.push(it); if (isUnpaid(it.status)) bin.unpaid++; if (isCancelled(it.status)) bin.cancelled++; }
    latest.push({ ...it, bin: bin?.no ?? null, buyer: o.buyer || '', nth: bin ? bin.items.filter(x => !isCancelled(x.status)).length : 0 });
  }
  return { day, bins: [...bins.values()], latest: latest.slice(-12).reverse(), orders: orders.length, now: new Date().toISOString() };
}
