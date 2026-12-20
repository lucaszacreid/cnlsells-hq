import type { Metadata, Viewport } from 'next';
import { requireUser } from '@/lib/auth';
import { currentSession, sessionStats, autoEnd } from '@/lib/live';
import { tiktokConfigured } from '@/lib/tiktokShop';
import { MiniBoard } from '@/components/MiniBoard';
import { overlayControls } from '@/lib/overlay';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Live profit', appleWebApp: { capable: true, title: 'Live profit', statusBarStyle: 'black-translucent' } };
export const viewport: Viewport = { themeColor: '#231d0e', width: 'device-width', initialScale: 1 };

export default async function Mini() {
  await requireUser('owner');
  await autoEnd();
  const s = await currentSession();
  const overlay = await overlayControls();
  return <MiniBoard initial={s ? { ...(await sessionStats(s)), overlay } : { session: null, connected: tiktokConfigured(), overlay }} />;
}
