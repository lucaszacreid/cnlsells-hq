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
  if (id && !v.user_id) delete (v as any).user_id;
  if (!v.name) return;
  if (id) await sql`update people set ${sql(v)} where id = ${id}`; else await sql`insert into people ${sql(v)}`;
  revalidatePath('/', 'layout');
  redirect(id ? `/team?edit=${id}` : '/team');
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

const hoursBetween = (a: string, b: string) => {
  const m = (t: string) => { const [h, mm] = t.split(':').map(Number); return h * 60 + (mm || 0); };
  if (!a || !b) return 0;
  let d = m(b) - m(a); if (d <= 0) d += 24 * 60;
  return Math.round((d / 60) * 100) / 100;
};

export async function addRota(f: FormData) {
  await requireUser('owner');
  const personIds = f.getAll('person_id').map(Number).filter(Boolean);
  const date = String(f.get('date') || ''), start = String(f.get('start') || ''), end = String(f.get('end') || ''), notes = String(f.get('notes') || '');
  if (!date || !personIds.length) return;
  for (const pid of personIds) await db()`insert into rota (person_id, date, start_time, end_time, notes) values (${pid}, ${date}, ${start}, ${end}, ${notes})`;
  revalidatePath('/', 'layout');
}
export async function deleteRota(id: number) {
  await requireUser('owner');
  await db()`delete from rota where id = ${id}`;
  revalidatePath('/', 'layout');
}
/** Turns a rota shift into worked hours with pay, using the person's rate. */
export async function markWorked(id: number) {
  await requireUser('owner');
  const sql = db();
  const [r] = await sql`select r.*, p.rate_type, p.rate_pence from rota r join people p on p.id = r.person_id where r.id = ${id}`;
  if (!r || r.shift_id) return;
  const hours = hoursBetween(r.start_time, r.end_time);
  const pay = r.rate_type === 'shift' ? Number(r.rate_pence) : Math.round(hours * Number(r.rate_pence));
  const note = [r.start_time && r.end_time ? `${r.start_time}–${r.end_time}` : '', r.notes].filter(Boolean).join(' · ');
  const [s] = await sql`insert into shifts (person_id, date, hours, pay_pence, notes) values (${r.person_id}, ${r.date}, ${hours}, ${pay}, ${note}) returning id`;
  await sql`update rota set shift_id = ${s.id} where id = ${id}`;
  revalidatePath('/', 'layout');
}
/** Creates (or resets) a login for a team member and links it to them. */
export async function createLogin(personId: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const email = String(f.get('email') || '').trim().toLowerCase(), pw = String(f.get('password') || '');
  const [p] = await sql`select * from people where id = ${personId}`;
  if (!p || !email || pw.length < 8) redirect(`/team?edit=${personId}&err=login`);
  const bcrypt = (await import('bcryptjs')).default;
  const hash = await bcrypt.hash(pw, 10);
  const [u] = await sql`insert into users (email, name, password_hash, role) values (${email}, ${p.name}, ${hash}, 'staff')
    on conflict (email) do update set password_hash = excluded.password_hash returning id, role`;
  await sql`update people set user_id = ${u.id} where id = ${personId}`;
  revalidatePath('/', 'layout');
  redirect(`/team?edit=${personId}&login=1`);
}
