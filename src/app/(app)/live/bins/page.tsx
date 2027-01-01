import { requireUser } from '@/lib/auth';
import { binBoard } from '@/lib/bins';
import { BinBoard } from '@/components/BinBoard';

export const dynamic = 'force-dynamic';

export default async function BinsPage() {
  await requireUser('owner');
  return <BinBoard initial={await binBoard()} />;
}
