'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { db } from './db';
import { requireUser, createSession, destroySession, type User } from './auth';
import { currentStream, startStream, londonDay } from './live';

const toPence = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? '').replace(/[£,\s]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null; };

/* ---------- accounts ---------- */
export async function setup(f: FormData) {
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int n from users`;
  if (n > 0) redirect('/login');
  const name = String(f.get('name') || '').trim(), email = String(f.get('email') || '').trim().toLowerCase(), pw = String(f.get('password') || '');
  if (!name || !email || pw.length < 8) redirect('/setup?e=1');
  const [u] = await db()<User[]>`insert into users (email, name, password_hash, role) values (${email}, ${name}, ${await bcrypt.hash(pw, 10)}, 'owner') returning id, email, name, role`;
  const shop = String(f.get('shop') || '').trim();
  if (shop) await db()`update settings set shop_name = ${shop} where id = 1`;
  await createSession(u);
  redirect('/live?welcome=1');
}
export async function login(f: FormData) {
  const email = String(f.get('email') || '').trim().toLowerCase(), pw = String(f.get('password') || '');
  const [u] = await db()`select id, email, name, role, password_hash from users where email = ${email}`;
  if (!u || !(await bcrypt.compare(pw, u.password_hash))) redirect('/login?e=1');
  await createSession({ id: u.id, email: u.email, name: u.name, role: u.role });
  redirect('/live');
}
export async function logout() { await destroySession(); redirect('/login'); }

/* ---------- streams ---------- */
export async function beginStream(f: FormData) {
  await requireUser('owner');
  if (await currentStream()) redirect('/live');
  const practice = f.get('practice') === '1';
  await startStream({ title: String(f.get('title') || ''), cpu: toPence(f.get('cpu')), practice });
  revalidatePath('/live'); redirect('/live');
}
export async function endStream(id: number) {
  await requireUser('owner');
  await db()`update streams set ended_at = now() where id = ${id} and ended_at is null`;
  revalidatePath('/live'); revalidatePath('/streams');
}
export async function discardPractice(id: number) {
  await requireUser('owner');
  const [s] = await db()`select practice from streams where id = ${id}`;
  if (!s?.practice) return;
  const ids = (await db()`select order_id from orders where stream_id = ${id}`).map((r: any) => r.order_id);
  await db()`delete from orders where stream_id = ${id}`;
  await db()`delete from streams where id = ${id}`;
  // free bins that now have no orders, so real buyers aren't pushed down the list
  if (ids.length) await db()`delete from bins b where day = ${londonDay()} and not exists (select 1 from orders o
    where (o.created_at at time zone 'Europe/London')::date = b.day and (('id:' || o.buyer_id) = b.buyer_key or ('n:' || lower(trim(o.buyer))) = b.buyer_key))`;
  revalidatePath('/live'); revalidatePath('/streams');
}

/** This stream's cost per item. Changing it recalculates every sale in the stream. */
export async function setCpu(id: number, f: FormData) {
  await requireUser('owner');
  const p = toPence(f.get('cpu'));
  if (p == null) return;
  await db()`update streams set cpu_pence = ${p}, cpu_set = true where id = ${id}`;
  if (f.get('default') === 'on') await db()`update settings set default_cpu_pence = ${p} where id = 1`;
  revalidatePath('/live'); revalidatePath(`/streams/${id}`);
}
export async function addRange(id: number, f: FormData) {
  await requireUser('owner');
  const from = Math.max(1, Number(f.get('from')) || 0), to = Math.max(from, Number(f.get('to')) || from), p = toPence(f.get('cost'));
  if (!from || p == null) return;
  await db()`insert into stream_lots (stream_id, lot_from, lot_to, cost_pence, label) values (${id}, ${from}, ${to}, ${p}, ${String(f.get('label') || '').trim()})`;
  revalidatePath('/live'); revalidatePath(`/streams/${id}`);
}
export async function deleteRange(rangeId: number) {
  await requireUser('owner');
  await db()`delete from stream_lots where id = ${rangeId}`;
  revalidatePath('/live');
}

/** Lot counter (optional): shows the lot up next. Each sale takes it and moves it on by one; jump it to sell out of order. */
export async function moveLot(delta: number, to?: number) {
  await requireUser('owner');
  const s = await currentStream(); if (!s) return;
  const lot = Math.max(0, to ?? (Number(s.lot_now) || 0) + delta);
  await db()`update streams set lot_now = ${lot} where id = ${s.id}`;
  await db()`insert into lot_marks (stream_id, lot_no) values (${s.id}, ${lot || null})`;
  return lot;
}

/** Practice only: invents a sale so the screens can be tried without TikTok. */
export async function pretendSale() {
  await requireUser('owner');
  const s = await currentStream(); if (!s?.practice) return;
  const names = ['jess_finds', 'mikeyb_', 'thriftqueen22', 'danny.k', 'sarahsells', 'lewis_93', 'cozy.closet', 'bargainhunterx', '7494003773608725451'];
  const each = 600 + Math.round(Math.random() * 1400);
  const who = names[Math.floor(Math.random() * names.length)];
  await db()`insert into orders (order_id, stream_id, created_at, status, buyer, buyer_id, items, title, subtotal_pence, total_pence, practice, lines)
    values (${'practice-' + s.id + '-' + Date.now()}, ${s.id}, now(), 'AWAITING_SHIPMENT', ${who}, ${null}, 1, '', ${each}, ${each + 349}, true, ${db().json([{ name: '', qty: 1, price: each }] as any)})`;
}

/* ---------- packing ---------- */
export async function setPacked(day: string, no: number, packed: boolean) {
  await requireUser('owner');
  await db()`update bins set packed_at = ${packed ? new Date() : null} where day = ${day} and bin_no = ${no}`;
}
export async function setOrderLot(orderId: string, lot: number | null) {
  await requireUser('owner');
  await db()`update orders set lot_no = ${lot}, lot_set = true where order_id = ${orderId}`;
}

/* ---------- settings ---------- */
export async function saveSettings(f: FormData) {
  await requireUser('owner');
  const fee = Number(String(f.get('fee') || '').replace(/[%\s]/g, ''));
  await db()`update settings set shop_name = ${String(f.get('shop') || '').trim()}, fee_pct = ${Number.isFinite(fee) && fee >= 0 && fee < 60 ? fee : 9},
    default_cpu_pence = ${toPence(f.get('cpu')) ?? 0} where id = 1`;
  revalidatePath('/', 'layout'); redirect('/settings?saved=1');
}

/* ---------- landing page ---------- */
export async function joinWaitlist(_: unknown, f: FormData) {
  const email = String(f.get('email') || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, msg: 'Enter a valid email.' };
  if (String(f.get('company') || '')) return { ok: true, msg: 'You’re on the list.' }; // bots fill the hidden field
  await db()`insert into leads (name, email, handle, orders_per_live, source) values (${String(f.get('name') || '').trim().slice(0, 80)}, ${email},
    ${String(f.get('handle') || '').trim().replace(/^@/, '').slice(0, 60)}, ${String(f.get('volume') || '').slice(0, 30)}, 'landing')`;
  return { ok: true, msg: 'You’re on the list. We’ll be in touch before launch.' };
}
