'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { parseBankTable, type BankRow } from '@/lib/bankImport';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';

export function BankImport({ save }: { save: (rows: BankRow[]) => Promise<{ added: number; skipped: number }> }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<BankRow[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const read = (t: string) => { setText(t); setMsg(''); if (!t.trim()) { setRows([]); setErr(''); return; } const r = parseBankTable(t); setRows(r.rows); setErr(r.error || (r.rows.length ? '' : 'No transactions found.')); };
  async function onFile(f: File) {
    setMsg(''); setErr('');
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      setBusy(true);
      const fd = new FormData(); fd.append('file', f);
      const res = await fetch('/api/bank-parse', { method: 'POST', body: fd }).then(r => r.json()).catch(() => ({ error: 'Upload failed' }));
      setBusy(false);
      if (res.error && !res.rows?.length) { setErr(res.error); setRows([]); } else { setRows(res.rows); setText(''); }
    } else read(await f.text());
  }
  const inn = rows.filter(r => r.amount_pence > 0).reduce((a, r) => a + r.amount_pence, 0), out = rows.filter(r => r.amount_pence < 0).reduce((a, r) => a - r.amount_pence, 0);
  const dates = rows.map(r => r.date).sort();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="cursor-pointer rounded-xl bg-ink px-4 py-2.5 text-[15px] font-bold text-white">Upload statement (CSV or PDF)
          <input type="file" accept=".csv,.txt,.tsv,.pdf,text/csv,application/pdf" multiple={false} className="hidden" onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
        <span className="text-[14px] text-taupe">or paste the rows below (include the header row)</span>
      </div>
      <textarea value={text} onChange={e => read(e.target.value)} rows={5} placeholder={'Date,Description,Amount,Balance\n01/03/2025,ROYAL MAIL,-12.40,1520.33'} className="mt-3 w-full rounded-xl border border-line p-3 font-mono text-[13px]" />
      {busy && <p className="mt-2 text-[14px] font-semibold">Reading the PDF…</p>}
      {err && <p className="mt-2 text-[14px] font-semibold text-red">{err}</p>}
      {rows.length > 0 && (
        <div className="mt-3 rounded-xl bg-paper p-4">
          <div className="text-[15px]"><b>{rows.length} transactions</b> from {fmtDate(dates[0])} to {fmtDate(dates.at(-1))} · in {gbp(inn)} · out {gbp(out)}</div>
          <div className="mt-2 max-h-56 overflow-auto text-[13px]">
            <table className="w-full"><tbody>{rows.slice(0, 40).map(r => (
              <tr key={r.ext_key} className="border-t border-line/60"><td className="py-1 pr-3 whitespace-nowrap">{fmtDate(r.date)}</td><td className="pr-3">{r.description}</td><td className={`num text-right whitespace-nowrap ${r.amount_pence > 0 ? 'text-good' : ''}`}>{gbp(r.amount_pence)}</td></tr>))}</tbody></table>
            {rows.length > 40 && <div className="pt-1 text-taupe">…and {rows.length - 40} more</div>}
          </div>
          <p className="mt-2 text-[13px] text-taupe">Check a few amounts: money in should be positive, money out negative. Lines you have imported before are skipped.</p>
          <button disabled={busy} onClick={async () => { setBusy(true); const r = await save(rows); setBusy(false); setMsg(`Added ${r.added} new transactions${r.skipped ? `, skipped ${r.skipped} already here` : ''}.`); setRows([]); setText(''); router.refresh(); }}
            className="mt-3 rounded-xl bg-gold px-4 py-2.5 text-[15px] font-bold text-ink">Import {rows.length} transactions</button>
        </div>
      )}
      {msg && <p className="mt-3 text-[15px] font-semibold text-good">{msg}</p>}
    </div>
  );
}

export function CatSelect({ id, value, options, action }: { id: number; value: string; options: { group: string; items: { value: string; label: string }[] }[]; action: (id: number, v: string) => Promise<void> }) {
  const [v, setV] = useState(value);
  const [pending, start] = useTransition();
  return (
    <select value={v} disabled={pending} onChange={e => { setV(e.target.value); start(() => action(id, e.target.value)); }}
      className={`w-full max-w-[260px] rounded-lg border px-2 py-1.5 text-[13px] ${v ? 'border-line bg-white' : 'border-gold bg-gold/15'}`}>
      <option value="">Choose what this is…</option>
      {options.map(g => <optgroup key={g.group} label={g.group}>{g.items.map(i => <option key={i.value} value={i.value}>{i.label}</option>)}</optgroup>)}
    </select>
  );
}

export function RecordAll({ action, count }: { action: () => Promise<number>; count: number }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<number | null>(null);
  const router = useRouter();
  if (!count && done == null) return null;
  return <button disabled={pending} onClick={() => start(async () => { setDone(await action()); router.refresh(); })} className="rounded-xl bg-ink px-4 py-2.5 text-[14px] font-bold text-white">
    {pending ? 'Recording…' : done != null ? `Recorded ${done}` : `Record all ${count} sorted lines`}</button>;
}

export function FixMisread({ action }: { action: () => Promise<{ removed: number; kept: number }> }) {
  const [pending, start] = useTransition();
  const [r, setR] = useState<{ removed: number; kept: number } | null>(null);
  const router = useRouter();
  return r ? <p className="font-semibold text-good">Removed {r.removed} misread lines, kept {r.kept} of your choices.</p>
    : <button disabled={pending} onClick={() => start(async () => { setR(await action()); router.refresh(); })} className="rounded-xl bg-red px-4 py-2.5 text-[15px] font-bold text-white">{pending ? 'Fixing…' : 'Fix misread lines'}</button>;
}
