'use client';
import { useState } from 'react';

const money = (n: number) => '£' + n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function InvoiceLines() {
  const [rows, setRows] = useState([{ d: '', q: '', u: '' }, { d: '', q: '', u: '' }, { d: '', q: '', u: '' }]);
  const set = (i: number, k: 'd' | 'q' | 'u', v: string) => setRows(r => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const amt = (x: { q: string; u: string }) => (Number(x.q) || 0) * (Number(x.u) || 0);
  const total = rows.reduce((a, x) => a + amt(x), 0), units = rows.reduce((a, x) => a + (Number(x.q) || 0), 0);
  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1fr)_90px_110px_110px_32px] gap-2 px-1 pb-1 text-[12px] font-bold text-taupe sm:grid"><span>Item</span><span>Qty</span><span>£ each</span><span className="text-right">Amount</span><span /></div>
      <div className="space-y-2">{rows.map((x, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr] gap-2 rounded-xl border border-line p-2 sm:grid-cols-[minmax(0,1fr)_90px_110px_110px_32px] sm:items-center sm:border-0 sm:p-0">
          <input name={`desc_${i}`} value={x.d} onChange={e => set(i, 'd', e.target.value)} placeholder="e.g. Men's short sleeve polo shirts, mixed sizes" className="col-span-2 sm:col-span-1" />
          <input name={`qty_${i}`} value={x.q} onChange={e => set(i, 'q', e.target.value)} inputMode="numeric" placeholder="Qty" />
          <input name={`unit_${i}`} value={x.u} onChange={e => set(i, 'u', e.target.value)} inputMode="decimal" placeholder="£ each" />
          <span className="text-right font-bold tabular-nums">{amt(x) ? money(amt(x)) : ''}</span>
          <button type="button" onClick={() => setRows(r => r.length > 1 ? r.filter((_, j) => j !== i) : r)} className="text-taupe hover:text-red" aria-label="Remove line">×</button>
        </div>))}</div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setRows(r => r.length < 30 ? [...r, { d: '', q: '', u: '' }] : r)} className="rounded-lg border border-line px-3 py-2 text-[13px] font-bold">+ Add line</button>
        <div className="text-right"><span className="text-taupe">{units} units · </span><b className="text-lg">{money(total)}</b></div>
      </div>
    </div>
  );
}
