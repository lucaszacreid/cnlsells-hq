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

/** Import / update streams from the TikTok LIVE export. Matches by Room ID so re-pasting never duplicates. */
export async function importStreams(rows: import('@/lib/tiktokImport').LiveRow[]) {
  await requireUser('owner');
  const sql = db();
  let added = 0, updated = 0, merged = 0;
  const int = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  for (const r of rows.slice(0, 1000)) {
    const room = String(r.room_id || '').replace(/\D/g, '');
    const date = String(r.date || '');
    if (!room || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const stats = {
      room_id: room, start_at: String(r.start_at || '').slice(0, 30), end_at: String(r.end_at || '').slice(0, 30), duration_mins: int(r.duration_mins),
      orders: int(r.orders), customers: int(r.customers), views: int(r.views), impressions: int(r.impressions), new_followers: int(r.new_followers),
      likes: int(r.likes), comments: int(r.comments), shares: int(r.shares),
    };
    const title = (String(r.title || '') === '--' ? '' : String(r.title || '')).slice(0, 200) || `Live ${date}`, gross = int(r.gross_pence), items = int(r.items_sold);
    const [ex] = await sql`select * from streams where room_id = ${room}`;
    if (ex) {
      // keep anything this paste doesn't carry (e.g. customers, likes) instead of zeroing it
      const keep: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(stats)) keep[k] = (v === 0 || v === '') && ex[k] ? ex[k] : v;
      const t2 = !title || /^Live 20\d\d-/.test(title) || title === 'TikTok LIVE' ? ex.title : title;
      await sql`update streams set ${sql(keep)}, title = ${t2}, date = ${date}, items_sold = ${items || ex.items_sold} where id = ${ex.id}`;
      if (ex.source === 'tiktok') await sql`update streams set gross_pence = ${gross} where id = ${ex.id}`;
      updated++; continue;
    }
    // a stream already created from Pick & Pack on the same day: attach the TikTok stats to it rather than duplicating
    const sameDay = await sql`select id, items_sold from streams where date = ${date} and room_id is null and platform = 'tiktok'`;
    const roomsThatDay = rows.filter(x => x.date === date).length;
    // one room that day: it's that stream. Several rooms: match the Pick & Pack stream to the room with the closest item count.
    const pick = sameDay.length === 1 && roomsThatDay === 1 ? sameDay[0]
      : sameDay.map((p: any) => ({ p, diff: Math.abs(Number(p.items_sold) - items) })).filter(x => x.diff <= Math.max(5, items * 0.15))
          .filter(x => rows.filter(o => o.date === date).every(o => o === r || Math.abs(Number(x.p.items_sold) - Math.round(Number(o.items_sold) || 0)) >= x.diff)).sort((a, b) => a.diff - b.diff)[0]?.p;
    if (pick && items > 0) {
      // TikTok's own GMV replaces the label total so the HQ matches TikTok's figures
      await sql`update streams set ${sql(stats)}, gross_pence = ${gross}, source = 'tiktok', title = case when title = '' or title like 'Live auction%' then ${title} else title end where id = ${pick.id}`;
      merged++; continue;
    }
    if (pick && sameDay.length === 1 && roomsThatDay === 1) {
      await sql`update streams set ${sql(stats)}, title = case when title = '' or title like 'Live auction%' then ${title} else title end where id = ${pick.id}`;
      merged++; continue;
    }
    await sql`insert into streams ${sql({ ...stats, date, title, items_sold: items, gross_pence: gross, source: 'tiktok', platform: 'tiktok', notes: 'Imported from TikTok LIVE data. Add fees, payout and stock cost from the settlement.' })}`;
    added++;
  }
  revalidatePath('/', 'layout');
  return { added, updated, merged };
}

/** Import Whatnot payouts. Matched by date/time and amount, so pasting the same list again never duplicates. */
export async function importWhatnot(rows: import('@/lib/whatnotImport').Payout[]) {
  await requireUser('owner');
  const sql = db();
  let added = 0, skipped = 0;
  for (const r of rows.slice(0, 2000)) {
    const amt = Math.round(Number(r.amount_pence) || 0), date = String(r.date || '');
    if (amt <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const key = String(r.ext_key || '').slice(0, 120);
    const res = await sql`insert into platform_payouts (platform, amount_pence, date, initiated_at, completed_at, status, ext_key)
      values ('whatnot', ${amt}, ${date}, ${String(r.initiated_at || '').slice(0, 30)}, ${String(r.completed_at || '').slice(0, 30)}, ${String(r.status || '').slice(0, 20)}, ${key})
      on conflict (ext_key) do update set status = excluded.status, completed_at = excluded.completed_at returning (xmax = 0) inserted`;
    if (res[0]?.inserted) added++; else skipped++;
  }
  revalidatePath('/', 'layout');
  return { added, updated: skipped, merged: 0 };
}
export async function addPayout(f: FormData) {
  await requireUser('owner');
  const amt = toPence(f.get('amount')), date = String(f.get('date') || '');
  if (amt > 0 && date) await db()`insert into platform_payouts (platform, amount_pence, date, status, notes) values (${String(f.get('platform') || 'whatnot')}, ${amt}, ${date}, 'Completed', ${String(f.get('notes') || '')})`;
  revalidatePath('/', 'layout');
}
export async function deletePayout(id: number) {
  await requireUser('owner');
  await db()`delete from platform_payouts where id = ${id}`;
  revalidatePath('/', 'layout');
}

/** Import rows read by the universal paste reader as streams/shows for a platform. Re-importing updates, never duplicates. */
export async function importGenericStreams(platform: string, rows: { date: string; title: string; gross: number; net: number | null; items: number; views: number }[]) {
  await requireUser('owner');
  const sql = db();
  const plat = ['tiktok', 'whatnot', 'other'].includes(platform) ? platform : 'other';
  const label = plat === 'whatnot' ? 'Whatnot show' : plat === 'tiktok' ? 'TikTok live' : 'Sale';
  let added = 0, updated = 0;
  for (const r of rows.slice(0, 2000)) {
    const date = String(r.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const gross = Math.max(0, Math.round(Number(r.gross) || 0));
    const net = r.net == null ? null : Math.max(0, Math.round(Number(r.net) || 0));
    const title = String(r.title || '').trim().slice(0, 200) || `${label} ${new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
    const key = `${plat}:${date}:${String(r.title || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60) || gross}`;
    const v = { platform: plat, date, title, gross_pence: gross, items_sold: Math.max(0, Math.round(Number(r.items) || 0)), views: Math.max(0, Math.round(Number(r.views) || 0)) || null,
      ...(net != null ? { payout_pence: net, fees_pence: Math.max(0, gross - net), payout_date: date } : {}) };
    const [ex] = await sql`select id from streams where room_id = ${key}`;
    if (ex) { await sql`update streams set ${sql(v)} where id = ${ex.id}`; updated++; }
    else { await sql`insert into streams ${sql({ ...v, room_id: key, source: plat, notes: `Imported (${label}).` })}`; added++; }
  }
  revalidatePath('/', 'layout');
  return { added, updated, merged: 0 };
}
