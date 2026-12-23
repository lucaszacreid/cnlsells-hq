import { db } from '@/lib/db';
import { overlayState } from '@/lib/overlay';

// Brand logo for the viewer banner (needs the private banner token, like the banner itself).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const o = await overlayState();
  if (!o || token !== o.token) return new Response('not found', { status: 404 });
  const [b] = id === 'shop' ? [{ logo: o.shop_logo, logo_type: o.shop_logo_type }] : await db()`select logo, logo_type from overlay_brands where id = ${Number(id) || 0}`;
  if (!b?.logo) return new Response('not found', { status: 404 });
  return new Response(Buffer.from(b.logo, 'base64'), { headers: { 'content-type': b.logo_type || 'image/png', 'cache-control': 'public, max-age=31536000, immutable' } });
}
