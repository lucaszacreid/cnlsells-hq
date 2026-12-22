'use client';
import { useEffect, useState } from 'react';
import { setMode, startCountdown, toggleBanner, setLineup, setNextUp, setGoal, startFlash } from '@/lib/overlayActions';

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'One size'];
export const TOPS = ['T-shirts', 'Polo shirts', 'Hoodies', 'Sweatshirts', 'Quarter zips', 'Shirts', 'Rugby tops', 'Jackets', 'Fleeces', 'Knitwear'];

/** Stream banner controls, shown on the mini screen and the live screen. */
export function BannerControls({ o, dark = false }: { o: any; dark?: boolean }) {
  const [brand, setBrand] = useState<number | null>(o?.brandId ?? null);
  const [run, setRun] = useState<string[]>(String(o?.sizeRun || '').split(',').filter(Boolean));
  const [label, setLabel] = useState(o?.itemLabel || '');
  const [extra, setExtra] = useState('');
  const [next, setNext] = useState(o?.nextUp || '');
  const [goalN, setGoalN] = useState(o?.goalTarget ? String(o.goalTarget) : '20');
  const [goalL, setGoalL] = useState(o?.goalLabel || 'Giveaway unlocks');
  const [flashL, setFlashL] = useState(o?.flashLabel || '2 for £25');
  const [sent, setSent] = useState(false);
  const toggle = (z: string) => { setSent(false); setRun(r => r.includes(z) ? r.filter(x => x !== z) : [...r, z].sort((a, b) => order(a) - order(b))); };
  const order = (z: string) => { const i = SIZES.indexOf(z); return i < 0 ? 100 + (parseFloat(z.replace(/\D+/g, '')) || 0) : i; };
  const [open, setOpen] = useState(true);
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, [o?.countdownUntil]);
  if (!o) return null;
  const btn = dark ? 'bg-white/10 text-white' : 'border border-line bg-white';
  const on = dark ? 'bg-white text-ink' : 'bg-ink text-white';
  const cd = o.countdownUntil && now ? Math.max(0, Math.ceil((new Date(o.countdownUntil).getTime() - now) / 60e3)) : 0;
  return (
    <div className={`rounded-xl ${dark ? 'bg-white/5' : 'border border-line bg-white'} p-3`}>
      <button type="button" onClick={() => setOpen(x => !x)} className="flex w-full items-center justify-between text-left text-sm font-extrabold">
        <span>Stream banner {o.mode === 'sudden' && <span className="ml-1 whitespace-nowrap rounded bg-[#e0352b] px-1.5 text-[11px] text-white">SUDDEN DEATH</span>}{cd > 0 && <span className="ml-1 whitespace-nowrap text-[12px] font-semibold opacity-70">giveaway in {cd}m</span>}</span><span>{open ? '–' : '+'}</span>
      </button>
      {open && <div className="mt-3 space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <a href={`/overlay/${o.token}`} target="_blank" rel="noopener" className={`flex min-h-[40px] items-center justify-center rounded-lg text-center font-bold ${dark ? 'bg-[#c9a227] text-[#17130a]' : 'bg-[#c9a227] text-[#17130a]'}`}>Open viewer banner ↗</a>
          <a href={`/overlay/${o.token}?look=banner&demo=1`} target="_blank" rel="noopener" className={`flex min-h-[40px] items-center justify-center rounded-lg text-center font-bold ${btn}`}>Preview video banner</a>
        </div>
        <p className="text-[12px] opacity-70">Open the banner on the TV / iPad in shot (full screen). It updates by itself as you use these buttons and as sales come in.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setMode('regular')} className={`min-h-[40px] rounded-lg font-bold ${o.mode !== 'sudden' ? on : btn}`}>Regular</button>
          <button type="button" onClick={() => setMode('sudden')} className={`min-h-[40px] rounded-lg font-bold ${o.mode === 'sudden' ? 'bg-[#e0352b] text-white' : btn}`}>⚡ Sudden death</button>
        </div>
        <div className="space-y-2">
          <div className="text-[12px] font-bold uppercase tracking-wide opacity-70">On the banner now</div>
          <div className="flex flex-wrap gap-1.5">
            {(o.brands || []).map((b: any) => <button key={b.id} type="button" onClick={() => { setSent(false); setBrand(brand === b.id ? null : b.id); }} className={`flex h-9 items-center gap-1.5 rounded-lg px-2 text-[12px] font-bold ${brand === b.id ? 'ring-2 ring-[#c9a227] ' + on : btn}`}>
              {b.logo ? <img src={b.logo} alt="" className="h-6 max-w-[56px] rounded bg-white object-contain p-0.5" /> : null}{b.name}</button>)}
            {!(o.brands || []).length && <span className="text-[12px] opacity-70">Add brand logos on the Live profit page (before you go live).</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TOPS.map(t => <button key={t} type="button" onClick={() => { setSent(false); setLabel(label === t ? '' : t); }} className={`min-h-[34px] rounded-lg px-2.5 text-[12px] font-bold ${label === t ? 'bg-[#c9a227] text-[#17130a]' : btn}`}>{t}</button>)}
          </div>
          <input value={label} onChange={e => { setSent(false); setLabel(e.target.value); }} placeholder="Type of top, or anything: Vintage tees" className={`w-full text-[13px] ${dark ? 'border-white/20 bg-white/10 text-white placeholder:text-white/40' : ''}`} />
          <div className="flex flex-wrap gap-1.5">
            {[...SIZES, ...run.filter(z => !SIZES.includes(z))].map(z => <button key={z} type="button" onClick={() => toggle(z)} className={`min-h-[36px] min-w-[40px] rounded-lg px-2 text-[13px] font-bold ${run.includes(z) ? 'bg-[#c9a227] text-[#17130a]' : btn}`}>{z}</button>)}
            <form onSubmit={e => { e.preventDefault(); const v = extra.trim().toUpperCase(); if (v && !run.includes(v)) toggle(v); setExtra(''); }} className="flex"><input value={extra} onChange={e => setExtra(e.target.value)} placeholder="W32, UK9…" className={`w-24 text-[12px] ${dark ? 'border-white/20 bg-white/10 text-white placeholder:text-white/40' : ''}`} /></form>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={async () => { await setLineup(brand, run, label); setSent(true); }} className={`min-h-[40px] flex-1 rounded-lg font-bold ${on}`}>{sent ? 'On the banner ✓' : 'Show on banner'}</button>
            <button type="button" onClick={async () => { setBrand(null); setRun([]); setLabel(''); await setLineup(null, [], ''); setSent(false); }} className={`rounded-lg px-3 text-[13px] font-bold ${btn}`}>Clear</button>
          </div>
        </div>
        <div className="space-y-2 border-t border-white/10 pt-3">
          <div className="text-[12px] font-bold uppercase tracking-wide opacity-70">Engagement</div>
          <form onSubmit={e => { e.preventDefault(); setNextUp(next); }} className="flex gap-2">
            <input value={next} onChange={e => setNext(e.target.value)} placeholder="Next up: Ralph Lauren hoodies" className={`min-w-0 flex-1 text-[13px] ${dark ? 'border-white/20 bg-white/10 text-white placeholder:text-white/40' : ''}`} />
            <button className={`rounded-lg px-3 text-[13px] font-bold ${on}`}>Show</button>
            {o.nextUp && <button type="button" onClick={() => { setNext(''); setNextUp(''); }} className="text-[12px] underline opacity-70">clear</button>}
          </form>
          <form onSubmit={e => { e.preventDefault(); setGoal(+goalN, goalL); }} className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] opacity-70">Goal bar</span>
            <input value={goalN} onChange={e => setGoalN(e.target.value)} inputMode="numeric" className={`w-14 text-[13px] ${dark ? 'border-white/20 bg-white/10 text-white' : ''}`} aria-label="Sales to reach" />
            <span className="text-[13px] opacity-70">sales →</span>
            <input value={goalL} onChange={e => setGoalL(e.target.value)} className={`min-w-0 flex-1 text-[13px] ${dark ? 'border-white/20 bg-white/10 text-white' : ''}`} aria-label="What it unlocks" />
            <button className={`rounded-lg px-3 py-1.5 text-[13px] font-bold ${on}`}>{o.goalTarget ? 'Restart' : 'Start'}</button>
            {o.goalTarget > 0 && <button type="button" onClick={() => setGoal(0, '')} className="text-[12px] underline opacity-70">stop</button>}
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <input value={flashL} onChange={e => setFlashL(e.target.value)} className={`w-32 text-[13px] ${dark ? 'border-white/20 bg-white/10 text-white' : ''}`} aria-label="Flash deal wording" />
            {[2, 5, 10].map(m => <button key={m} type="button" onClick={() => startFlash(m, flashL)} className={`rounded-lg px-2.5 py-1.5 font-bold ${btn}`}>⚡ {m}m</button>)}
            {o.flashUntil && new Date(o.flashUntil).getTime() > now && <button type="button" onClick={() => startFlash(0, '')} className="text-[12px] underline opacity-70">stop</button>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2"><span className="opacity-70">Giveaway countdown</span>
          {[5, 10, 15, 20].map(m => <button key={m} type="button" onClick={() => startCountdown(m)} className={`rounded-lg px-2.5 py-1.5 font-bold ${btn}`}>{m}m</button>)}
          {o.countdownUntil && <button type="button" onClick={() => startCountdown(0)} className="text-[12px] underline opacity-70">stop</button>}
        </div>
        <div className="flex flex-wrap gap-3 text-[13px]">
          <label className="flex items-center gap-1.5"><input type="checkbox" defaultChecked={o.popupsOn} onChange={e => toggleBanner('popups', e.target.checked)} /> Thank-yous &amp; winners</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" defaultChecked={o.tipsOn} onChange={e => toggleBanner('tips', e.target.checked)} /> Bidding tips</label>
        </div>
      </div>}
    </div>
  );
}
