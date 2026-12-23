'use client';
import { useEffect, useRef, useState } from 'react';
import { saveSheet, loadSheet } from '@/lib/overlayActions';
import { TOPS } from './BannerControls';

type Item = { brandId: number | null; label: string; rrp: string; sizes: string[] };
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'One size'];
const blank = (from?: Item): Item => ({ brandId: from?.brandId ?? null, label: from?.label ?? '', rrp: from?.rrp ?? '', sizes: [] });

/** Plan a live's lineup row by row. Saves by itself. "Put on banner" loads it into the live controls. */
export function SheetEditor({ id, name: n0, items: i0, brands, loaded }: { id: number; name: string; items: Item[]; brands: { id: number; name: string; logo: string | null }[]; loaded: boolean }) {
  const [name, setName] = useState(n0);
  const [items, setItems] = useState<Item[]>(i0.length ? i0 : [blank()]);
  const [status, setStatus] = useState('Saved');
  const [onBanner, setOnBanner] = useState(loaded);
  const first = useRef(true);

  useEffect(() => { // autosave a moment after each change
    if (first.current) { first.current = false; return; }
    setStatus('Saving…');
    const t = setTimeout(async () => { await saveSheet(id, name, items.filter(it => it.brandId || it.label || it.rrp || it.sizes.length)); setStatus('Saved ✓'); }, 700);
    return () => clearTimeout(t);
  }, [name, items, id]);

  const set = (i: number, p: Partial<Item>) => setItems(l => l.map((it, j) => (j === i ? { ...it, ...p } : it)));
  const move = (i: number, d: number) => setItems(l => { const j = i + d; if (j < 0 || j >= l.length) return l; const c = [...l]; [c[i], c[j]] = [c[j], c[i]]; return c; });
  const order = (z: string) => { const k = SIZES.indexOf(z); return k < 0 ? 100 : k; };
  const toggle = (i: number, z: string) => set(i, { sizes: items[i].sizes.includes(z) ? items[i].sizes.filter(x => x !== z) : [...items[i].sizes, z].sort((a, b) => order(a) - order(b)) });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <input value={name} onChange={e => setName(e.target.value)} className="min-w-[14rem] flex-1 text-lg font-extrabold" aria-label="Sheet name" />
        <span className="text-[13px] text-ink2">{status}</span>
        <button type="button" onClick={async () => { await saveSheet(id, name, items); await loadSheet(id, true); setOnBanner(true); setStatus('On the banner ✓ (item 1 showing)'); }} className="rounded-lg bg-[#c9a227] px-4 py-2 font-extrabold text-[#17130a]">{onBanner ? 'Reload onto banner' : 'Put on banner'}</button>
      </div>
      <datalist id="tops">{TOPS.map(t => <option key={t} value={t} />)}</datalist>

      <ol className="mt-4 space-y-2">
        {items.map((it, i) => (
          <li key={i} className="rounded-xl border border-line bg-white px-3 py-2.5">
            <div className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[1.75rem_12rem_minmax(0,1fr)_7.5rem_auto]">
              <b className="text-center text-ink2">{i + 1}</b>
              <select value={it.brandId ?? ''} onChange={e => set(i, { brandId: e.target.value ? Number(e.target.value) : null })} className="text-[14px]" aria-label="Brand">
                <option value="">No brand (your logo)</option>
                {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <input list="tops" value={it.label} onChange={e => set(i, { label: e.target.value })} placeholder="Type of top" className="col-start-2 text-[14px] sm:col-start-auto" aria-label="Type of top" />
              <div className="col-start-2 flex items-center gap-1 sm:col-start-auto"><span className="text-[13px] text-ink2">£</span><input value={it.rrp} onChange={e => set(i, { rrp: e.target.value.replace(/[^0-9.]/g, '') })} inputMode="decimal" placeholder="RRP" className="text-[14px]" aria-label="Retail price" /></div>
              <span className="col-start-2 flex gap-1 sm:col-start-auto">
                <button type="button" onClick={() => move(i, -1)} className="rounded border border-line px-2 py-1 text-[13px]" aria-label="Move up">↑</button>
                <button type="button" onClick={() => move(i, 1)} className="rounded border border-line px-2 py-1 text-[13px]" aria-label="Move down">↓</button>
                <button type="button" onClick={() => setItems(l => [...l.slice(0, i + 1), { ...it }, ...l.slice(i + 1)])} className="rounded border border-line px-2 py-1 text-[13px]" title="Duplicate">⧉</button>
                <button type="button" onClick={() => setItems(l => (l.length > 1 ? l.filter((_, j) => j !== i) : [blank()]))} className="rounded border border-line px-2 py-1 text-[13px] text-red" aria-label="Remove">×</button>
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-9">
              {[...SIZES, ...it.sizes.filter(z => !SIZES.includes(z))].map(z => <button key={z} type="button" onClick={() => toggle(i, z)} className={`min-h-[32px] min-w-[38px] rounded-md px-2 text-[13px] font-bold ${it.sizes.includes(z) ? 'bg-[#c9a227] text-[#17130a]' : 'border border-line bg-white'}`}>{z}</button>)}
              <input placeholder="+ size" style={{ width: '5.5rem' }} className="py-1 text-[12px]" onKeyDown={e => { if (e.key === 'Enter') { const v = (e.target as HTMLInputElement).value.trim().toUpperCase(); if (v && !it.sizes.includes(v)) set(i, { sizes: [...it.sizes, v] }); (e.target as HTMLInputElement).value = ''; } }} aria-label="Add another size" />
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => setItems(l => [...l, blank(l[l.length - 1])])} className="mt-3 w-full rounded-xl border-2 border-dashed border-line py-3 font-bold text-ink2 hover:bg-paper">+ Add item (copies the brand and type from the last one)</button>
    </div>
  );
}
