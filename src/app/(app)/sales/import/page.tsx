import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { PageHeader, Card } from '@/components/ui';
import { ImportStreams } from '@/components/ImportStreams';
import { importStreams, importWhatnot, importGenericStreams } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Import() {
  await requireUser('owner');
  const known = (await db()`select room_id from streams where room_id is not null`).map((r: any) => r.room_id as string);
  const pp = (await db()`select date from streams where room_id is null`).map((r: any) => r.date as string);
  const kp = (await db()`select ext_key from platform_payouts where ext_key is not null`).map((r: any) => r.ext_key as string);
  return (
    <>
      <PageHeader title="Import sales" sub="Paste any sales data: TikTok LIVE exports, Whatnot shows or payouts, or any table with dates and amounts. It works out what it is. Paste again any time: nothing is ever duplicated." />
      <Card><ImportStreams known={known} pickpackDates={pp} save={importStreams} saveWhatnot={importWhatnot} knownPayouts={kp} saveGeneric={importGenericStreams} /></Card>
      <p className="mt-4 text-[13px] text-taupe">GMV is TikTok's sales figure before cancellations and fees. Add each stream's fees, shipping and payout from the settlement to get exact profit.</p>
    </>
  );
}
