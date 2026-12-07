'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';

const fields = (f: FormData) => ({
  date: String(f.get('date') || new Date().toISOString().slice(0, 10)), title: String(f.get('title') || ''),
  items_sold: Number(f.get('items_sold') || 0), parcels: Number(f.get('parcels') || 0),
  gross_pence: toPence(f.get('gross')), fees_pence: toPence(f.get('fees')), shipping_pence: toPence(f.get('shipping')),
  refunds_pence: toPence(f.get('refunds')), payout_pence: toPence(f.get('payout')), payout_date: String(f.get('payout_date') || '') || null,
  cogs_pence: String(f.get('cogs') || '').trim() === '' ? null : toPence(f.get('cogs')), notes: String(f.get('notes') || ''),
});

export async function createStream(f: FormData) {
  await requireUser('owner');
  const v = fields(f);
  const [r] = await db()`insert into streams ${db()(v)} returning id`;
  revalidatePath('/', 'layout');
  redirect(`/sales/${r.id}?saved=1`);
}
export async function updateStream(id: number, f: FormData) {
  await requireUser('owner');
  await db()`update streams set ${db()(fields(f))} where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect(`/sales/${id}?saved=1`);
}
export async function deleteStream(id: number) {
  await requireUser('owner');
  await db()`delete from streams where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect('/sales');
}
export async function addAllocation(streamId: number, f: FormData) {
  await requireUser('owner');
  const inv = Number(f.get('invoice_id')), units = Number(f.get('units'));
  if (inv && units > 0) await db()`insert into stream_stock (stream_id, invoice_id, units) values (${streamId}, ${inv}, ${units})`;
  revalidatePath('/', 'layout');
}
export async function removeAllocation(id: number) {
  await requireUser('owner');
  await db()`delete from stream_stock where id = ${id}`;
  revalidatePath('/', 'layout');
}
/** Called from Pick & Pack after reading a label PDF. */
export async function saveStreamFromPickPack(d: { date: string; title: string; items: number; parcels: number; grossPence: number }) {
  await requireUser();
  const [r] = await db()`insert into streams (date, title, items_sold, parcels, gross_pence, source, notes)
    values (${d.date}, ${d.title}, ${d.items}, ${d.parcels}, ${d.grossPence}, 'pickpack', 'Created from Pick & Pack. Add TikTok fees, shipping and payout when the settlement arrives.') returning id`;
  revalidatePath('/', 'layout');
  return r.id as number;
}
