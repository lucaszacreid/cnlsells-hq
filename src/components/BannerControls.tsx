'use client';
import { useEffect, useState } from 'react';
import { setSizes, setMode, startCountdown, toggleBanner } from '@/lib/overlayActions';

/** Stream banner controls, shown on the mini screen and the live screen. */
export function BannerControls({ o, dark = false }: { o: any; dark?: boolean }) {
  const [sizes, setS] = useState(o?.sizes || '');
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
          <a href={`/overlay/${o.token}?demo=1`} target="_blank" rel="noopener" className={`flex min-h-[40px] items-center justify-center rounded-lg text-center font-bold ${btn}`}>Preview with fake sales</a>
        </div>
        <p className="text-[12px] opacity-70">Open the banner on the TV / iPad in shot (full screen). It updates by itself as you use these buttons and as sales come in.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setMode('regular')} className={`min-h-[40px] rounded-lg font-bold ${o.mode !== 'sudden' ? on : btn}`}>Regular</button>
          <button type="button" onClick={() => setMode('sudden')} className={`min-h-[40px] rounded-lg font-bold ${o.mode === 'sudden' ? 'bg-[#e0352b] text-white' : btn}`}>⚡ Sudden death</button>
        </div>
        <form onSubmit={e => { e.preventDefault(); setSizes(sizes); }} className="flex gap-2">
          <input value={sizes} onChange={e => setS(e.target.value)} placeholder="Now: Tommy polos · S 4 · M 10 · L 6" className={`min-w-0 flex-1 text-[13px] ${dark ? 'border-white/20 bg-white/10 text-white placeholder:text-white/40' : ''}`} />
          <button className={`rounded-lg px-3 font-bold ${on}`}>Show</button>
        </form>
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
