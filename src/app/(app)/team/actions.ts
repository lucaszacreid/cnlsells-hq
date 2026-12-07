'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';

export async function savePerson(id: number | null, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const v = { name: String(f.get('name') || '').trim(), role: String(f.get('role') || ''), rate_type: String(f.get('rate_type') || 'hourly'),
    rate_pence: toPence(f.get('rate')), active: f.get('active') !== 'off', notes: String(f.get('notes') || ''), user_id: Number(f.get('user_id')) || null };
  if (!v.name) return;
  if (id) await sql`update people set ${sql(v)} where id = ${id}`; else await sql`insert into people ${sql(v)}`;
  revalidatePath('/', 'layout');
  redirect('/team');
}
export async function addShift(f: FormData) {
  const u = await requireUser();
  const sql = db();
  let personId = Number(f.get('person_id'));
  if (u.role !== 'owner') { const [p] = await sql`select id from people where user_id = ${u.id}`; if (!p) return; personId = p.id; }
  const [p] = await sql`select * from people where id = ${personId}`;
  if (!p) return;
  const hours = Number(f.get('hours') || 0);
  const manual = String(f.get('pay') || '').trim();
  const pay = manual ? toPence(manual) : p.rate_type === 'shift' ? Number(p.rate_pence) : Math.round(hours * Number(p.rate_pence));
  await sql`insert into shifts (person_id, date, hours, pay_pence, notes) values (${personId}, ${String(f.get('date'))}, ${hours}, ${pay}, ${String(f.get('notes') || '')})`;
  revalidatePath('/', 'layout');
}
export async function deleteShift(id: number) {
  await requireUser('owner');
  await db()`delete from shifts where id = ${id}`;
  revalidatePath('/', 'layout');
}
export async function markPaid(ids: number[]) {
  await requireUser('owner');
  if (ids.length) await db()`update shifts set paid = true, paid_date = current_date where id in ${db()(ids)}`;
  revalidatePath('/', 'layout');
}
