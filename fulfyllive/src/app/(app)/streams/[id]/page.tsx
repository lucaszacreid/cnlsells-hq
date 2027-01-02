import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { streamStats } from '@/lib/live';
import { StreamDetail } from '@/components/StreamDetail';

export const dynamic = 'force-dynamic';

export default async function StreamPage({ params }: { params: Promise<{ id: string }> }) {
  const [s] = await db()`select * from streams where id = ${Number((await params).id) || 0}`;
  if (!s) notFound();
  const L = await streamStats(s);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Link href="/streams" className="text-sm text-white/60 hover:text-white">← Streams</Link>
      <h1 className="display mt-2 text-5xl">{s.title}</h1>
      <p className="mb-4 text-white/55">{new Date(s.started_at).toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/London' })} · {L.totals.minutes} minutes</p>
      <StreamDetail L={L} />
    </main>
  );
}
