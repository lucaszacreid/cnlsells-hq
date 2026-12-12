'use client';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { parseLiveExport, type LiveRow } from '@/lib/tiktokImport';
import { parseWhatnot, looksLikeWhatnot, type Payout } from '@/lib/whatnotImport';
import { parseGeneric, guessFields, type Field } from '@/lib/genericImport';

const gbp = (p: number) => (p / 100).toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
const dur = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;

type Res = { added: number; updated: number; merged: number };
type GenSave = (platform: string, rows: { date: string; title: string; gross: number; net: number | null; items: number; views: number }[]) => Promise<Res>;
const FIELD_LABEL: Record<Field, string> = { gross: 'Sales £', net: 'Earnings / payout £', items: 'Items sold', views: 'Viewers', ignore: '— ignore —' };
export function ImportStreams({ known, pickpackDates, save, saveWhatnot, knownPayouts, saveGeneric }: {
  known: string[]; pickpackDates: string[]; knownPayouts: string[];
  save: (rows: LiveRow[]) => Promise<Res>; saveWhatnot: (rows: Payout[]) => Promise<Res>; saveGeneric: GenSave;
}) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<(Res & { kind: string }) | null>(null);
  const [pending, start] = useTransition();
  const isWhatnot = useMemo(() => looksLikeWhatnot(text), [text]);
  const wn = useMemo(() => (isWhatnot ? parseWhatnot(text) : { rows: [] as Payout[], errors: [] as string[] }), [text, isWhatnot]);

  const kp = new Set(knownPayouts);
  const isTikTok = (/(room id|\bid\b)/i.test(text) && /start time/i.test(text)) || /ID:\s*\d{12,}/.test(text);
  const { rows, errors } = useMemo(() => (isTikTok ? parseLiveExport(text) : { rows: [] as LiveRow[], errors: [] as string[] }), [text, isTikTok]);
  const gen = useMemo(() => (text.trim() && !isWhatnot && !isTikTok ? parseGeneric(text) : null), [text, isWhatnot, isTikTok]);
  const [fields, setFields] = useState<Field[] | null>(null);
  const [plat, setPlat] = useState<string | null>(null);
  const width = gen ? Math.max(0, ...gen.rows.map(r => r.nums.length)) : 0;
  const f: Field[] = fields && fields.length === width ? fields : (gen ? guessFields(gen.rows[0]).concat(Array(Math.max(0, width - (gen.rows[0]?.nums.length ?? 0))).fill('ignore')) : []);
  const platform = plat ?? gen?.platform ?? 'other';
  const val = (r: { nums: { v: number }[] }, k: Field) => { const i = f.indexOf(k); return i >= 0 && r.nums[i] ? r.nums[i].v : null; };
  const genRows = gen ? gen.rows.map(r => ({ date: r.date, title: r.title, gross: Math.round((val(r, 'gross') ?? 0) * 100), net: val(r, 'net') == null ? null : Math.round(val(r, 'net')! * 100), items: val(r, 'items') ?? 0, views: val(r, 'views') ?? 0 })) : [];
  const knownSet = new Set(known);
  const status = (r: LiveRow) => knownSet.has(r.room_id) ? ['Update', 'bg-paper text-ink2'] : pickpackDates.includes(r.date) && rows.filter(x => x.date === r.date).length === 1 ? ['Add to Pick & Pack stream', 'bg-[#fbefcf] text-[#8a6200]'] : ['New', 'bg-[#e3f1e8] text-good'];
  const total = rows.reduce((a, r) => a + r.gross_pence, 0);

  if (result) return (
    <div className="rounded-2xl border-2 border-good bg-[#e3f1e8] p-6">
      <div className="text-xl font-extrabold text-good">Imported</div>
      {result.kind === 'generic' ? <p className="mt-1">{result.added} added, {result.updated} updated.</p> : result.kind === 'whatnot' ? <p className="mt-1">{result.added} new Whatnot payout{result.added === 1 ? '' : 's'} added{result.updated ? `, ${result.updated} already there` : ''}.</p> :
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
      <p className="text-[14px] text-ink2">Or paste anything else with dates and amounts (like your Whatnot shows list). It works out the rows and you confirm the columns. You always see a preview first.</p>
      <textarea value={text} onChange={e => { setText(e.target.value); setFields(null); setPlat(null); }} rows={8} placeholder="Paste your TikTok LIVE export or Whatnot payouts here"
        className="font-mono !text-[13px]" spellCheck={false} />
      {(isWhatnot ? wn.errors : errors).map((e, i) => <p key={i} className="text-sm font-semibold text-red">{e}</p>)}
      {gen && gen.rows.length === 0 && <p className="text-sm font-semibold text-red">Couldn't find any rows with a date and a £ amount in that. Try copying the whole table.</p>}
      {gen && gen.rows.length > 0 && <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div><label className="f">These are sales from</label><select value={platform} onChange={e => setPlat(e.target.value)} className="!w-44"><option value="whatnot">Whatnot</option><option value="tiktok">TikTok</option><option value="other">Somewhere else</option></select></div>
            <p className="pb-2 text-[15px]"><b>{genRows.length}</b> rows · <b>{gbp(genRows.reduce((a, r) => a + r.gross, 0))}</b> sales</p>
          </div>
          <button disabled={pending || !f.includes('gross')} onClick={() => start(async () => setResult({ ...(await saveGeneric(platform, genRows)), kind: 'generic' }))} className="min-h-11 rounded-xl bg-ink px-5 font-bold text-white disabled:opacity-50">{pending ? 'Importing…' : `Import ${genRows.length} ${platform === 'whatnot' ? 'Whatnot shows' : 'rows'}`}</button>
        </div>
        <p className="text-[13px] text-ink2">Check what each column is. Change any heading that's wrong. Nothing is saved until you press Import.</p>
        <div className="overflow-x-auto rounded-xl border border-line bg-white"><table className="t">
          <thead><tr><th>Date</th><th>Title</th>{Array.from({ length: width }, (_, i) => (
            <th key={i} className="r"><select value={f[i] ?? 'ignore'} onChange={e => { const n = [...f]; n[i] = e.target.value as Field; setFields(n); }} className={`!min-h-8 !w-auto !px-1 !py-0 !text-[12px] ${f[i] && f[i] !== 'ignore' ? '!border-ink font-bold' : ''}`}>
              {(Object.keys(FIELD_LABEL) as Field[]).map(k => <option key={k} value={k}>{FIELD_LABEL[k]}</option>)}</select></th>))}</tr></thead>
          <tbody>{gen.rows.map((r, j) => <tr key={j}><td className="whitespace-nowrap">{r.date}</td><td className="max-w-64 truncate">{r.title || <span className="text-taupe">untitled</span>}</td>
            {Array.from({ length: width }, (_, i) => <td key={i} className={`r ${f[i] && f[i] !== 'ignore' ? 'font-bold' : 'text-taupe'}`}>{r.nums[i]?.raw ?? ''}</td>)}</tr>)}</tbody>
        </table></div>
        <p className="text-[13px] text-taupe">Each row becomes a {platform === 'whatnot' ? 'Whatnot show' : 'stream'} in Sales. If you mark "Earnings / payout", the difference from sales is recorded as platform fees. Importing the same rows again updates them.</p>
      </>}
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
