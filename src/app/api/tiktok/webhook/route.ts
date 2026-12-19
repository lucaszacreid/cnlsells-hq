import { NextResponse } from 'next/server';
import { webhookValid, fetchOrders } from '@/lib/tiktokShop';

// TikTok Shop pushes ORDER_STATUS_CHANGE (type 1) here the moment an order is placed or changes.
export async function POST(req: Request) {
  const raw = await req.text();
  if (!webhookValid(raw, req.headers.get('authorization'))) return new NextResponse('bad signature', { status: 401 });
  try {
    const j = JSON.parse(raw);
    const id = j?.data?.order_id;
    if (id) await fetchOrders([String(id)]);
  } catch (e) { console.error('[tiktok webhook]', e); }
  return NextResponse.json({ ok: true });
}
