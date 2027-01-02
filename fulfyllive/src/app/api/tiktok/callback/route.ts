import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { exchangeCode } from '@/lib/tiktok';

// TikTok sends the owner back here after they approve the connection.
export async function GET(req: Request) {
  const u = await getUser();
  const url = new URL(req.url);
  if (!u || u.role !== 'owner') return NextResponse.redirect(new URL('/login', url));
  const code = url.searchParams.get('code');
  if (!code) return NextResponse.redirect(new URL('/settings?tt=nocode', url));
  try { await exchangeCode(code); return NextResponse.redirect(new URL('/settings?tt=connected', url)); }
  catch (e: any) { return NextResponse.redirect(new URL(`/settings?tt=error&m=${encodeURIComponent(String(e?.message || e).slice(0, 160))}`, url)); }
}
