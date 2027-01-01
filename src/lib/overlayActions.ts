'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from './db';
import { requireUser } from './auth';

const touch = () => { revalidatePath('/live'); revalidatePath('/mini'); };

export async function setSizes(text: string) { await requireUser('owner'); await db()`update overlay_state set sizes = ${String(text).slice(0, 140)}, updated_at = now() where id = 1`; touch(); }
export async function setMode(mode: 'regular' | 'sudden') { await requireUser('owner'); await db()`update overlay_state set auction_mode = ${mode === 'sudden' ? 'sudden' : 'regular'}, mode_changed_at = now() where id = 1`; touch(); }
export async function startCountdown(minutes: number, label = 'Next giveaway') {
  await requireUser('owner');
  const m = Math.max(0, Math.min(120, Number(minutes) || 0));
  await db()`update overlay_state set countdown_until = ${m ? new Date(Date.now() + m * 60e3) : null}, countdown_label = ${label} where id = 1`; touch();
}
export async function toggleBanner(key: 'tips' | 'popups', on: boolean) {
  await requireUser('owner');
  if (key === 'tips') await db()`update overlay_state set tips_on = ${on} where id = 1`; else await db()`update overlay_state set popups_on = ${on} where id = 1`;
  touch();
}
export async function saveBannerTexts(f: FormData) {
  await requireUser('owner');
  const g = (k: string) => String(f.get(k) || '').trim().slice(0, 220);
  await db()`update overlay_state set tip_custom = ${g('tip_custom')}, tip_sudden = ${g('tip_sudden')}, tip_regular = ${g('tip_regular')} where id = 1`; touch();
}
export async function newBannerLink() { await requireUser('owner'); await db()`update overlay_state set token = md5(random()::text || clock_timestamp()::text) where id = 1`; touch(); }

/** Remember what was on the banner and when, so each win can be matched to its lot (buyer bins). */
async function logLot(lot: number | null, brandId: number | null, label: string) {
  const [b] = brandId ? await db()`select name from overlay_brands where id = ${brandId}` : [null as any];
  const text = [b?.name, String(label || '').trim()].filter(Boolean).join(' ').slice(0, 80);
  await db()`insert into lot_log (lot_no, label) values (${lot}, ${text})`.catch(() => {});
}
export async function setLineup(brandId: number | null, sizeRun: string[], itemLabel: string, rrp = '') {
  await requireUser('owner');
  const run = sizeRun.map(x => String(x).trim().slice(0, 8)).filter(Boolean).slice(0, 14).join(',');
  await db()`update overlay_state set brand_id = ${brandId || null}, size_run = ${run}, item_label = ${String(itemLabel || '').slice(0, 40)}, rrp = ${String(rrp || '').replace(/[^0-9.]/g, '').slice(0, 8)}, updated_at = now() where id = 1`; touch();
  await logLot(null, brandId, itemLabel);
}
export async function addBrand(name: string, dataUrl: string) {
  await requireUser('owner');
  const n = String(name || '').trim().slice(0, 40); if (!n) return { error: 'Add a brand name' };
  let logo = '', type = 'image/png';
  if (dataUrl) {
    const m = /^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) return { error: 'That logo file could not be read' };
    if (m[3].length > 700_000) return { error: 'Logo too big' };
    logo = m[3]; type = m[1];
  }
  await db()`insert into overlay_brands (name, logo, logo_type) values (${n}, ${logo}, ${type})`; touch(); return { ok: true };
}
export async function deleteBrand(id: number) {
  await requireUser('owner');
  await db()`update overlay_state set brand_id = null where brand_id = ${id}`;
  await db()`delete from overlay_brands where id = ${id}`; touch();
}

export async function setNextUp(text: string) { await requireUser('owner'); await db()`update overlay_state set next_up = ${String(text || '').slice(0, 60)} where id = 1`; touch(); }
export async function setGoal(target: number, label: string) {
  await requireUser('owner');
  const t = Math.max(0, Math.min(999, Math.round(Number(target) || 0)));
  await db()`update overlay_state set goal_target = ${t}, goal_label = ${String(label || '').slice(0, 40)}, goal_start = ${t ? new Date() : null} where id = 1`; touch();
}
export async function startFlash(minutes: number, label: string) {
  await requireUser('owner');
  const m = Math.max(0, Math.min(60, Number(minutes) || 0));
  await db()`update overlay_state set flash_until = ${m ? new Date(Date.now() + m * 60e3) : null}, flash_label = ${String(label || '').slice(0, 40)} where id = 1`; touch();
}

function parseLogo(dataUrl: string) {
  const m = /^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m || m[3].length > 700_000) return null;
  return { type: m[1], b64: m[3] };
}
export async function setShopLogo(dataUrl: string) {
  await requireUser('owner');
  const l = dataUrl ? parseLogo(dataUrl) : { type: 'image/png', b64: '' };
  if (!l) return { error: 'That logo file could not be read' };
  await db()`update overlay_state set shop_logo = ${l.b64}, shop_logo_type = ${l.type}, shop_logo_v = coalesce(shop_logo_v,0) + 1 where id = 1`; touch(); return { ok: true };
}
export async function setLogoMono(on: boolean) { await requireUser('owner'); await db()`update overlay_state set logo_mono = ${!!on} where id = 1`; touch(); }

type Item = { brandId: number | null; label: string; rrp: string; sizes: string[] };
const clean = (x: any): Item => ({ brandId: Number(x?.brandId) || null, label: String(x?.label || '').slice(0, 40), rrp: String(x?.rrp || '').replace(/[^0-9.]/g, '').slice(0, 8), sizes: (Array.isArray(x?.sizes) ? x.sizes : []).map((z: any) => String(z).slice(0, 8)).slice(0, 14) });
export async function saveRunSheet(items: Item[]) {
  await requireUser('owner');
  const list = (items || []).slice(0, 60).map(clean);
  await db()`update overlay_state set lineup = ${db().json(list as any)}, lineup_idx = least(lineup_idx, ${list.length - 1}) where id = 1`;
  await db()`update run_sheets set items = ${db().json(list as any)}, updated_at = now() where id = (select sheet_id from overlay_state where id = 1)`; // keep the loaded sheet in step
  touch();
}
/** Put run-sheet item n on the banner (wraps nothing: stops at the ends). */
export async function showRunItem(n: number) {
  await requireUser('owner');
  const [o] = await db()`select lineup from overlay_state where id = 1`;
  const list: Item[] = Array.isArray(o?.lineup) ? o.lineup : [];
  if (!list.length) return;
  const i = Math.max(0, Math.min(list.length - 1, Math.round(n)));
  const it = clean(list[i]);
  await db()`update overlay_state set lineup_idx = ${i}, brand_id = ${it.brandId}, item_label = ${it.label}, rrp = ${it.rrp}, size_run = ${it.sizes.join(',')}, updated_at = now() where id = 1`; touch();
  await logLot(i + 1, it.brandId, it.label);
}

// ---- saved run sheets (plan lineups before a live) ----
export async function createSheet(f: FormData) {
  await requireUser('owner');
  const name = String(f.get('name') || '').trim().slice(0, 60) || `Live ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  const [r] = await db()`insert into run_sheets (name) values (${name}) returning id`;
  redirect(`/live?tab=sheets&sheet=${r.id}`);
}
export async function saveSheet(id: number, name: string, items: Item[]) {
  await requireUser('owner');
  const list = (items || []).slice(0, 80).map(clean);
  await db()`update run_sheets set name = ${String(name || '').trim().slice(0, 60) || 'Untitled sheet'}, items = ${db().json(list as any)}, updated_at = now() where id = ${id}`;
  const [o] = await db()`select sheet_id from overlay_state where id = 1`;
  if (o?.sheet_id === id) await db()`update overlay_state set lineup = ${db().json(list as any)}, lineup_idx = least(lineup_idx, ${list.length - 1}) where id = 1`;
  revalidatePath('/live'); revalidatePath('/mini');
}
export async function duplicateSheet(id: number) {
  await requireUser('owner');
  const [r] = await db()`insert into run_sheets (name, items) select name || ' (copy)', items from run_sheets where id = ${id} returning id`;
  redirect(`/live?tab=sheets&sheet=${r.id}`);
}
export async function deleteSheet(id: number) {
  await requireUser('owner');
  await db()`update overlay_state set sheet_id = null where sheet_id = ${id}`;
  await db()`delete from run_sheets where id = ${id}`;
  redirect('/live?tab=sheets');
}
/** Load a saved sheet onto the banner controls; optionally put item 1 on screen straight away. */
export async function loadSheet(id: number, showFirst = true) {
  await requireUser('owner');
  const [sh] = await db()`select items from run_sheets where id = ${id}`;
  if (!sh) return;
  const list: Item[] = (Array.isArray(sh.items) ? sh.items : []).map(clean);
  await db()`update overlay_state set sheet_id = ${id}, lineup = ${db().json(list as any)}, lineup_idx = -1 where id = 1`;
  if (showFirst && list.length) await showRunItem(0); else touch();
}
