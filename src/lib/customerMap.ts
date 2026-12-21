import 'server-only';
import { db } from './db';
import OUT from './geo/uk-outcodes.json';

const GEO = OUT as unknown as Record<string, [number, number, string, number]>;
export type District = { pc: string; lat: number; lon: number; t: string; o: number; i: number; s: number; f: string };

/** Buyer areas: postcode districts only (first half of the postcode), never names or addresses.
 *  Imported history from a TikTok orders export, plus orders synced from TikTok after that export. */
export async function customerMap() {
  const sql = db();
  const [st] = await sql`select areas_until, areas_note from settings where id = 1`;
  const until = st?.areas_until ? new Date(st.areas_until) : new Date(0);
  const imported = await sql`select outcode, orders, items, sales_pence, first_date from customer_areas`;
  const live = await sql`select outcode, count(*)::int orders, sum(items)::int items, sum(subtotal_pence)::bigint sales, min(created_at) first
    from live_orders where outcode is not null and not practice and created_at > ${until} and upper(status) not in ('CANCELLED','CANCEL') group by outcode`;
  const m = new Map<string, District>();
  const add = (pc: string, o: number, i: number, sp: number, f: string | null) => {
    const g = GEO[pc]; if (!g) return;
    const d = m.get(pc) ?? { pc, lat: g[0], lon: g[1], t: g[2], o: 0, i: 0, s: 0, f: '9999-12-31' };
    d.o += o; d.i += i; d.s += sp / 100; if (f && f < d.f) d.f = f; m.set(pc, d);
  };
  for (const r of imported) add(r.outcode, Number(r.orders), Number(r.items), Number(r.sales_pence), r.first_date ? String(r.first_date).slice(0, 10) : null);
  for (const r of live) add(r.outcode, Number(r.orders), Number(r.items), Number(r.sales), new Date(r.first).toISOString().slice(0, 10));
  const liveCount = live.reduce((a: number, r: any) => a + Number(r.orders), 0);
  return { districts: [...m.values()], until: st?.areas_until ? until.toISOString() : null, note: st?.areas_note || '', liveCount };
}

/** The most recent synced orders with an area, for the live arcs on the globe. */
export async function recentAreaOrders(since: Date) {
  const rows = await db()`select order_id, created_at, outcode from live_orders where outcode is not null and not practice and created_at > ${since} order by created_at desc limit 20`;
  return rows.map((r: any) => { const g = GEO[r.outcode]; return g ? { id: r.order_id, at: new Date(r.created_at).toISOString(), pc: r.outcode, lat: g[0], lon: g[1], t: g[2] } : null; }).filter(Boolean);
}

export const outcodeOf = (z: unknown) => {
  const s = String(z ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
  if (!s) return '';
  const parts = s.split(/\s+/);
  if (parts.length > 1) return parts[0];
  return s.length > 4 ? s.slice(0, s.length - 3) : s; // "G512JA" -> "G51"
};
export const knownOutcode = (pc: string) => !!GEO[pc];
