'use server';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function saveTarget(f: FormData) {
  await requireUser('owner');
  const t = Math.min(90, Math.max(1, Number(String(f.get('target') || '50').replace(/[%\s]/g, '')) || 50));
  const basis = f.get('basis') === 'stock' ? 'stock' : 'fees';
  await db()`update settings set target_margin = ${t}, margin_basis = ${basis} where id = 1`;
  revalidatePath('/insights');
}
export async function saveCount(f: FormData) {
  await requireUser('owner');
  const v = String(f.get('count') || '').replace(/[,\s]/g, '');
  await db()`update settings set stock_count = ${v === '' ? null : Math.max(0, Math.round(Number(v) || 0))}, stock_count_date = ${String(f.get('date') || '') || null} where id = 1`;
  revalidatePath('/insights');
}
/** "Sold as": how many separate lots one invoice unit becomes (a 5-pack sold as single pairs = 5). Recounts the invoice's items. */
export async function setSoldAs(lineId: number, invoiceId: number, f: FormData) {
  await requireUser('owner');
  const n = Math.min(50, Math.max(1, Math.round(Number(f.get('sold_as')) || 1)));
  const sql = db();
  await sql`update stock_invoice_lines set sold_as = ${n} where id = ${lineId} and invoice_id = ${invoiceId}`;
  const [u] = await sql`select coalesce(sum(qty * sold_as),0)::numeric t from stock_invoice_lines where invoice_id = ${invoiceId} and not is_charge`;
  await sql`update stock_invoices set units = ${Math.round(Number(u.t))} where id = ${invoiceId}`;
  revalidatePath('/', 'layout');
}
