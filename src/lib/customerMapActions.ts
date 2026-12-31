'use server';
import { revalidatePath } from 'next/cache';
import { db } from './db';
import { requireUser } from './auth';
import { outcodeOf, knownOutcode } from './customerMap';
import { readSheet } from 'read-excel-file/node';

/** Parse CSV text into rows (handles quotes). */
function csvRows(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.filter(r => r.some(x => String(x).trim()));
}

const money = (v: unknown) => Math.round((Number(String(v ?? '').replace(/[^0-9.\-]/g, '')) || 0) * 100);
function dateOf(v: unknown): Date | null {
  if (v instanceof Date) return v;
  const s = String(v ?? '').trim(); if (!s) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s); // TikTok UK: DD/MM/YYYY HH:MM:SS
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
  const d = new Date(s); return isNaN(d.getTime()) ? null : d;
}

/** Import a TikTok orders export (CSV or XLSX) or an areas file (outcode, orders, items, sales, first_date).
 *  Keeps only the postcode district of each order; names, addresses and phone numbers are never stored. */
export async function importAreas(_: unknown, f: FormData): Promise<{ ok?: string; error?: string }> {
  await requireUser('owner');
  const file = f.get('file');
  if (!(file instanceof File) || !file.size) return { error: 'Choose your TikTok orders export first.' };
  const buf = Buffer.from(await file.arrayBuffer());
  let rows: any[][];
  try {
    rows = /\.xlsx$/i.test(file.name) || buf.subarray(0, 2).toString() === 'PK' ? (await readSheet(buf)) as any[][] : csvRows(buf.toString('utf8').replace(/^\uFEFF/, ''));
  } catch { return { error: "That file couldn't be read. Export it from TikTok as .xlsx or .csv (in Numbers: File → Export To → CSV)." }; }
  if (rows.length < 2) return { error: 'That file has no orders in it.' };
  const head = rows[0].map(h => String(h ?? '').trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex(h => names.includes(h));
  const agg = new Map<string, { orders: Set<string> | number; items: number; sales: number; first: Date | null }>();
  let until: Date | null = null, used = 0, skipped = 0;
  const perOrder = new Map<string, { pc: string; at: Date }>(); // each order's area and time, for the year film
  const bump = (pc: string, o: string | number, items: number, sales: number, d: Date | null) => {
    const a = agg.get(pc) ?? { orders: typeof o === 'string' ? new Set<string>() : 0, items: 0, sales: 0, first: null };
    if (typeof o === 'string') (a.orders as Set<string>).add(o); else a.orders = (a.orders as number) + o;
    a.items += items; a.sales += sales; if (d && (!a.first || d < a.first)) a.first = d; agg.set(pc, a);
    if (d && (!until || d > until)) until = d;
  };
  if (head[0] === 'outcode') { // areas file
    for (const r of rows.slice(1)) {
      const pc = outcodeOf(r[0]); if (!knownOutcode(pc)) { skipped++; continue; }
      bump(pc, Number(r[1]) || 0, Number(r[2]) || 0, money(r[3]), dateOf(r[4])); used++;
    }
    const u = dateOf(rows[0][5] === 'until' ? rows[1][5] : null); if (u) until = u;
  } else {
    const iZip = col('zipcode', 'postcode', 'zip code', 'postal code'), iId = col('order id'), iQty = col('quantity'), iSub = col('sku subtotal after discount'), iAt = col('created time'), iSt = col('order status');
    if (iZip < 0 || iId < 0) return { error: "This doesn't look like a TikTok orders export (no Zipcode / Order ID columns)." };
    for (const r of rows.slice(1)) {
      if (iSt >= 0 && /cancel/i.test(String(r[iSt] ?? ''))) continue;
      const pc = outcodeOf(r[iZip]); if (!knownOutcode(pc)) { skipped++; continue; }
      const at = iAt >= 0 ? dateOf(r[iAt]) : null, oid = String(r[iId]);
      bump(pc, oid, iQty >= 0 ? Number(r[iQty]) || 1 : 1, iSub >= 0 ? money(r[iSub]) : 0, at); used++;
      if (at && oid && !perOrder.has(oid)) perOrder.set(oid, { pc, at });
    }
  }
  if (!agg.size) return { error: 'No UK postcodes found in that file.' };
  const sql = db();
  await sql.begin(async (t: any) => {
    await t`delete from customer_areas`;
    for (const [pc, a] of agg) {
      const orders = typeof a.orders === 'number' ? a.orders : a.orders.size;
      await t`insert into customer_areas (outcode, orders, items, sales_pence, first_date) values (${pc}, ${orders}, ${a.items}, ${a.sales}, ${a.first ? a.first.toISOString().slice(0, 10) : null})`;
    }
    if (perOrder.size) {
      await t`delete from area_orders`;
      const all = [...perOrder].map(([order_id, v]) => ({ order_id, outcode: v.pc, at: v.at }));
      for (let i = 0; i < all.length; i += 1000) await t`insert into area_orders ${t(all.slice(i, i + 1000), 'order_id', 'outcode', 'at')} on conflict (order_id) do nothing`;
    }
    await t`update settings set areas_until = ${until}, areas_note = ${`${file.name.slice(0, 60)} · ${used} lines`} where id = 1`;
  });
  revalidatePath('/numbers');
  return { ok: `Imported ${agg.size} postcode districts from ${used} order lines${skipped ? ` (${skipped} without a UK postcode skipped)` : ''}.` };
}
