'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from './db';
import { requireUser } from './auth';
import { toPence } from './money';
import { currentSession, finishSession } from './live';
import { parseLotRanges } from './costing';

export async function startSession(f: FormData) {
  await requireUser('owner');
  const open = await currentSession();
  if (open) redirect('/live');
  const practice = f.get('practice') === '1';
  const [ns] = await db()`insert into live_sessions (title, cpu_pence, fee_pct, practice) values (${String(f.get('title') || '').trim() || (practice ? 'Practice run' : 'TikTok LIVE')},
    ${toPence(f.get('cpu'))}, ${Number(f.get('fee')) || 5.1}, ${practice}) returning id`;
  for (const r of parseLotRanges(String(f.get('lots') || ''))) await db()`insert into session_lots (session_id, lot_from, lot_to, cost_pence, label) values (${ns.id}, ${r.from}, ${r.to}, ${r.cost}, ${r.label})`;
  revalidatePath('/live');
  redirect('/live');
}

/** Ends the live. A real session is saved into Sales as a stream with its sales, estimated fees and stock cost. */
export async function endSession() {
  await requireUser('owner');
  const s = await currentSession();
  if (!s) redirect('/live');
  const streamId = await finishSession(s.id);
  revalidatePath('/', 'layout');
  redirect(streamId ? `/sales/${streamId}?saved=1` : `/live?ended=${s.id}`);
}

/** Practice mode only: invents a sale so the screen can be tried before TikTok is connected. */
export async function simulateSale() {
  await requireUser('owner');
  const s = await currentSession();
  if (!s?.practice) return;
  const names = ['jess_finds', 'mikeyb_', 'thriftqueen22', 'danny.k', 'sarahsells', 'lewis_93', 'cozy.closet', 'bargainhunterx'];
  const items = Math.random() < 0.85 ? 1 : 2;
  const each = Math.random() < 0.15 ? 400 + Math.round(Math.random() * 300) : 800 + Math.round(Math.random() * 1400);
  const n = await db()`select count(*)::int n from live_orders where session_id = ${s.id}`;
  const lot = n[0].n + 1;
  await db()`insert into live_orders (order_id, session_id, created_at, status, buyer, items, title, subtotal_pence, total_pence, practice, lines)
    values (${'practice-' + s.id + '-' + Date.now()}, ${s.id}, now(), 'AWAITING_SHIPMENT', ${names[Math.floor(Math.random() * names.length)]}, ${items},
      ${'Lot ' + lot}, ${each * items}, ${each * items + 349}, true, ${db().json([{ name: 'Lot ' + lot, qty: items, price: each }] as any)})`;
  revalidatePath('/live');
}

export async function discardSession(id: number) {
  await requireUser('owner');
  await db()`delete from live_orders where session_id = ${id} and practice`;
  await db()`delete from live_sessions where id = ${id} and (practice or stream_id is null)`;
  revalidatePath('/live');
  redirect('/live');
}

export async function logEvent(kind: string) {
  await requireUser('owner');
  const s = await currentSession();
  if (!s || !['giveaway', 'bundle', 'flash'].includes(kind)) return;
  await db()`insert into live_events (session_id, kind) values (${s.id}, ${kind})`;
  revalidatePath('/live');
}
