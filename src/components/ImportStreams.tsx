'use client';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { parseLiveExport, type LiveRow } from '@/lib/tiktokImport';

const gbp = (p: number) => (p / 100).toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
const dur = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;

export function ImportStreams({ known, pickpackDates, save }: {
  known: string[]; pickpackDates: string[];
  save: (rows: LiveRow[]) => Promise<{ added: number; updated: number; merged: number }>;
}) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ added: number; updated: number; merged: number } | null>(null);
  const [pending, start] = useTransition();
  const { rows, errors } = useMemo(() => (text.trim() ? parseLiveExport(text) : { rows: [], errors: [] }), [text]);
  const knownSet = new Set(known);
  const status = (r: LiveRow) => knownSet.has(r.room_id) ? ['Update', 'bg-paper text-ink2'] : pickpackDates.includes(r.date) && rows.filter(x => x.date === r.date).length === 1 ? ['Add to Pick & Pack stream', 'bg-[#fbefcf] text-[#8a6200]'] : ['New', 'bg-[#e3f1e8] text-good'];
  const total = rows.reduce((a, r) => a + r.gross_pence, 0);

  if (result) return (
    <div className="rounded-2xl border-2 border-good bg-[#e3f1e8] p-6">
      <div className="text-xl font-extrabold text-good">Imported</div>
      <p className="mt-1">{result.added} new stream{result.added === 1 ? '' : 's'} added, {result.updated} updated{result.merged ? `, ${result.merged} matched to Pick & Pack streams` : ''}.</p>
      <div className="mt-4 flex flex-wrap gap-2"><Link href="/sales" className="inline-flex min-h-11 items-center rounded-xl bg-ink px-4 font-bold text-white">See streams</Link>
        <button onClick={() => { setResult(null); setText(''); }} className="min-h-11 rounded-xl border-2 border-ink px-4 font-bold">Import more</button></div>
    </div>);

  return (
    <div className="space-y-5">
      <ol className="list-decimal space-y-1 pl-5 text-[15px]">
        <li>In TikTok Shop Seller Center, open LIVE data and export it to Excel.</li>
        <li>In Excel, select the whole table (click any cell, then Ctrl+A / Cmd+A) and copy it.</li>
        <li>Paste it in the box below. You'll see a preview before anything is saved.</li>
      </ol>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} placeholder="Paste here, including the header row (Room ID, Room Title, Start Time…)"
        className="font-mono !text-[13px]" spellCheck={false} />
      {errors.map((e, i) => <p key={i} className="text-sm font-semibold text-red">{e}</p>)}
      {rows.length > 0 && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px]"><b>{rows.length}</b> streams found · <b>{gbp(total)}</b> total GMV · {rows.filter(r => !knownSet.has(r.room_id)).length} new</p>
          <button disabled={pending} onClick={() => start(async () => setResult(await save(rows)))} className="min-h-11 rounded-xl bg-ink px-5 font-bold text-white disabled:opacity-50">{pending ? 'Importing…' : `Import ${rows.length} streams`}</button>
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
