import { notFound } from 'next/navigation';
import { overlayState } from '@/lib/overlay';
import { db } from '@/lib/db';
import { BRAND } from '@/lib/brand';
import { StreamBanner } from '@/components/StreamBanner';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Stream banner', robots: { index: false } };

export default async function Overlay({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ look?: string; demo?: string }> }) {
  const { token } = await params; const sp = await searchParams;
  const o = await overlayState();
  if (!o || token !== o.token) notFound();
  const [s] = await db()`select tiktok_account, business_name from settings where id = 1`;
  const brand = String(s?.tiktok_account || s?.business_name || BRAND.name).toUpperCase();
  return <StreamBanner token={token} brand={brand} look={sp.look === 'overlay' ? 'overlay' : 'screen'} demo={sp.demo === '1'} />;
}
