'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from './db';
import { requireUser } from './auth';
import { toPence } from './money';
import { today, addDays, parse } from './dates';

const g = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const done = (to?: string) => { revalidatePath('/', 'layout'); if (to) redirect(to); };

/* ---------- groups ---------- */
export async function saveGroup(f: FormData) {
  await requireUser('owner');
  const id = Number(f.get('id')) || 0;
  const v = { name: g(f, 'name'), age_band: g(f, 'age_band'), coach: g(f, 'coach'), weekday: g(f, 'weekday') === '' ? null : Number(g(f, 'weekday')),
    start_time: g(f, 'start_time'), venue: g(f, 'venue'), monthly_fee_pence: toPence(f.get('fee')), active: f.get('active') !== 'off', notes: g(f, 'notes') };
  if (!v.name) return done('/groups');
  const sql = db();
  if (id) await sql`update academy_groups set ${sql(v)} where id = ${id}`; else await sql`insert into academy_groups ${sql(v)}`;
  done('/groups?saved=1');
}
export async function deleteGroup(id: number) {
  await requireUser('owner');
  await db()`delete from academy_groups where id = ${id}`;
  done('/groups');
}

/* ---------- players ---------- */
const playerFields = (f: FormData) => ({
  first_name: g(f, 'first_name'), last_name: g(f, 'last_name'), dob: g(f, 'dob') || null, group_id: Number(f.get('group_id')) || null,
  parent_name: g(f, 'parent_name'), parent_phone: g(f, 'parent_phone'), parent_email: g(f, 'parent_email'), emergency_contact: g(f, 'emergency_contact'),
  medical: g(f, 'medical'), photo_consent: f.get('photo_consent') === 'on', joined: g(f, 'joined') || today(), status: g(f, 'status') || 'active',
  fee_pence: g(f, 'fee') === '' ? null : toPence(f.get('fee')), position: g(f, 'position'), notes: g(f, 'notes'),
});
export async function createPlayer(f: FormData) {
  await requireUser('owner');
  const v = playerFields(f);
  if (!v.first_name) redirect('/players?err=name');
  const [p] = await db()`insert into players ${db()(v)} returning id`;
  done(f.get('another') ? '/players?added=1#add' : `/players/${p.id}?saved=1`);
}
export async function updatePlayer(id: number, f: FormData) {
  await requireUser('owner');
  await db()`update players set ${db()(playerFields(f))} where id = ${id}`;
  done(`/players/${id}?saved=1`);
}
export async function deletePlayer(id: number) {
  await requireUser('owner');
  await db()`delete from players where id = ${id}`;
  done('/players');
}

/* ---------- sessions & registers ---------- */
export async function createSession(f: FormData) {
  await requireUser('owner');
  const sql = db();
  const v = { date: g(f, 'date') || today(), group_id: Number(f.get('group_id')) || null, kind: g(f, 'kind') || 'training', start_time: g(f, 'start_time'),
    venue: g(f, 'venue'), coach: g(f, 'coach'), notes: g(f, 'notes') };
  if (v.group_id && (!v.venue || !v.coach || !v.start_time)) {
    const [gr] = await sql`select * from academy_groups where id = ${v.group_id}`;
    if (gr) { v.venue ||= gr.venue; v.coach ||= gr.coach; v.start_time ||= gr.start_time; }
  }
  const [s] = await sql`insert into academy_sessions ${sql(v)} returning id`;
  done(`/sessions/${s.id}`);
}
/** Adds a training session for every active group with a regular day, for the next 7 days (skips ones that already exist). */
export async function addWeekSessions() {
  await requireUser('owner');
  const sql = db();
  const gs = await sql`select * from academy_groups where active and weekday is not null`;
  const t = today();
  for (let i = 0; i < 7; i++) {
    const d = addDays(t, i), wd = parse(d).getUTCDay();
    for (const gr of gs.filter((x: any) => x.weekday === wd)) {
      const [ex] = await sql`select 1 from academy_sessions where group_id = ${gr.id} and date = ${d} and kind = 'training'`;
      if (!ex) await sql`insert into academy_sessions (date, group_id, kind, start_time, venue, coach) values (${d}, ${gr.id}, 'training', ${gr.start_time}, ${gr.venue}, ${gr.coach})`;
    }
  }
  done('/sessions?added=1');
}
export async function saveRegister(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const ids = String(f.get('ids') || '').split(',').map(Number).filter(Boolean);
  for (const pid of ids) {
    const present = f.get(`p_${pid}`) === 'on';
    await sql`insert into attendance (session_id, player_id, present) values (${id}, ${pid}, ${present}) on conflict (session_id, player_id) do update set present = ${present}`;
  }
  await sql`update academy_sessions set notes = ${g(f, 'notes')} where id = ${id}`;
  done(`/sessions/${id}?saved=1`);
}
export async function deleteSession(id: number) {
  await requireUser('owner');
  await db()`delete from academy_sessions where id = ${id}`;
  done('/sessions');
}

/* ---------- fees ---------- */
/** Creates the monthly fee for every active player for the given month (YYYY-MM), using their own fee or their group's. */
export async function chargeMonth(f: FormData) {
  await requireUser('owner');
  const sql = db();
  const period = g(f, 'period') || today().slice(0, 7);
  const dueDay = Math.min(28, Math.max(1, Number(g(f, 'due_day')) || 1));
  const date = `${period}-01`, due = `${period}-${String(dueDay).padStart(2, '0')}`;
  const label = parse(date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const ps = await sql`select p.id, coalesce(p.fee_pence, g.monthly_fee_pence, 0)::bigint fee from players p left join academy_groups g on g.id = p.group_id where p.status = 'active'`;
  let n = 0;
  for (const p of ps) {
    if (Number(p.fee) <= 0) continue;
    const r = await sql`insert into player_fees (player_id, date, period, description, amount_pence, due_date) values (${p.id}, ${date}, ${period}, ${'Monthly fees, ' + label}, ${Number(p.fee)}, ${due})
      on conflict (player_id, period) where period is not null do nothing returning id`;
    n += r.length;
  }
  done(`/fees?m=${period}&charged=${n}`);
}
export async function addCharge(f: FormData) {
  await requireUser('owner');
  const pid = Number(f.get('player_id'));
  const date = g(f, 'date') || today();
  await db()`insert into player_fees (player_id, date, description, amount_pence, due_date) values (${pid}, ${date}, ${g(f, 'description') || 'Charge'}, ${toPence(f.get('amount'))}, ${g(f, 'due_date') || date})`;
  done(g(f, 'back') || `/players/${pid}`);
}
export async function payFee(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const [fee] = await sql`select * from player_fees where id = ${id}`;
  if (!fee) return done();
  const amt = g(f, 'amount') === '' ? Number(fee.amount_pence) - Number(fee.paid_pence) : toPence(f.get('amount'));
  await sql`update player_fees set paid_pence = least(amount_pence, paid_pence + ${amt}), paid_date = ${g(f, 'date') || today()}, method = ${g(f, 'method') || 'Bank'} where id = ${id}`;
  done(g(f, 'back') || undefined);
}
export async function unpayFee(id: number) {
  await requireUser('owner');
  await db()`update player_fees set paid_pence = 0, paid_date = null where id = ${id}`;
  done();
}
export async function deleteFee(id: number) {
  await requireUser('owner');
  await db()`delete from player_fees where id = ${id}`;
  done();
}
