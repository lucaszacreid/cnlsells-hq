'use client';
import { useEffect, useRef, useState } from 'react';
import { GarmentIcon, garmentOf } from './GarmentIcon';

type Ev = { id: string; buyer: string; kind: 'win' | 'buy'; lot: number | null; item: string | null; total: number };
type Toast = { key: string; kind: 'win' | 'buy' | 'mode' | 'giveaway'; title: string; sub?: string; ms: number };
const DEMO: Ev[] = [
  { id: 'd1', buyer: 'jess_finds', kind: 'win', lot: 214, item: null, total: 1 }, { id: 'd2', buyer: 'mikeyb_', kind: 'buy', lot: null, item: 'Tommy polo', total: 2 },
  { id: 'd3', buyer: 'cozy.closet', kind: 'win', lot: 215, item: null, total: 4 }, { id: 'd4', buyer: 'danny.k', kind: 'win', lot: 216, item: null, total: 1 }];

const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function StreamBanner({ token, brand, look, demo }: { token: string; brand: string; look: 'screen' | 'overlay'; demo: boolean }) {
  const [st, setSt] = useState<any>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const queue = useRef<Toast[]>([]), since = useRef<string | null>(null), seen = useRef(new Set<string>());
  const lastMode = useRef<string | null>(null), shownGiveaway = useRef<string | null>(null);

  const push = (t: Toast, urgent = false) => {
    if (urgent) { queue.current.unshift(t); setToast(cur => (cur && cur.kind !== 'mode' && cur.kind !== 'giveaway' ? null : cur)); }
    else if (queue.current.length < 8) queue.current.push(t);
  };
  const fromEvents = (evs: Ev[], popupsOn: boolean) => {
    if (!popupsOn) return;
    const fresh = evs.filter(e => !seen.current.has(e.id)); fresh.forEach(e => seen.current.add(e.id));
    const wins = fresh.filter(e => e.kind === 'win'), buys = fresh.filter(e => e.kind === 'buy');
    for (const w of wins.slice(-3)) push({ key: w.id, kind: 'win', title: `@${w.buyer} won Lot ${w.lot}!`, sub: w.total >= 3 ? `${w.total} items tonight. Legend.` : 'Congratulations 🎉', ms: 4500 });
    if (wins.length > 3) push({ key: 'wins' + Date.now(), kind: 'buy', title: `Winners: ${wins.slice(0, -3).map(w => '@' + w.buyer).slice(0, 3).join(', ')}`, sub: 'Thank you all!', ms: 4000 });
    if (buys.length > 2) push({ key: 'buys' + Date.now(), kind: 'buy', title: `Thanks ${buys.slice(0, 3).map(b => '@' + b.buyer).join(', ')}${buys.length > 3 ? ` +${buys.length - 3}` : ''}!`, ms: 4000 });
    else for (const b of buys) push({ key: b.id, kind: 'buy', title: `Thanks @${b.buyer}!`, sub: b.total >= 3 ? `${b.total} items tonight. Legend.` : b.item ? `Enjoy your ${b.item.toLowerCase()} 🛍️` : '🛍️', ms: 3500 });
  };

  useEffect(() => {
    let stop = false, demoI = 0;
    const tick = async () => {
      if (demo) {
        const base = { brand: { id: 0, name: 'Tommy Hilfiger', logo: null }, itemLabel: 'Polo shirts', sizeRun: demoI % 4 >= 2 ? ['S', 'M', 'L'] : ['S', 'M', 'L', 'XL', 'XXL'], sizes: '', mode: demoI % 6 >= 3 ? 'sudden' : 'regular', modeChangedAt: new Date(Math.floor(demoI / 3) * 1000).toISOString(),
          countdownUntil: new Date(Date.now() + (420 - (demoI * 3) % 420) * 1000).toISOString(), countdownLabel: 'Next giveaway', tipsOn: true, popupsOn: true,
          tips: { custom: 'New here? Tap Custom Bid and set the most you’d pay. It bids for you, one step at a time, so you never miss out.', sudden: 'SUDDEN DEATH: no extra time. Whoever is highest when the timer hits 0 wins. Set your Custom Bid now!', regular: 'Bids in the last seconds add time, so there’s always a chance to come back in.' } };
        setSt(base); fromEvents([{ ...DEMO[demoI % 4], id: 'demo' + demoI }], true); demoI++; return;
      }
      try {
        const r = await fetch(`/api/overlay/${token}?t=${Date.now()}${since.current ? `&since=${encodeURIComponent(since.current)}` : ''}`, { cache: 'no-store' });
        if (!r.ok) return; const j = await r.json(); if (stop) return;
        if (!since.current) since.current = new Date(Date.parse(j.now) - 20e3).toISOString(); // server clock, not the Mac's
        setSt(j.state); fromEvents(j.events, j.state.popupsOn); if (j.events.length) since.current = j.events[j.events.length - 1].at;
      } catch {}
    };
    tick(); const t = setInterval(tick, demo ? 6000 : 3000); const c = setInterval(() => setNow(Date.now()), 500);
    return () => { stop = true; clearInterval(t); clearInterval(c); };
  }, [token, demo]);

  // mode switch: announce it once
  useEffect(() => {
    if (!st) return;
    if (lastMode.current && lastMode.current !== st.mode) push({ key: 'mode' + st.modeChangedAt, kind: 'mode', title: st.mode === 'sudden' ? '⚡ SUDDEN DEATH' : 'Back to regular auctions', sub: (st.mode === 'sudden' ? st.tips.sudden : st.tips.regular).replace(/^\s*sudden death\s*[:\-–]\s*/i, ''), ms: 8000 }, true);
    lastMode.current = st.mode;
    const end = st.countdownUntil ? new Date(st.countdownUntil).getTime() : 0;
    if (end && end <= Date.now() && Date.now() - end < 60e3 && shownGiveaway.current !== st.countdownUntil) { shownGiveaway.current = st.countdownUntil; push({ key: 'gw' + end, kind: 'giveaway', title: '🎁 Giveaway time!', sub: 'Stay in the stream to be in with a chance', ms: 9000 }, true); }
  }, [st, now]);

  // one toast at a time
  useEffect(() => {
    if (toast || !queue.current.length) return;
    setToast(queue.current.shift()!);
  }, [toast, now]);
  useEffect(() => { // hide each toast after its time (own effect so the ticking clock can't cancel it)
    if (!toast) return;
    const h = setTimeout(() => setToast(null), toast.ms); return () => clearTimeout(h);
  }, [toast]);

  // rotating tips: every 75s show one for 14s, alternating custom bid and the current mode
  useEffect(() => {
    if (!st?.tipsOn) { setTip(null); return; }
    const cycle = Math.floor(now / 75000), inShow = now % 75000 < 14000;
    setTip(inShow ? (cycle % 2 === 0 ? st.tips.custom : st.mode === 'sudden' ? st.tips.sudden : st.tips.regular) : null);
  }, [now, st]);

  if (!st) return null;
  const cd = st.countdownUntil ? new Date(st.countdownUntil).getTime() - now : null;
  const big = look === 'screen';
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return (
    <div className={`relative h-screen w-screen overflow-hidden ${big ? 'bg-[#17130a] text-white' : 'text-white'}`} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style>{`html,body{background:${big ? '#17130a' : 'transparent'} !important}
        @keyframes pop{from{transform:translateY(20px) scale(.96);opacity:0}to{transform:none;opacity:1}}
        @keyframes fall{from{transform:translateY(-10vh) rotate(0)}to{transform:translateY(110vh) rotate(540deg)}}
        @keyframes pulse2{50%{transform:scale(1.06)}}
        @media (prefers-reduced-motion: reduce){*{animation:none !important}}`}</style>

      {/* top bar */}
      <div className={`absolute left-0 right-0 flex items-center justify-between ${big ? 'top-0 px-[4vw] py-[3vh]' : 'top-[17vh] px-[4vw]'}`}>
        <div className={`min-w-0 truncate pr-3 font-extrabold tracking-wide ${big ? 'text-[4vmin]' : 'text-[2.4vmin] drop-shadow'}`}>{brand} <span className="text-[#c9a227]">LIVE</span></div>
        <div className={`shrink-0 rounded-full font-extrabold ${st.mode === 'sudden' ? 'bg-[#e0352b]' : 'bg-white/15'} ${big ? 'px-[2vw] py-[1vh] text-[3vmin]' : 'px-3 py-1 text-[1.8vmin]'}`} style={st.mode === 'sudden' ? { animation: 'pulse2 1.6s infinite' } : undefined}>{st.mode === 'sudden' ? '⚡ SUDDEN DEATH' : 'AUCTIONS'}</div>
      </div>

      {/* countdown */}
      {cd != null && cd > -60e3 && <div className={`absolute right-[4vw] rounded-2xl bg-black/55 text-center ${big ? 'top-[14vh] px-[2.5vw] py-[2vh]' : 'top-[22vh] px-3 py-2'}`}>
        <div className={`font-semibold text-white/75 ${big ? 'text-[2.4vmin]' : 'text-[1.5vmin]'}`}>{cd > 0 ? st.countdownLabel : 'Giveaway'}</div>
        <div className={`font-extrabold tabular-nums ${big ? 'text-[7vmin]' : 'text-[3.6vmin]'} ${cd > 0 && cd < 60e3 ? 'text-[#c9a227]' : ''}`} style={cd > 0 && cd < 60e3 ? { animation: 'pulse2 1s infinite' } : undefined}>{cd > 0 ? fmt(cd) : 'NOW 🎁'}</div>
      </div>}

      {/* rotating tip */}
      {tip && !toast && <div className={`absolute left-[4vw] right-[4vw] rounded-2xl ${st.mode === 'sudden' && tip === st.tips.sudden ? 'bg-[#e0352b]/90' : 'bg-black/60'} ${big ? 'top-[38vh] p-[3vh] text-[4.2vmin]' : 'top-[52vh] p-3 text-[2vmin]'} font-bold leading-snug`} style={{ animation: 'pop .4s ease-out' }}>{tip}</div>}

      {/* toast */}
      {toast && <div className={`absolute left-[4vw] right-[4vw] rounded-3xl text-center shadow-2xl ${toast.kind === 'win' ? 'bg-[#c9a227] text-[#17130a]' : toast.kind === 'mode' ? 'bg-[#e0352b]' : toast.kind === 'giveaway' ? 'bg-[#1f6b3a]' : 'bg-white text-[#17130a]'} ${big ? 'top-[34vh] p-[4vh]' : 'top-[48vh] p-4'}`} style={{ animation: 'pop .35s ease-out' }}>
        <div className={`font-extrabold ${big ? 'text-[6vmin]' : 'text-[3vmin]'}`}>{toast.title}</div>
        {toast.sub && <div className={`mt-1 font-semibold ${big ? 'text-[3.4vmin]' : 'text-[1.8vmin]'} opacity-90`}>{toast.sub}</div>}
      </div>}
      {toast && (toast.kind === 'win' || toast.kind === 'giveaway') && !reduce && <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {Array.from({ length: 28 }).map((_, i) => <span key={toast.key + i} className="absolute top-0 block h-[1.4vmin] w-[0.7vh] rounded-sm" style={{ left: `${(i * 37) % 100}%`, background: ['#c9a227', '#e0352b', '#ffffff', '#7ee0a1'][i % 4], animation: `fall ${2.2 + (i % 5) * 0.35}s ${(i % 7) * 0.12}s ease-in forwards` }} />)}
      </div>}

      {/* lineup: brand logo + size run (no quantities) */}
      {(st.brand || st.sizeRun?.length || st.rrp) ? <div className={`absolute left-0 right-0 flex items-center justify-center bg-black/70 portrait:flex-col portrait:text-center ${big ? 'bottom-0 gap-[2.2vw] px-[3vw] py-[2.2vh]' : 'top-[68vh] gap-3 px-3 py-2'}`} style={{ animation: 'pop .4s ease-out' }} key={(st.brand?.id ?? 'x') + (st.sizeRun || []).join()}>
        {st.brand && (st.brand.logo
          ? <div className={`flex shrink-0 items-center justify-center rounded-xl bg-white ${big ? 'h-[11vmin] px-[1.4vw]' : 'h-[6vmin] px-2'}`}><img src={st.brand.logo} alt={st.brand.name} className="max-h-[80%] max-w-[40vmin] object-contain" /></div>
          : <div className={`shrink-0 font-extrabold uppercase tracking-wide ${big ? 'text-[4.6vmin]' : 'text-[2.4vmin]'}`}>{st.brand.name}</div>)}
        {garmentOf(st.itemLabel) && <GarmentIcon kind={garmentOf(st.itemLabel)!} className={`shrink-0 text-[#f4d774] ${big ? 'h-[12vmin] w-[12vmin]' : 'h-[6vmin] w-[6vmin]'}`} />}
        <div className="min-w-0">
          {(st.itemLabel || st.rrp) && <div className={`font-bold text-white/80 ${big ? 'mb-[0.8vh] text-[2.8vmin]' : 'mb-1 text-[1.5vmin]'}`}>{st.itemLabel}{st.itemLabel && st.rrp ? ' · ' : ''}{st.rrp ? <b className="text-white">RRP £{st.rrp}</b> : null}</div>}
          {st.sizeRun?.length > 0 && <div className={`flex flex-wrap justify-center ${big ? 'gap-[0.8vw]' : 'gap-1.5'}`}>
            {st.sizeRun.map((z: string) => <span key={z} className={`rounded-lg border-2 border-[#c9a227] font-extrabold ${big ? 'min-w-[5.5vmin] px-[1vw] py-[0.6vh] text-center text-[4vmin]' : 'min-w-[3vmin] px-1.5 text-center text-[2vmin]'}`}>{z}</span>)}
          </div>}
        </div>
      </div>
      : st.sizes ? <div className={`absolute left-0 right-0 bg-black/65 text-center font-extrabold ${big ? 'bottom-0 py-[2.5vh] text-[4.4vmin]' : 'top-[70vh] py-2 text-[2.2vmin]'}`}>{st.sizes}</div> : null}
    </div>
  );
}
