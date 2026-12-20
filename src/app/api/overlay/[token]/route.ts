import { NextResponse } from 'next/server';
import { overlayState, overlayFeed } from '@/lib/overlay';

export const dynamic = 'force-dynamic';

// Public, but only with the private banner token. Shows TikTok handles and lot numbers only.
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = await overlayState();
  if (!o || token !== o.token) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const since = new URL(req.url).searchParams.get('since');
  const from = since ? new Date(since) : new Date(Date.now() - 20e3);
  return NextResponse.json(await overlayFeed(isNaN(from.getTime()) ? new Date(Date.now() - 20e3) : from), { headers: { 'cache-control': 'no-store' } });
}
