'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { InvoiceDraft, DraftLine } from '@/lib/invoiceParse';

type Save = (d: any) => Promise<number>;
const money = (p: number) => (p / 100).toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
const toP = (s: string) => Math.round((Number(String(s).replace(/[£,\s]/g, '')) || 0) * 100);

export function InvoiceImport({ save, suppliers }: { save: Save; suppliers: string[] }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [hot, setHot] = useState(false);
  const [d, setD] = useState<(InvoiceDraft & { status: string; expected_date: string; description: string; paid: string }) | null>(null);
  const [pending, start] = useTransition();

  async function read(f: File) {
    setErr(''); setD(null); setFile(f);
    if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { setErr('Please choose a PDF invoice.'); return; }
    if (f.size > 4_300_000) { setErr('That PDF is over 4 MB. Enter it by hand below and attach it afterwards.'); return; }
    setBusy('Reading the invoice…');
    const fd = new FormData(); fd.append('file', f);
    const r = await fetch('/api/invoice-parse', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({ error: 'Something went wrong reading it.' }));
    setBusy('');
    if (!r.ok) { setErr(j.error); return; }
    setD({ ...j, status: 'received', expected_date: '', description: (j.lines as DraftLine[]).filter(l => !l.is_charge).map(l => l.description).slice(0, 3).join(', '), paid: '' });
  }
  const set = (k: string, v: any) => setD(x => (x ? { ...x, [k]: v } : x));
  const setLine = (i: number, k: keyof DraftLine, v: any) => setD(x => {
    if (!x) return x;
    const lines = x.lines.map((l, j) => {
      if (j !== i) return l;
      const n = { ...l, [k]: v };
      if (k === 'qty' || k === 'unit_pence') n.net_pence = Math.round(Number(n.qty) * Number(n.unit_pence));
      return n;
    });
    return { ...x, lines };
  });
  const lines = d?.lines ?? [];
  const net = lines.reduce((a, l) => a + l.net_pence, 0), vat = lines.reduce((a, l) => a + l.vat_pence, 0), total = net + vat;
  const units = lines.filter(l => !l.is_charge).reduce((a, l) => a + Number(l.qty || 0), 0);
  const matches = d?.doc_total != null ? Math.abs(total - d.doc_total) <= 1 : null;

  function submit() {
    if (!d) return;
    start(async () => {
      const id = await save({ supplier: d.supplier, invoice_no: d.invoice_no, description: d.description, order_date: d.date, due_date: d.due_date,
        expected_date: d.expected_date, status: d.status, billed_to: d.billed_to, paid_now: toP(d.paid), lines });
      if (file) { const fd = new FormData(); fd.append('entity', 'stock'); fd.append('id', String(id)); fd.append('file', file); await fetch('/api/files', { method: 'POST', body: fd }).catch(() => {}); }
      router.push(`/stock/${id}?saved=1`);
    });
  }

  const inp = 'w-full min-h-10 rounded-lg border-[1.5px] border-line bg-white px-2 text-[15px]';
  return (
    <div className="space-y-5">
      <label onDragOver={e => { e.preventDefault(); setHot(true); }} onDragLeave={() => setHot(false)} onDrop={e => { e.preventDefault(); setHot(false); const f = e.dataTransfer.files[0]; f && read(f); }}
        className={`flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-2xl border-[3px] border-dashed p-6 text-center ${hot ? 'border-ink bg-paper' : 'border-taupe-l bg-white'}`}>
        <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={e => { const f = e.target.files?.[0]; f && read(f); }} />
        <span className="text-lg font-extrabold">{busy || (file ? `${file.name}: drop another to replace` : 'Drop the supplier invoice PDF here')}</span>
        <span className="mt-1 text-sm text-taupe">The supplier, items, quantities, prices and VAT are read for you to check.</span>
      </label>
      {err && <p className="rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">{err}</p>}
      {d && <>
        {d.warnings.map((w, i) => <p key={i} className="rounded-lg border-2 border-gold bg-[#fbefcf] p-3 text-sm font-semibold text-[#6b4c00]">{w}</p>)}
        <div className="grid gap-3 sm:grid-cols-3">
          <L t="Supplier"><input className={inp} list="inv-sup" value={d.supplier} onChange={e => set('supplier', e.target.value)} /><datalist id="inv-sup">{suppliers.map(s => <option key={s} value={s} />)}</datalist></L>
          <L t="Invoice no."><input className={inp} value={d.invoice_no} onChange={e => set('invoice_no', e.target.value)} /></L>
          <L t="Billed to"><input className={inp} value={d.billed_to} onChange={e => set('billed_to', e.target.value)} /></L>
          <L t="Invoice date"><input type="date" className={inp} value={d.date} onChange={e => set('date', e.target.value)} /></L>
          <L t="Payment due"><input type="date" className={inp} value={d.due_date} onChange={e => set('due_date', e.target.value)} /></L>
          <L t="Status"><select className={inp} value={d.status} onChange={e => set('status', e.target.value)}><option value="received">Received (in stock)</option><option value="in_transit">On its way</option><option value="preorder">Pre-ordered</option></select></L>
          <L t="Short description" className="sm:col-span-2"><input className={inp} value={d.description} onChange={e => set('description', e.target.value)} /></L>
          <L t="Paid so far £"><input className={inp} inputMode="decimal" value={d.paid} placeholder="0.00" onChange={e => set('paid', e.target.value)} /></L>
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="t min-w-[760px]">
            <thead><tr><th>Code</th><th>Description</th><th className="r">Qty</th><th className="r">Unit £</th><th className="r">Net £</th><th className="r">VAT £</th><th>Not stock</th><th></th></tr></thead>
            <tbody>{lines.map((l, i) => (
              <tr key={i} className={l.is_charge ? 'bg-paper' : ''}>
                <td className="w-24"><input className={inp} value={l.sku} onChange={e => setLine(i, 'sku', e.target.value)} /></td>
                <td><input className={inp} value={l.description} onChange={e => setLine(i, 'description', e.target.value)} /></td>
                <td className="w-20"><input className={inp + ' text-right'} inputMode="decimal" value={l.qty} onChange={e => setLine(i, 'qty', Number(e.target.value) || 0)} /></td>
                <td className="w-24"><input className={inp + ' text-right'} inputMode="decimal" defaultValue={(l.unit_pence / 100).toFixed(2)} onBlur={e => setLine(i, 'unit_pence', toP(e.target.value))} /></td>
                <td className="r w-24 font-bold">{(l.net_pence / 100).toFixed(2)}</td>
                <td className="w-24"><input className={inp + ' text-right'} inputMode="decimal" defaultValue={(l.vat_pence / 100).toFixed(2)} onBlur={e => setLine(i, 'vat_pence', toP(e.target.value))} /></td>
                <td className="text-center"><input type="checkbox" checked={l.is_charge} onChange={e => setLine(i, 'is_charge', e.target.checked)} title="Carriage, delivery etc. Counts as cost but not as items" className="h-5 w-5" /></td>
                <td><button type="button" onClick={() => set('lines', lines.filter((_, j) => j !== i))} className="h-8 w-8 rounded-lg border-2 border-red font-bold text-red">×</button></td>
              </tr>))}</tbody>
          </table>
        </div>
        <button type="button" onClick={() => set('lines', [...lines, { sku: '', description: '', qty: 1, unit_pence: 0, net_pence: 0, vat_pence: 0, is_charge: false }])} className="min-h-10 rounded-xl border-2 border-ink px-4 text-sm font-bold">+ Add a line</button>
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-ink p-5 text-white">
          <div className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-4">
            <div><div className="text-[12px] text-taupe-l">Items</div><div className="text-2xl font-extrabold">{units.toLocaleString('en-GB')}</div></div>
            <div><div className="text-[12px] text-taupe-l">Net</div><div className="text-2xl font-extrabold">{money(net)}</div></div>
            <div><div className="text-[12px] text-taupe-l">VAT</div><div className="text-2xl font-extrabold">{money(vat)}</div></div>
            <div><div className="text-[12px] text-taupe-l">Total</div><div className="text-2xl font-extrabold">{money(total)}</div></div>
            <div className="col-span-2 text-[13px] sm:col-span-4">{matches === true ? <span className="text-[#7fd49b]">✓ Matches the invoice total ({money(d.doc_total!)})</span> : matches === false ? <span className="text-[#ffb4a8]">Invoice total says {money(d.doc_total!)}. Check the lines.</span> : 'No total found on the invoice to check against.'}
              {units > 0 && <> · cost per item incl. VAT &amp; carriage: <b>{money(Math.round(total / units))}</b></>}</div>
          </div>
          <button type="button" disabled={pending || !lines.length} onClick={submit} className="min-h-12 rounded-xl bg-white px-6 text-lg font-extrabold text-ink disabled:opacity-50">{pending ? 'Saving…' : 'Save stock invoice'}</button>
        </div>
      </>}
    </div>
  );
}
function L({ t, children, className = '' }: { t: string; children: React.ReactNode; className?: string }) {
  return <div className={className}><label className="f">{t}</label>{children}</div>;
}
