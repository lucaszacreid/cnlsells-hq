import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { recentAreaOrders } from '@/lib/customerMap';

export const dynamic = 'force-dynamic';

// New synced orders (postcode district only) for the live arcs on the customer globe.
export async function GET(req: Request) {
  await requireUser('owner');
  const s = new URL(req.url).searchParams.get('since');
  const since = s ? new Date(s) : new Date(Date.now() - 60e3);
  return NextResponse.json({ orders: await recentAreaOrders(isNaN(since.getTime()) ? new Date(Date.now() - 60e3) : since), now: new Date().toISOString() }, { headers: { 'cache-control': 'no-store' } });
}
