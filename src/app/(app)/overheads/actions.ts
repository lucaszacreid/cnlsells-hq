'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';
import { addMonths, addDays, today } from '@/lib/dates';

const fields = (f: FormData) => ({
  name: String(f.get('name') || '').trim(), category: String(f.get('category') || 'Other'), amount_pence: toPence(f.get('amount')),
  frequency: String(f.get('frequency') || 'monthly'), next_due: String(f.get('next_due') || '') || null, active: true,
});
export async function saveOverhead(id: number | null, f: FormData) {
  await requireUser('owner');
  const sql = db();
  if (id) await sql`update overheads set ${sql(fields(f))} where id = ${id}`;
  else await sql`insert into overheads ${sql(fields(f))}`;
  revalidatePath('/', 'layout');
  redirect('/overheads');
}
export async function deleteOverhead(id: number) {
  await requireUser('owner');
  await db()`delete from overheads where id = ${id}`;
  revalidatePath('/', 'layout');
}
export const nextDate = async (d: string, freq: string) =>
  freq === 'weekly' ? addDays(d, 7) : freq === 'quarterly' ? addMonths(d, 3) : freq === 'yearly' ? addMonths(d, 12) : addMonths(d, 1);
export async function logOverhead(id: number) {
  await requireUser('owner');
  const sql = db();
  const [o] = await sql`select * from overheads where id = ${id}`;
  if (!o) return;
  const date = o.next_due && o.next_due <= today() ? o.next_due : today();
  await sql`insert into expenses (date, category, supplier, description, amount_pence, method, overhead_id) values (${date}, ${o.category}, ${o.name}, ${'Recurring: ' + o.frequency}, ${o.amount_pence}, 'Bank', ${id})`;
  await sql`update overheads set next_due = ${await nextDate(o.next_due || today(), o.frequency)} where id = ${id}`;
  revalidatePath('/', 'layout');
}
