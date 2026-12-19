'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from './db';
import { requireUser } from './auth';
import { toPence } from './money';
import { currentSession, sessionStats } from './live';
import { giveawayLift } from './engagement';

export async function startSession(f: FormData) {
  await requireUser('owner');
  const open = await currentSession();
  if (open) redirect('/live');
  const practice = f.get('practice') === '1';
  await db()`insert into live_sessions (title, cpu_pence, fee_pct, practice) values (${String(f.get('title') || '').trim() || (practice ? 'Practice run' : 'TikTok LIVE')},
    ${toPence(f.get('cpu'))}, ${Number(f.get('fee')) || 5.1}, ${practice})`;
  revalidatePath('/live');
  redirect('/live');
}

/** Ends the live. A real session is saved into Sales as a stream with its sales, estimated fees and stock cost. */
export async function endSession() {
  await requireUser('owner');
  const s = await currentSession();
  if (!s) redirect('/live');
  await db()`update live_sessions set ended_at = now() where id = ${s.id}`;
  const [done] = await db()`select * from live_sessions where id = ${s.id}`;
  const st = await sessionStats(done);
  if (!s.practice && st.totals.orders > 0) {
    const start = new Date(s.started_at);
    const local = new Date(start.toLocaleString('en-US', { timeZone: 'Europe/London' }));
    const date = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
    const [r] = await db()`insert into streams (date, title, platform, source, items_sold, orders, gross_pence, fees_pence, cogs_pence, start_at, duration_mins, notes)
      values (${date}, ${s.title}, 'tiktok', 'live', ${st.totals.items}, ${st.totals.orders}, ${st.totals.gross}, ${st.totals.fees}, ${st.totals.cost},
        ${date + ' ' + String(local.getHours()).padStart(2, '0') + ':' + String(local.getMinutes()).padStart(2, '0')}, ${st.totals.minutes},
        ${'Saved from the live profit screen. Fees are estimated at ' + s.fee_pct + '%: replace them with the settlement figures when they arrive.'}) returning id`;
    await db()`update live_sessions set stream_id = ${r.id} where id = ${s.id}`;
    const [ev] = await db()`select count(*) filter (where kind = 'giveaway')::int g, count(*) filter (where kind = 'bundle')::int b from live_events where session_id = ${s.id}`;
    await db()`update streams set giveaways = ${ev.g}, bundles = ${ev.b}, giveaway_lift = ${await giveawayLift(s.id)} where id = ${r.id}`;
    revalidatePath('/', 'layout');
    redirect(`/sales/${r.id}?saved=1`);
  }
  revalidatePath('/live');
  redirect(`/live?ended=${s.id}`);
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
  await db()`insert into live_orders (order_id, session_id, created_at, status, buyer, items, title, subtotal_pence, total_pence, practice)
    values (${'practice-' + s.id + '-' + Date.now()}, ${s.id}, now(), 'AWAITING_SHIPMENT', ${names[Math.floor(Math.random() * names.length)]}, ${items},
      ${'Lot ' + (n[0].n + 1)}, ${each * items}, ${each * items + 349}, true)`;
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
