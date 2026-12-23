'use client';
import { useEffect, useRef, useState } from 'react';
import { setMode, startCountdown, toggleBanner, setLineup, saveRunSheet, showRunItem, loadSheet } from '@/lib/overlayActions';

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'One size'];
export const TOPS = ['T-shirts', 'Polo shirts', 'Hoodies', 'Sweatshirts', 'Quarter zips', 'Shirts', 'Rugby tops', 'Jackets', 'Fleeces', 'Knitwear'];
type Item = { brandId: number | null; label: string; rrp: string; sizes: string[] };

/** Stream banner controls (live screen + mini screen). Run sheet: plan the lineup, then Next / Back during the live.
 *  Keys (when not typing): → next, ← back, S sudden death on/off. */
export function BannerControls({ o, dark = false }: { o: any; dark?: boolean }) {
  const [brand, setBrand] = useState<number | null>(o?.brandId ?? null);
  const [run, setRun] = useState<string[]>(String(o?.sizeRun || '').split(',').filter(Boolean));
  const [label, setLabel] = useState(o?.itemLabel || '');
  const [rrp, setRrp] = useState(o?.rrp || '');
  const [extra, setExtra] = useState('');
  const [list, setList] = useState<Item[]>(o?.lineup || []);
  const [idx, setIdx] = useState<number>(o?.lineupIdx ?? -1);
  const [mode, setModeLocal] = useState<string>(o?.mode || 'regular');
  const [flash, setFlash] = useState('');
  const [more, setMore] = useState(false);
  const [now, setNow] = useState(0);
  const busy = useRef(false);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, [o?.countdownUntil]);
  useEffect(() => { if (o?.mode) setModeLocal(o.mode); }, [o?.mode]);
  useEffect(() => { if (typeof o?.lineupIdx === 'number') setIdx(o.lineupIdx); }, [o?.lineupIdx]);
  const lineupKey = JSON.stringify(o?.lineup || []);
  useEffect(() => { setList(o?.lineup || []); }, [lineupKey, o?.sheetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = (z: string) => { const i = SIZES.indexOf(z); return i < 0 ? 100 + (parseFloat(z.replace(/\D+/g, '')) || 0) : i; };
  const toggle = (z: string) => setRun(r => (r.includes(z) ? r.filter(x => x !== z) : [...r, z].sort((a, b) => order(a) - order(b))));
  const note = (t: string) => { setFlash(t); setTimeout(() => setFlash(''), 1800); };
  const brandName = (id: number | null) => (o?.brands || []).find((b: any) => b.id === id)?.name || '';
  const describe = (it: Item) => [brandName(it.brandId), it.label, it.rrp ? `RRP £${it.rrp}` : '', it.sizes.join(' ')].filter(Boolean).join(' · ') || '(empty)';

  const go = async (n: number) => {
    if (!list.length || busy.current) return;
    const i = Math.max(0, Math.min(list.length - 1, n));
    busy.current = true; setIdx(i);
    const it = list[i]; setBrand(it.brandId); setLabel(it.label); setRrp(it.rrp); setRun(it.sizes);
    try { await showRunItem(i); note(`On the banner: ${describe(it)}`); } finally { busy.current = false; }
  };
  const flipMode = async () => { const m = mode === 'sudden' ? 'regular' : 'sudden'; setModeLocal(m); await setMode(m as any); note(m === 'sudden' ? '⚡ Sudden death on' : 'Back to regular'); };
  const saveList = async (l: Item[]) => { setList(l); await saveRunSheet(l); };

  // keyboard shortcuts
  const keys = useRef({ go, flipMode, idx });
  keys.current = { go, flipMode, idx };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t?.tagName) || t?.isContentEditable) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); keys.current.go(keys.current.idx + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); keys.current.go(keys.current.idx - 1); }
      else if (e.key === 's' || e.key === 'S') { e.preventDefault(); keys.current.flipMode(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);

  if (!o) return null;
  const btn = dark ? 'bg-white/10 text-white hover:bg-white/15' : 'border border-line bg-white hover:bg-paper';
  const on = dark ? 'bg-white text-ink' : 'bg-ink text-white';
  const field = dark ? 'border-white/20 bg-white/10 text-white placeholder:text-white/40' : '';
  const cd = o.countdownUntil && now ? Math.max(0, Math.ceil((new Date(o.countdownUntil).getTime() - now) / 60e3)) : 0;
  const current: Item = { brandId: o.brandId ?? null, label: o.itemLabel || '', rrp: o.rrp || '', sizes: String(o.sizeRun || '').split(',').filter(Boolean) };
  const draft: Item = { brandId: brand, label, rrp, sizes: run };

  return (
    <div className={`rounded-xl ${dark ? 'bg-white/5' : 'border border-line bg-white'} p-3 text-sm`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-extrabold">Stream banner</span>
        <span className="flex gap-1.5">
          <a href={`/overlay/${o.token}?look=banner&demo=1`} target="_blank" rel="noopener" className={`rounded-md px-2 py-1 text-[12px] font-bold ${btn}`}>Preview</a>
          <a href={`/overlay/${o.token}`} target="_blank" rel="noopener" className={`rounded-md px-2 py-1 text-[12px] font-bold ${btn}`}>TV ↗</a>
        </span>
      </div>

      {/* now showing + the three buttons you need during a live */}
      <div className={`mt-3 rounded-lg p-2.5 ${dark ? 'bg-black/30' : 'bg-paper'}`}>
        <div className="text-[11px] font-bold uppercase tracking-wide opacity-60">On the banner{list.length > 0 && idx >= 0 ? ` · ${idx + 1} of ${list.length}` : ''}</div>
        <div className="mt-0.5 truncate font-bold">{describe(current)}</div>
        <div className="mt-2 grid grid-cols-[1fr_1.4fr_1.2fr] gap-2">
          <button type="button" onClick={() => go(idx - 1)} disabled={!list.length || idx <= 0} className={`min-h-[44px] rounded-lg font-bold disabled:opacity-30 ${btn}`}>◀ Back</button>
          <button type="button" onClick={() => go(idx + 1)} disabled={!list.length || idx >= list.length - 1} className="min-h-[44px] rounded-lg bg-[#c9a227] font-extrabold text-[#17130a] disabled:opacity-30">Next ▶</button>
          <button type="button" onClick={flipMode} className={`min-h-[44px] rounded-lg font-bold ${mode === 'sudden' ? 'bg-[#e0352b] text-white' : btn}`}>⚡ {mode === 'sudden' ? 'Sudden ON' : 'Sudden'}</button>
        </div>
        <div className="mt-1.5 text-[11px] opacity-60">{flash || 'Keys: → next · ← back · S sudden death'}</div>
      </div>

      {/* run sheet */}
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-bold uppercase tracking-wide opacity-60">Run sheet</span>
          <span className="flex items-center gap-2">
            {(o.sheets || []).length > 0 && <select value={o.sheetId ?? ''} onChange={async e => { if (e.target.value) { await loadSheet(Number(e.target.value), true); note('Sheet loaded, item 1 on the banner'); } }} className={`max-w-[150px] py-1 text-[12px] ${field}`} aria-label="Load a saved sheet">
              <option value="">Load a sheet…</option>{(o.sheets || []).map((x: any) => <option key={x.id} value={x.id}>{x.name} ({x.n})</option>)}</select>}
            <a href={o.sheetId ? `/live?tab=sheets&sheet=${o.sheetId}` : '/live?tab=sheets'} className="text-[11px] underline opacity-60">edit</a>
          </span></div>
        {list.length ? <ol className="mt-1 max-h-[210px] space-y-1 overflow-y-auto">
          {list.map((it, i) => <li key={i} className={`flex items-center gap-1 rounded-md ${i === idx ? 'ring-2 ring-[#c9a227]' : ''} ${dark ? 'bg-white/5' : 'bg-paper'}`}>
            <button type="button" onClick={() => go(i)} className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-[13px]"><b className="mr-1.5 opacity-60">{i + 1}</b>{describe(it)}</button>
            <button type="button" onClick={() => { if (i > 0) { const l = [...list]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; saveList(l); } }} className="px-1 text-[12px] opacity-50" aria-label="Move up">↑</button>
            <button type="button" onClick={() => saveList(list.filter((_, j) => j !== i))} className="px-1.5 text-[14px] opacity-50" aria-label="Remove">×</button>
          </li>)}
        </ol> : <p className="mt-1 text-[12px] opacity-60">Plan your lineup before the live: pick an item below and press “+ Add to run sheet”. Then just press Next during the live.</p>}
      </div>

      {/* item builder */}
      <div className={`mt-3 space-y-2 border-t pt-3 ${dark ? 'border-white/10' : 'border-line'}`}>
        <div className="flex flex-wrap gap-1.5">
          {(o.brands || []).map((b: any) => <button key={b.id} type="button" onClick={() => setBrand(brand === b.id ? null : b.id)} className={`flex h-9 items-center gap-1.5 rounded-lg px-2 text-[12px] font-bold ${brand === b.id ? 'ring-2 ring-[#c9a227] ' + on : btn}`}>
            {b.logo ? <img src={b.logo} alt="" className="h-6 max-w-[56px] rounded bg-white object-contain p-0.5" /> : null}{b.name}</button>)}
          {!(o.brands || []).length && <span className="text-[12px] opacity-70">Add brands and logos on the Live profit page first.</span>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TOPS.map(t => <button key={t} type="button" onClick={() => setLabel(label === t ? '' : t)} className={`min-h-[32px] rounded-lg px-2.5 text-[12px] font-bold ${label === t ? 'bg-[#c9a227] text-[#17130a]' : btn}`}>{t}</button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Or type it: Vintage tees" className={`min-w-[9rem] flex-1 text-[13px] ${field}`} />
          <label className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[13px] ${dark ? 'bg-white/10' : 'border border-line'}`}><span className="opacity-70">RRP £</span><input value={rrp} onChange={e => setRrp(e.target.value)} inputMode="decimal" placeholder="65" className="w-14 border-0 bg-transparent p-1 text-[13px] text-inherit" aria-label="Retail price" /></label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[...SIZES, ...run.filter(z => !SIZES.includes(z))].map(z => <button key={z} type="button" onClick={() => toggle(z)} className={`min-h-[34px] min-w-[40px] rounded-lg px-2 text-[13px] font-bold ${run.includes(z) ? 'bg-[#c9a227] text-[#17130a]' : btn}`}>{z}</button>)}
          <form onSubmit={e => { e.preventDefault(); const v = extra.trim().toUpperCase(); if (v && !run.includes(v)) toggle(v); setExtra(''); }}><input value={extra} onChange={e => setExtra(e.target.value)} placeholder="W32, UK9…" className={`w-24 text-[12px] ${field}`} /></form>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={async () => { await setLineup(brand, run, label, rrp); note('On the banner now ✓'); }} className={`min-h-[40px] rounded-lg font-bold ${on}`}>Show now</button>
          <button type="button" onClick={async () => { await saveList([...list, draft]); note(`Added as #${list.length + 1}`); setBrand(null); setLabel(''); setRrp(''); setRun([]); }} className={`min-h-[40px] rounded-lg font-bold ${btn}`}>+ Add to run sheet</button>
        </div>
      </div>

      <button type="button" onClick={() => setMore(m => !m)} className="mt-3 text-[12px] font-bold underline opacity-70">{more ? 'Less' : 'More: giveaway countdown, pop-ups, tips'}{cd > 0 ? ` · giveaway in ${cd}m` : ''}</button>
      {more && <div className="mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-2"><span className="opacity-70">Giveaway countdown</span>
          {[5, 10, 15, 20].map(m => <button key={m} type="button" onClick={() => startCountdown(m)} className={`rounded-lg px-2.5 py-1.5 font-bold ${btn}`}>{m}m</button>)}
          {o.countdownUntil && <button type="button" onClick={() => startCountdown(0)} className="text-[12px] underline opacity-70">stop</button>}
        </div>
        <div className="flex flex-wrap gap-3 text-[13px]">
          <label className="flex items-center gap-1.5"><input type="checkbox" defaultChecked={o.popupsOn} onChange={e => toggleBanner('popups', e.target.checked)} /> Winner pop-ups</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" defaultChecked={o.tipsOn} onChange={e => toggleBanner('tips', e.target.checked)} /> Custom bid reminders</label>
          <button type="button" onClick={async () => { await setLineup(null, [], '', ''); setBrand(null); setRun([]); setLabel(''); setRrp(''); note('Banner cleared'); }} className="text-[12px] underline opacity-70">clear banner</button>
        </div>
      </div>}
    </div>
  );
}
