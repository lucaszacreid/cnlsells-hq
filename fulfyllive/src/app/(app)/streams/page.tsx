import Link from 'next/link';
import { db } from '@/lib/db';
import { streamStats } from '@/lib/live';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Streams' };
const gbp = (p: number) => (p < 0 ? '−' : '') + '£' + Math.round(Math.abs(p) / 100).toLocaleString('en-GB');

export default async function Streams() {
  const rows: any[] = await db()`select * from streams order by started_at desc limit 60`;
  const stats = await Promise.all(rows.map(s => streamStats(s)));
  const real = stats.filter(s => !s.stream.practice);
  const tot = real.reduce((a, s) => ({ g: a.g + s.totals.gross, p: a.p + s.totals.profit, i: a.i + s.totals.items }), { g: 0, p: 0, i: 0 });
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="display text-5xl">Streams</h1>
      <p className="mt-1 text-white/60">Each stream keeps its own cost per item. Open one to change it after the fact.</p>
      <div className="mt-6 grid grid-cols-3 gap-3">
        {[['Sales', gbp(tot.g)], ['Profit', gbp(tot.p)], ['Items', tot.i.toLocaleString('en-GB')]].map(([l, v]) => <div key={l} className="card p-5"><div className="text-sm text-white/55">{l}</div><div className="display text-4xl num">{v}</div></div>)}
      </div>
      <div className="card mt-6 overflow-x-auto p-2 sm:p-4">
        <table className="w-full text-[14px]">
          <thead><tr className="text-left text-[12px] uppercase tracking-wide text-white/50">{['Stream', 'Items', 'Sales', 'Cost / item', 'Profit', 'Margin'].map((h, i) => <th key={h} className={`px-3 py-2 ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{stats.map(s => (
            <tr key={s.stream.id} className="border-t border-white/5 hover:bg-white/[0.03]">
              <td className="px-3 py-3"><Link href={`/streams/${s.stream.id}`} className="font-bold underline-offset-2 hover:underline">{s.stream.title}</Link>
                <div className="text-[12px] text-white/50">{new Date(s.stream.startedAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })} · {s.totals.minutes} min{s.stream.practice ? ' · practice' : ''}{!s.stream.endedAt ? ' · live now' : ''}</div></td>
              <td className="px-3 py-3 text-right num">{s.totals.items}</td><td className="px-3 py-3 text-right num">{gbp(s.totals.gross)}</td>
              <td className={`px-3 py-3 text-right num ${s.stream.cpuSet ? '' : 'text-amber-300'}`}>{s.stream.cpu ? '£' + (s.stream.cpu / 100).toFixed(2) : 'not set'}</td>
              <td className={`px-3 py-3 text-right font-extrabold num ${s.totals.profit < 0 ? 'text-red' : 'text-good'}`}>{gbp(s.totals.profit)}</td>
              <td className="px-3 py-3 text-right num">{Math.round(s.totals.margin * 100)}%</td>
            </tr>))}
            {!stats.length && <tr><td colSpan={6} className="px-3 py-8 text-white/50">No streams yet. Start one from the Live screen.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  );
}
