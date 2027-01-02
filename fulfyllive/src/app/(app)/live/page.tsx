import { LiveScreen } from '@/components/LiveScreen';
import { liveState } from '@/lib/state';
import { settings } from '@/lib/live';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Live' };

export default async function LivePage() {
  const [state, s] = await Promise.all([liveState(), settings()]);
  return <LiveScreen initial={state as any} defaultCpu={Number(s?.default_cpu_pence) || 0} />;
}
