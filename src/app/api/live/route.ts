import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { currentSession, sessionStats } from '@/lib/live';
import { tiktokConfigured, getAuth, syncSince } from '@/lib/tiktokShop';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const u = await getUser();
  if (!u || u.role !== 'owner') return NextResponse.json({ error: 'sign in' }, { status: 401 });
  const s = await currentSession();
  if (!s) return NextResponse.json({ session: null });
  let syncError = '';
  // webhooks bring each sale in instantly; this re-check every ~45s catches any TikTok didn't deliver
  if (!s.practice && tiktokConfigured()) {
    const a = await getAuth();
    if (a?.access_token && (!a.last_sync || Date.now() - new Date(a.last_sync).getTime() > 45e3)) {
      try { await syncSince(new Date(new Date(s.started_at).getTime() - 5 * 60e3)); }
      catch (e: any) { syncError = String(e?.message || e); await db()`update tiktok_auth set last_error = ${syncError} where id = 1`; }
    }
  }
  return NextResponse.json({ ...(await sessionStats(s)), syncError });
}
