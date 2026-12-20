import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { currentSession, sessionStats, autoEnd } from '@/lib/live';
import { tiktokConfigured, getAuth, syncSince } from '@/lib/tiktokShop';
import { db } from '@/lib/db';
import { overlayControls } from '@/lib/overlay';

export const dynamic = 'force-dynamic';

export async function GET() {
  const u = await getUser();
  if (!u || u.role !== 'owner') return NextResponse.json({ error: 'sign in' }, { status: 401 });
  await autoEnd();
  let s = await currentSession();
  // nothing open: a quick look for fresh orders lets a live start itself even if a webhook was missed
  if (!s && tiktokConfigured()) {
    const a = await getAuth();
    if (a?.access_token && (!a.last_sync || Date.now() - new Date(a.last_sync).getTime() > 60e3)) {
      try { await syncSince(new Date(Date.now() - 15 * 60e3)); s = await currentSession(); } catch {}
    }
  }
  if (!s) return NextResponse.json({ session: null, connected: tiktokConfigured(), overlay: await overlayControls() });
  let syncError = '';
  // webhooks bring each sale in instantly; this re-check every ~45s catches any TikTok didn't deliver
  if (!s.practice && tiktokConfigured()) {
    const a = await getAuth();
    if (a?.access_token && (!a.last_sync || Date.now() - new Date(a.last_sync).getTime() > 45e3)) {
      try { await syncSince(new Date(new Date(s.started_at).getTime() - 5 * 60e3)); }
      catch (e: any) { syncError = String(e?.message || e); await db()`update tiktok_auth set last_error = ${syncError} where id = 1`; }
    }
  }
  return NextResponse.json({ ...(await sessionStats(s)), syncError, overlay: await overlayControls() });
}
