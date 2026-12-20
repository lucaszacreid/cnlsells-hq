'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from './db';
import { requireUser } from './auth';
import { toPence } from './money';
import { parseLotRanges } from './costing';
import { currentSession } from './live';

const done = (to: string) => { revalidatePath('/', 'layout'); redirect(to); };

/** Paste or upload "SKU, name, cost" rows (header optional, any order of the three if headed). */
export async function importCosts(f: FormData) {
  await requireUser('owner');
  let text = String(f.get('csv') || '');
  const file = f.get('file') as File | null;
  if (file && file.size) text = await file.text();
  const rows = text.split(/\r?\n/).map(r => r.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c => c.trim().replace(/^"|"$/g, ''))).filter(r => r.some(Boolean));
  if (!rows.length) done('/costs?err=empty');
  let iSku = 0, iName = 1, iCost = 2, start = 0;
  const head = rows[0].map(c => c.toLowerCase());
  if (head.some(c => /sku|name|cost|price|title|product/.test(c)) && !head.some(c => /^\d/.test(c))) {
    start = 1;
    const find = (re: RegExp) => head.findIndex(c => re.test(c));
    iSku = find(/sku|code|ref/); iName = find(/name|title|product|description/); iCost = find(/cost|cpu|unit/);
    if (iCost < 0) iCost = head.length - 1;
  } else if (rows[0].length === 2) { iSku = -1; iName = 0; iCost = 1; }
  const sql = db(); let n = 0;
  for (const r of rows.slice(start)) {
    const cost = toPence(String(r[iCost] ?? '').replace(/[£,]/g, ''));
    const sku = iSku >= 0 ? String(r[iSku] ?? '') : '', name = iName >= 0 ? String(r[iName] ?? '') : '';
    if (!cost || (!sku && !name)) continue;
    if (sku) await sql`insert into product_costs (sku, name, cost_pence) values (${sku}, ${name}, ${cost}) on conflict (lower(sku)) where sku <> '' do update set name = excluded.name, cost_pence = excluded.cost_pence, updated_at = now()`;
    else { await sql`delete from product_costs where sku = '' and lower(name) = lower(${name})`; await sql`insert into product_costs (name, cost_pence) values (${name}, ${cost})`; }
    n++;
  }
  done(`/costs?imported=${n}`);
}
export async function clearCosts() { await requireUser('owner'); await db()`delete from product_costs`; done('/costs'); }
export async function deleteCost(id: number) { await requireUser('owner'); await db()`delete from product_costs where id = ${id}`; done('/costs'); }

export async function addRule(f: FormData) {
  await requireUser('owner');
  const k = String(f.get('keyword') || '').trim(), c = toPence(f.get('cost'));
  if (k && c) await db()`insert into cost_rules (keyword, cost_pence, note) values (${k}, ${c}, ${String(f.get('note') || '')})`;
  done(String(f.get('back') || '/costs'));
}
export async function deleteRule(id: number) { await requireUser('owner'); await db()`delete from cost_rules where id = ${id}`; done('/costs'); }

export async function saveCostSettings(f: FormData) {
  await requireUser('owner');
  const fees: Record<string, { pct: number; fixed: number }> = {};
  for (const p of ['tiktok', 'whatnot', 'ebay']) fees[p] = { pct: Number(f.get(`pct_${p}`)) || 0, fixed: toPence(f.get(`fixed_${p}`)) };
  await db()`update settings set default_cost_pct = ${Number(f.get('default_cost_pct')) || 0}, platform_fees = ${db().json(fees as any)}, fee_pct = ${fees.tiktok.pct} where id = 1`;
  done('/costs?saved=1');
}

/** Lot ranges for the live that's running ("1-150 9.00 Tommy polos"). */
export async function addLots(f: FormData) {
  await requireUser('owner');
  const s = await currentSession();
  if (!s) return;
  for (const r of parseLotRanges(String(f.get('lots') || ''))) await db()`insert into session_lots (session_id, lot_from, lot_to, cost_pence, label) values (${s.id}, ${r.from}, ${r.to}, ${r.cost}, ${r.label})`;
  revalidatePath('/live');
}
export async function deleteLots(id: number) { await requireUser('owner'); await db()`delete from session_lots where id = ${id}`; revalidatePath('/live'); }
