import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { PageHeader, Card } from '@/components/ui';
import { ImportStreams } from '@/components/ImportStreams';
import { importStreams } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Import() {
  await requireUser('owner');
  const known = (await db()`select room_id from streams where room_id is not null`).map((r: any) => r.room_id as string);
  const pp = (await db()`select date from streams where room_id is null`).map((r: any) => r.date as string);
  return (
    <>
      <PageHeader title="Import streams" sub="Paste your TikTok LIVE data export and every stream is added with its sales, length, viewers and customers. Paste again any time: streams already imported are updated, never duplicated." />
      <Card><ImportStreams known={known} pickpackDates={pp} save={importStreams} /></Card>
      <p className="mt-4 text-[13px] text-taupe">GMV is TikTok's sales figure before cancellations and fees. Add each stream's fees, shipping and payout from the settlement to get exact profit.</p>
    </>
  );
}
