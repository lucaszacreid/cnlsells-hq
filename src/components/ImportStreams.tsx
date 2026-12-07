'use client';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { parseLiveExport, type LiveRow } from '@/lib/tiktokImport';
import { parseWhatnot, looksLikeWhatnot, type Payout } from '@/lib/whatnotImport';

const gbp = (p: number) => (p / 100).toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
const dur = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;

type Res = { added: number; updated: number; merged: number };
export function ImportStreams({ known, pickpackDates, save, saveWhatnot, knownPayouts }: {
  known: string[]; pickpackDates: string[]; knownPayouts: string[];
  save: (rows: LiveRow[]) => Promise<Res>; saveWhatnot: (rows: Payout[]) => Promise<Res>;
}) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<(Res & { kind: string }) | null>(null);
  const [pending, start] = useTransition();
  const isWhatnot = useMemo(() => looksLikeWhatnot(text), [text]);
  const wn = useMemo(() => (isWhatnot ? parseWhatnot(text) : { rows: [] as Payout[], errors: [] as string[] }), [text, isWhatnot]);
  const { rows, errors } = useMemo(() => (text.trim() && !isWhatnot ? parseLiveExport(text) : { rows: [] as LiveRow[], errors: [] as string[] }), [text, isWhatnot]);
  const kp = new Set(knownPayouts);
  const knownSet = new Set(known);
  const status = (r: LiveRow) => knownSet.has(r.room_id) ? ['Update', 'bg-paper text-ink2'] : pickpackDates.includes(r.date) && rows.filter(x => x.date === r.date).length === 1 ? ['Add to Pick & Pack stream', 'bg-[#fbefcf] text-[#8a6200]'] : ['New', 'bg-[#e3f1e8] text-good'];
  const total = rows.reduce((a, r) => a + r.gross_pence, 0);

  if (result) return (
    <div className="rounded-2xl border-2 border-good bg-[#e3f1e8] p-6">
      <div className="text-xl font-extrabold text-good">Imported</div>
      {result.kind === 'whatnot' ? <p className="mt-1">{result.added} new Whatnot payout{result.added === 1 ? '' : 's'} added{result.updated ? `, ${result.updated} already there` : ''}.</p> :
      <p className="mt-1">{result.added} new stream{result.added === 1 ? '' : 's'} added, {result.updated} updated{result.merged ? `, ${result.merged} matched to Pick & Pack streams` : ''}.</p>}
      <div className="mt-4 flex flex-wrap gap-2"><Link href="/sales" className="inline-flex min-h-11 items-center rounded-xl bg-ink px-4 font-bold text-white">See streams</Link>
        <button onClick={() => { setResult(null); setText(''); }} className="min-h-11 rounded-xl border-2 border-ink px-4 font-bold">Import more</button></div>
    </div>);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-paper p-4 text-[14px]"><b className="mb-1 block">TikTok LIVE data</b>Seller Center → LIVE data → export to Excel. Select the whole table (Ctrl+A / Cmd+A), copy, paste.</div>
        <div className="rounded-xl bg-paper p-4 text-[14px]"><b className="mb-1 block">Whatnot payouts</b>Whatnot → Payouts/Balance. Select the list of payouts (amounts, "Bank account", dates), copy, paste.</div>
      </div>
      <p className="text-[14px] text-ink2">It works out which one you've pasted. You'll see a preview before anything is saved.</p>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} placeholder="Paste your TikTok LIVE export or Whatnot payouts here"
        className="font-mono !text-[13px]" spellCheck={false} />
      {(isWhatnot ? wn.errors : errors).map((e, i) => <p key={i} className="text-sm font-semibold text-red">{e}</p>)}
      {isWhatnot && wn.rows.length > 0 && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px]"><span className="mr-2 rounded-full bg-[#ffe14d] px-2.5 py-0.5 text-[12px] font-extrabold text-ink">WHATNOT</span><b>{wn.rows.length}</b> payouts · <b>{gbp(wn.rows.reduce((a, r) => a + r.amount_pence, 0))}</b> · {wn.rows.filter(r => !kp.has(r.ext_key)).length} new</p>
          <button disabled={pending} onClick={() => start(async () => setResult({ ...(await saveWhatnot(wn.rows)), kind: 'whatnot' }))} className="min-h-11 rounded-xl bg-ink px-5 font-bold text-white disabled:opacity-50">{pending ? 'Importing…' : `Import ${wn.rows.length} Whatnot payouts`}</button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-white"><table className="t">
          <thead><tr><th>Paid out</th><th>Arrived</th><th className="r">Amount</th><th>Status</th><th>Will</th></tr></thead>
          <tbody>{wn.rows.map(r => <tr key={r.ext_key}><td>{r.initiated_at}</td><td>{r.completed_at || '—'}</td><td className="r font-bold">{gbp(r.amount_pence)}</td><td>{r.status}</td>
            <td>{kp.has(r.ext_key) ? <span className="rounded-full bg-paper px-2.5 py-0.5 text-[12px] font-bold text-ink2">Already in</span> : <span className="rounded-full bg-[#e3f1e8] px-2.5 py-0.5 text-[12px] font-bold text-good">New</span>}</td></tr>)}</tbody>
        </table></div>
        <p className="text-[13px] text-taupe">Whatnot payouts are what reached your bank, after Whatnot's fees. They're recorded as Whatnot income, separate from TikTok.</p>
      </>}
      {rows.length > 0 && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px]"><b>{rows.length}</b> streams found · <b>{gbp(total)}</b> total GMV · {rows.filter(r => !knownSet.has(r.room_id)).length} new</p>
          <button disabled={pending} onClick={() => start(async () => setResult({ ...(await save(rows)), kind: 'tiktok' }))} className="min-h-11 rounded-xl bg-ink px-5 font-bold text-white disabled:opacity-50">{pending ? 'Importing…' : `Import ${rows.length} streams`}</button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-white"><table className="t">
          <thead><tr><th>Date</th><th>Title</th><th className="r">Length</th><th className="r">GMV</th><th className="r">Items</th><th className="r">Customers</th><th className="r">Views</th><th>Will</th></tr></thead>
          <tbody>{rows.map(r => { const [l, c] = status(r); return (
            <tr key={r.room_id}><td className="whitespace-nowrap">{r.start_at.slice(0, 16)}</td><td>{r.title}</td><td className="r">{dur(r.duration_mins)}</td><td className="r font-bold">{gbp(r.gross_pence)}</td>
              <td className="r">{r.items_sold}</td><td className="r">{r.customers}</td><td className="r">{r.views.toLocaleString('en-GB')}</td><td><span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-bold ${c}`}>{l}</span></td></tr>); })}</tbody>
        </table></div>
      </>}
    </div>
  );
}
