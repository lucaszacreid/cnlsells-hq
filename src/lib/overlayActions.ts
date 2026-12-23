'use server';
import { revalidatePath } from 'next/cache';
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

export async function setLineup(brandId: number | null, sizeRun: string[], itemLabel: string, rrp = '') {
  await requireUser('owner');
  const run = sizeRun.map(x => String(x).trim().slice(0, 8)).filter(Boolean).slice(0, 14).join(',');
  await db()`update overlay_state set brand_id = ${brandId || null}, size_run = ${run}, item_label = ${String(itemLabel || '').slice(0, 40)}, rrp = ${String(rrp || '').replace(/[^0-9.]/g, '').slice(0, 8)}, updated_at = now() where id = 1`; touch();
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
