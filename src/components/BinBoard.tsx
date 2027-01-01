'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { setBinPacked, setOrderLot } from '@/lib/binActions';

type Item = { orderId: string; at: string; lot: number | null; label: string; qty: number; status: string };
type Bin = { no: number; buyer: string; packed: boolean; items: Item[]; unpaid: number; cancelled: number };
type Latest = Item & { bin: number | null; buyer: string; nth: number };
type Data = { day: string; bins: Bin[]; latest: Latest[]; orders: number; now: string };

const cancelled = (s: string) => /cancel/i.test(s || '');
const unpaid = (s: string) => /unpaid/i.test(s || '');
const lotText = (it: { lot: number | null; label: string }) => (it.lot != null ? `#${it.lot}` : it.label ? it.label.slice(0, 28) : 'Lot ?');
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

function beep() {
  try {
    const A = new (window.AudioContext || (window as any).webkitAudioContext)();
    [880, 1320].forEach((f, i) => { const o = A.createOscillator(), g = A.createGain(); o.frequency.value = f; o.connect(g); g.connect(A.destination);
      const t = A.currentTime + i * 0.13; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); o.start(t); o.stop(t + 0.13); });
  } catch {}
}

export function BinBoard({ initial }: { initial: Data }) {
  const [d, setD] = useState<Data>(initial);
  const [mode, setMode] = useState<'live' | 'pack'>('live');
  const [sound, setSound] = useState(true);
  const [voice, setVoice] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [hidePacked, setHidePacked] = useState(false);
  const [flash, setFlash] = useState(0);
  const last = useRef(initial.latest[0]?.orderId || ''), root = useRef<HTMLDivElement>(null);
  const prefs = useRef({ sound, voice }); prefs.current = { sound, voice };

  const load = async () => {
    try {
      const r = await fetch(`/api/live/bins?day=${d.day}&t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) return;
      const j: Data = await r.json(); setD(j);
      const top = j.latest[0];
      if (top && top.orderId !== last.current) {
        last.current = top.orderId; setFlash(f => f + 1);
        if (prefs.current.sound) beep();
        if (prefs.current.voice && top.bin && 'speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(`${top.lot != null ? 'Lot ' + top.lot + ', ' : ''}bin ${top.bin}`));
      }
    } catch {}
  };
  useEffect(() => { const h = setInterval(load, 2000); return () => clearInterval(h); }, [d.day]); // eslint-disable-line react-hooks/exhaustive-deps
  // keep the tablet awake while this screen is open
  useEffect(() => { let lock: any; (navigator as any).wakeLock?.request('screen').then((l: any) => (lock = l)).catch(() => {}); return () => lock?.release?.(); }, []);

  const top = d.latest[0];
  const bins = d.bins;
  const packed = bins.filter(b => b.packed).length;
  const togglePacked = async (b: Bin) => { setD(x => ({ ...x, bins: x.bins.map(y => (y.no === b.no ? { ...y, packed: !b.packed } : y)) })); await setBinPacked(d.day, b.no, !b.packed); load(); };
  const fixLot = async (it: Item) => {
    const v = prompt(`Lot number for this item (${it.label || 'no name'})`, it.lot != null ? String(it.lot) : '');
    if (v === null) return; await setOrderLot(it.orderId, v.trim() === '' ? null : Number(v)); load();
  };
  const sel = open != null ? bins.find(b => b.no === open) : null;
  const dayLabel = new Date(d.day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <div ref={root} className="min-h-[calc(100vh-2rem)] rounded-3xl bg-ink p-4 text-white sm:p-6 [&:fullscreen]:overflow-auto [&:fullscreen]:rounded-none">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/live" className="rounded-full border border-white/25 px-3 py-1.5 text-sm font-bold">← Live profit</Link>
        <h1 className="display mr-auto text-3xl leading-none">Buyer bins <span className="text-lg text-gold">· {dayLabel}</span></h1>
        <div className="flex rounded-full bg-white/10 p-1 text-sm font-bold">
          {(['live', 'pack'] as const).map(m => <button key={m} onClick={() => setMode(m)} className={`rounded-full px-4 py-1.5 ${mode === m ? 'bg-gold text-ink' : ''}`}>{m === 'live' ? 'During the live' : 'Pack out'}</button>)}
        </div>
        <button onClick={() => setSound(!sound)} className="rounded-full border border-white/25 px-3 py-1.5 text-sm font-bold">{sound ? '🔔 Beep on' : '🔕 Beep off'}</button>
        <button onClick={() => setVoice(!voice)} className="rounded-full border border-white/25 px-3 py-1.5 text-sm font-bold">{voice ? '🗣 Voice on' : 'Voice off'}</button>
        <button onClick={() => root.current?.requestFullscreen?.()} className="rounded-full border border-white/25 px-3 py-1.5 text-sm font-bold">Full screen</button>
      </div>

      {mode === 'live' ? (
        <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div>
            {top ? (
              <div key={flash} className={`rounded-3xl p-6 sm:p-8 ${cancelled(top.status) ? 'bg-red-900/60' : 'bg-white/[0.06]'} animate-[binflash_0.9s_ease-out]`}>
                <div className="text-sm font-bold uppercase tracking-widest text-white/60">Just sold · {time(top.at)}</div>
                <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <div className="display text-[clamp(3.5rem,9vw,7rem)] leading-none">{lotText(top)}</div>
                  <div className="display text-[clamp(2.5rem,6vw,4.5rem)] leading-none text-white/50">→</div>
                  <div className="display rounded-2xl bg-gold px-5 py-1 text-[clamp(3.5rem,9vw,7rem)] leading-none text-ink">BIN {top.bin ?? '–'}</div>
                </div>
                <div className="mt-4 text-2xl font-extrabold">@{top.buyer || 'buyer'}{top.nth > 1 && <span className="ml-2 text-gold">· their {ord(top.nth)} item</span>}</div>
                {top.qty > 1 && <div className="mt-1 text-lg font-bold text-gold">{top.qty} items in this order</div>}
                {unpaid(top.status) && <div className="mt-3 inline-block rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-ink">Not paid yet: bin it, but don&apos;t post until paid</div>}
                {cancelled(top.status) && <div className="mt-3 inline-block rounded-full bg-red-500 px-3 py-1 text-sm font-bold">Cancelled: put it back in stock</div>}
              </div>
            ) : (
              <div className="rounded-3xl bg-white/[0.06] p-8">
                <div className="display text-4xl">Waiting for the first sale</div>
                <p className="mt-2 max-w-prose text-white/70">Keep this open at the packing spot. When someone wins, it shows the lot and which bin it goes in, and beeps. A buyer&apos;s first win gives them the next bin; everything else they win goes in the same bin.</p>
              </div>
            )}
            <div className="mt-5 rounded-2xl bg-white/[0.04] p-4">
              <div className="mb-2 text-sm font-bold uppercase tracking-wide text-white/60">Latest</div>
              <ul className="divide-y divide-white/10">
                {d.latest.slice(1, 9).map(o => (
                  <li key={o.orderId} className={`flex items-center gap-3 py-2 text-[15px] ${cancelled(o.status) ? 'opacity-50 line-through' : ''}`}>
                    <span className="w-12 text-white/50">{time(o.at)}</span>
                    <span className="w-20 font-extrabold">{lotText(o)}</span>
                    <span className="rounded-lg bg-gold px-2 py-0.5 font-extrabold text-ink">Bin {o.bin ?? '–'}</span>
                    <span className="truncate">@{o.buyer}</span>
                    {unpaid(o.status) && <span className="ml-auto rounded-full bg-amber-400 px-2 text-xs font-bold text-ink">unpaid</span>}
                  </li>
                ))}
                {d.latest.length <= 1 && <li className="py-2 text-white/50">Nothing yet.</li>}
              </ul>
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between"><div className="text-sm font-bold uppercase tracking-wide text-white/60">{bins.length} bins · {d.orders} sales</div><div className="text-xs text-white/50">Tap a bin to see what&apos;s in it</div></div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
              {bins.map(b => {
                const n = b.items.filter(i => !cancelled(i.status)).length, hot = top && top.bin === b.no;
                return (
                  <button key={b.no} onClick={() => setOpen(b.no)} className={`rounded-xl p-2 text-left ${hot ? 'bg-gold text-ink' : b.packed ? 'bg-white/5 text-white/40' : 'bg-white/10'} ${b.unpaid ? 'ring-2 ring-amber-400' : ''}`}>
                    <div className="display text-3xl leading-none">{b.no}</div>
                    <div className="truncate text-[12px] font-bold">@{b.buyer}</div>
                    <div className="text-[12px]">{n} item{n === 1 ? '' : 's'}{b.packed ? ' · packed' : ''}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-lg font-extrabold">{packed} of {bins.length} bins packed</div>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-gold" style={{ width: `${bins.length ? (100 * packed) / bins.length : 0}%` }} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hidePacked} onChange={e => setHidePacked(e.target.checked)} /> Hide packed</label>
          </div>
          <ul className="mt-4 grid gap-2 lg:grid-cols-2">
            {bins.filter(b => !hidePacked || !b.packed).map(b => {
              const live = b.items.filter(i => !cancelled(i.status));
              return (
                <li key={b.no} className={`flex items-center gap-4 rounded-2xl p-3 ${b.packed ? 'bg-white/5 text-white/45' : 'bg-white/10'}`}>
                  <div className="display w-16 text-center text-4xl leading-none">{b.no}</div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-extrabold">@{b.buyer} <span className="font-bold text-white/60">· {live.length} item{live.length === 1 ? '' : 's'}</span></div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {b.items.map(i => <button key={i.orderId} onClick={() => fixLot(i)} title="Tap to fix the lot number" className={`rounded-md px-2 py-0.5 text-[13px] font-bold ${cancelled(i.status) ? 'bg-red-500/30 line-through' : unpaid(i.status) ? 'bg-amber-400 text-ink' : 'bg-white/15'}`}>{lotText(i)}{i.qty > 1 ? ` ×${i.qty}` : ''}</button>)}
                    </div>
                    {b.unpaid > 0 && <div className="mt-1 text-[13px] font-bold text-amber-300">{b.unpaid} not paid yet: hold this parcel</div>}
                  </div>
                  <button onClick={() => togglePacked(b)} className={`shrink-0 rounded-full px-4 py-2 font-bold ${b.packed ? 'border border-white/25' : 'bg-gold text-ink'}`}>{b.packed ? 'Undo' : 'Packed ✓'}</button>
                </li>
              );
            })}
          </ul>
          {!bins.length && <p className="mt-4 text-white/60">No bins yet today.</p>}
        </div>
      )}

      {sel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={() => setOpen(null)}>
          <div className="w-full max-w-md rounded-3xl bg-paper p-5 text-ink" onClick={e => e.stopPropagation()}>
            <div className="flex items-baseline justify-between"><div className="display text-5xl">Bin {sel.no}</div><button onClick={() => setOpen(null)} className="text-2xl">×</button></div>
            <div className="mt-1 text-lg font-extrabold">@{sel.buyer}</div>
            <ul className="mt-3 divide-y divide-line">
              {sel.items.map(i => (
                <li key={i.orderId} className={`flex items-center gap-3 py-2 ${cancelled(i.status) ? 'opacity-50 line-through' : ''}`}>
                  <span className="w-12 text-ink2">{time(i.at)}</span>
                  <button onClick={() => fixLot(i)} className="rounded-md bg-ink/10 px-2 py-0.5 font-extrabold" title="Fix lot number">{lotText(i)}</button>
                  <span className="truncate text-[14px] text-ink2">{i.label}</span>
                  {unpaid(i.status) && <span className="ml-auto rounded-full bg-amber-400 px-2 text-xs font-bold">unpaid</span>}
                </li>
              ))}
            </ul>
            <button onClick={() => { togglePacked(sel); setOpen(null); }} className="mt-4 w-full rounded-full bg-ink py-3 font-bold text-white">{sel.packed ? 'Mark not packed' : 'Mark packed ✓'}</button>
          </div>
        </div>
      )}
      <style>{`@keyframes binflash{0%{box-shadow:0 0 0 0 rgba(212,160,33,.9);transform:scale(1.02)}100%{box-shadow:0 0 0 24px rgba(212,160,33,0);transform:scale(1)}}`}</style>
    </div>
  );
}
