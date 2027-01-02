import { requireUser } from '@/lib/auth';
import { liveState } from '@/lib/state';
import { MiniScreen } from '@/components/MiniScreen';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pop-up', appleWebApp: { capable: true, title: 'FulfylLive', statusBarStyle: 'black-translucent' as const } };

export default async function Mini() {
  await requireUser('owner');
  return <MiniScreen initial={(await liveState()) as any} />;
}
