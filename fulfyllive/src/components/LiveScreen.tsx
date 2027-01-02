'use client';
import { useEffect, useRef, useState } from 'react';
import { LabelPanel } from './LabelPanel';
import { PopOut } from './PopOut';
import { beginStream, endStream, discardPractice, setCpu, addRange, deleteRange, moveLot, pretendSale, setPacked, setOrderLot } from '@/lib/actions';

/* ---------- types & helpers ---------- */
type Item = { orderId: string; at: string; lot: number | null; label: string; qty: number; status: string };
type Bin = { no: number; buyer: string; packed: boolean; items: Item[]; unpaid: number; cancelled: number };
type Latest = Item & { bin: number | null; buyer: string; nth: number };
type Board = { day: string; bins: Bin[]; latest: Latest[]; orders: number };
type Row = { id: string; at: string; buyer: string; lot: number | null; items: number; status: string; live: boolean; gross: number; fees: number; cost: number; profit: number; under: boolean };
type Live = {
  stream: { id: number; title: string; startedAt: string; practice: boolean; auto: boolean; cpu: number; cpuSet: boolean; feePct: number; breakEven: number; lotNow: number };
  ranges: { id: number; from: number; to: number; cost: number; label: string }[];
  totals: { items: number; gross: number; fees: number; cost: number; profit: number; orders: number; cancelled: number; buyers: number; margin: number; perHour: number; avgItem: number; under: number; minutes: number };
  feed: Row[];
};
export type State = { connected: boolean; live: Live | null; board: Board; now: string };
type Tab = 'profit' | 'bins' | 'pack' | 'labels';

export const gbp = (p: number, dp = true) => (p < 0 ? '−' : '') + '£' + (Math.abs(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: dp ? 2 : 0, maximumFractionDigits: dp ? 2 : 0 });
const cancelled = (s: string) => /cancel/i.test(s || '');
const unpaid = (s: string) => /unpaid/i.test(s || '');
const lotText = (it: { lot: number | null; label?: string }) => (it.lot != null ? `#${it.lot}` : 'Lot ?');
export const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
const at = (name: string) => (name.startsWith('Buyer ···') ? name : '@' + name);

function beep() {
  try {
    const A = new (window.AudioContext || (window as any).webkitAudioContext)();
    [880, 1320].forEach((f, i) => { const o = A.createOscillator(), g = A.createGain(); o.frequency.value = f; o.connect(g); g.connect(A.destination);
      const t = A.currentTime + i * 0.13; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); o.start(t); o.stop(t + 0.13); });
  } catch {}
}

/** Polls /api/live every 2s; beeps (and optionally speaks) on each new sale. Shared by the live screen and the pop-up. */
export function useLiveState(initial: State, opts: { sound?: boolean; voice?: boolean } = {}) {
  const [d, setD] = useState<State>(initial);
  const [flash, setFlash] = useState(0);
  const last = useRef(initial.board.latest[0]?.orderId || '');
  const prefs = useRef(opts); prefs.current = opts;
  const load = async () => {
    try {
      const r = await fetch(`/api/live?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) return;
      const j: State = await r.json(); setD(j);
      const top = j.board.latest[0];
      if (top && top.orderId !== last.current) {
        last.current = top.orderId; setFlash(f => f + 1);
        if (prefs.current.sound) beep();
        if (prefs.current.voice && top.bin && 'speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(`${top.lot != null ? 'Lot ' + top.lot + ', ' : ''}bin ${top.bin}`));
      }
    } catch {}
  };
  useEffect(() => { const h = setInterval(load, 2000); return () => clearInterval(h); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { d, setD, load, flash };
}

/* ---------- the screen ---------- */
export function LiveScreen({ initial, defaultCpu }: { initial: State; defaultCpu: number }) {
  const [sound, setSound] = useState(true);
  const [voice, setVoice] = useState(false);
  const { d, setD, load, flash } = useLiveState(initial, { sound, voice });
  const [tab, setTab] = useState<Tab>(initial.live ? 'bins' : 'profit');
  const [auto, setAuto] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const L = d.live, s = L?.stream;

  useEffect(() => { let lock: any; (navigator as any).wakeLock?.request('screen').then((l: any) => (lock = l)).catch(() => {}); return () => lock?.release?.(); }, []);
  useEffect(() => {
    if (!auto || !s?.practice) return;
    const h = setInterval(async () => { await pretendSale(); load(); }, 2600);
    return () => clearInterval(h);
  }, [auto, s?.practice]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = async (e: KeyboardEvent) => {
      if (!s || !s.lotNow || (e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if (e.key === 'ArrowRight') { await moveLot(1); load(); } else if (e.key === 'ArrowLeft') { await moveLot(-1); load(); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [s?.id, s?.lotNow]); // eslint-disable-line react-hooks/exhaustive-deps

  const TABS: [Tab, string, string][] = [['profit', 'Profit', L ? gbp(L.totals.profit, false) : ''], ['bins', 'Bins', d.board.bins.length ? String(d.board.bins.length) : ''], ['pack', 'Pack out', d.board.bins.length ? `${d.board.bins.filter(b => b.packed).length}/${d.board.bins.length}` : ''], ['labels', 'Labels', '']];

  return (
    <div ref={root} className="min-h-screen bg-ink [&:fullscreen]:overflow-auto">
      {/* stream bar */}
      <div className="border-b border-white/10 bg-panel/70 px-4 py-3 sm:px-6">
        {s ? (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8352b] px-3 py-1 text-sm font-black"><span className="h-2 w-2 animate-pulse rounded-full bg-white" />{s.practice ? 'PRACTICE' : 'LIVE'}</span>
            <span className="font-bold">{s.title}</span><span className="text-sm text-white/50">{L!.totals.minutes} min</span>
            <CostChip id={s.id} cpu={s.cpu} set={s.cpuSet} onDone={load} />
            <LotCounter lot={s.lotNow} onMove={async (n, to) => { await moveLot(n, to); load(); }} />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {s.practice && <>
                <button onClick={async () => { await pretendSale(); load(); }} className="btn btn-ghost">+ Pretend sale</button>
                <button onClick={() => setAuto(a => !a)} className={`btn ${auto ? 'btn-hivis' : 'btn-ghost'}`}>{auto ? 'Stop auto' : 'Auto sales'}</button>
              </>}
              <PopOut />
              {s.practice
                ? <button onClick={async () => { if (confirm('Delete this practice run and its pretend sales?')) { await discardPractice(s.id); setAuto(false); load(); } }} className="btn btn-ghost">End practice</button>
                : <button onClick={async () => { if (confirm('End this live? You can still pack and print labels afterwards.')) { await endStream(s.id); load(); } }} className="btn bg-white text-ink">End live</button>}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm font-bold"><span className="h-2 w-2 rounded-full bg-white/40" />Not live</span>
            <span className="text-sm text-white/60">{d.connected ? 'A stream starts by itself on your first LIVE order. Or start one now.' : 'TikTok isn’t connected yet. Connect it in Settings, or try a practice run.'}</span>
            <div className="ml-auto"><PopOut /></div>
          </div>
        )}
        {s && !s.cpuSet && <CostPrompt id={s.id} auto={s.auto} defaultCpu={s.cpu || defaultCpu} onDone={load} />}
      </div>

      {/* tabs */}
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-6">
        <div className="flex flex-wrap rounded-full bg-white/[0.07] p-1">
          {TABS.map(([k, l, b]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-[15px] font-extrabold sm:px-5 ${tab === k ? 'bg-hivis text-ink' : 'text-white/80 hover:text-white'}`}>
              {l}{b && <span className={`ml-2 rounded-full px-1.5 text-[12px] ${tab === k ? 'bg-ink/15' : 'bg-white/10'}`}>{b}</span>}
            </button>))}
        </div>
        <div className="ml-auto flex gap-2">
          <button onClick={() => setSound(!sound)} className="btn btn-ghost !min-h-9 !px-3 text-sm">{sound ? '🔔 Beep' : '🔕 Muted'}</button>
          <button onClick={() => setVoice(!voice)} className={`btn !min-h-9 !px-3 text-sm ${voice ? 'btn-hivis' : 'btn-ghost'}`}>🗣 Voice</button>
          <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen?.())} className="btn btn-ghost !min-h-9 !px-3 text-sm">⛶</button>
        </div>
      </div>

      <div className="px-4 pb-10 sm:px-6">
        {tab === 'profit' && (L ? <ProfitView L={L} onChange={load} /> : <StartPanel defaultCpu={defaultCpu} connected={d.connected} />)}
        {tab === 'bins' && <BinsView board={d.board} flash={flash} />}
        {tab === 'pack' && <PackView board={d.board} setD={setD} load={load} />}
        {tab === 'labels' && <LabelPanel day={d.board.day} />}
      </div>
    </div>
  );
}

/* ---------- cost per item ---------- */
export function CostChip({ id, cpu, set, onDone }: { id: number; cpu: number; set: boolean; onDone: () => void }) {
  const [edit, setEdit] = useState(false);
  if (!edit) return (
    <button onClick={() => setEdit(true)} className={`rounded-full px-3 py-1 text-sm font-extrabold ${set ? 'bg-white/10' : 'bg-amber-400 text-ink'}`} title="Cost per item for this stream">
      Cost per item {cpu ? gbp(cpu) : 'not set'} ✎
    </button>);
  return (
    <form action={async f => { await setCpu(id, f); setEdit(false); onDone(); }} className="flex items-center gap-1.5">
      <span className="text-sm font-bold text-white/70">£</span>
      <input name="cpu" autoFocus inputMode="decimal" defaultValue={cpu ? (cpu / 100).toFixed(2) : ''} className="fld !min-h-9 w-24 !py-1" />
      <button className="btn btn-hivis !min-h-9 !px-3 text-sm">Save</button>
      <button type="button" onClick={() => setEdit(false)} className="px-1 text-white/60">×</button>
    </form>
  );
}

function CostPrompt({ id, auto, defaultCpu, onDone }: { id: number; auto: boolean; defaultCpu: number; onDone: () => void }) {
  return (
    <form action={async f => { await setCpu(id, f); onDone(); }} className="mt-3 flex flex-wrap items-end gap-3 rounded-2xl bg-amber-400 p-3 text-ink sm:p-4">
      <div className="min-w-56 flex-1">
        <div className="font-black">{auto ? 'Your live started by itself.' : ''} What did this stream’s stock cost you per item?</div>
        <div className="text-sm">Profit uses this number. Change it any time: every sale recalculates.</div>
      </div>
      <label className="flex items-center gap-1 font-black">£<input name="cpu" inputMode="decimal" required defaultValue={defaultCpu ? (defaultCpu / 100).toFixed(2) : ''} placeholder="6.50" className="fld fld-light w-28" /></label>
      <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="default" className="h-5 w-5" /> Use for future streams</label>
      <button className="btn bg-ink text-white">Set cost</button>
    </form>
  );
}

function LotCounter({ lot, onMove }: { lot: number; onMove: (n: number, to?: number) => void }) {
  const type = () => { const v = prompt('Which lot is up next?', lot ? String(lot) : '1'); if (v && Number(v) > 0) onMove(0, Math.floor(Number(v))); };
  return (
    <div className="flex items-center gap-1 rounded-full bg-white/10 p-1" title="Optional. Shows the lot up next: each sale takes it and moves it on by one. Use it when your items are pre-numbered and you sell them out of order.">
      <button onClick={() => onMove(-1)} className="h-7 w-7 rounded-full font-black hover:bg-white/10" aria-label="Previous lot">‹</button>
      <button onClick={type} className="min-w-20 rounded-full px-1 text-center text-sm font-extrabold hover:bg-white/10">{lot ? `Up next #${lot}` : 'Lot counter'}</button>
      <button onClick={() => (lot ? onMove(1) : onMove(0, 1))} className="h-7 rounded-full bg-hivis px-3 text-sm font-black text-ink">{lot ? 'Skip ›' : 'Start'}</button>
    </div>
  );
}

/* ---------- start ---------- */
function StartPanel({ defaultCpu, connected }: { defaultCpu: number; connected: boolean }) {
  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <form action={beginStream} className="card p-6 sm:p-8">
        <div className="display text-4xl">Start a stream</div>
        <p className="mt-2 max-w-prose text-white/60">{connected ? 'Your stream also starts by itself on the first LIVE order, and asks for the cost then.' : 'Once TikTok is connected, streams start by themselves.'}</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><label className="f" htmlFor="title">Name (optional)</label><input id="title" name="title" placeholder="e.g. Sunday polos" className="fld" /></div>
          <div><label className="f" htmlFor="cpu">Cost per item for this stream</label>
            <div className="flex items-center gap-2"><span className="font-black">£</span><input id="cpu" name="cpu" inputMode="decimal" defaultValue={defaultCpu ? (defaultCpu / 100).toFixed(2) : ''} placeholder="6.50" className="fld" /></div></div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn btn-hivis text-lg">Go live</button>
          <button name="practice" value="1" className="btn btn-ghost">Practice with pretend sales</button>
        </div>
      </form>
      <div className="card p-6 text-[15px] text-white/75 sm:p-8">
        <div className="text-lg font-black text-white">How a stream works</div>
        <ol className="mt-3 space-y-3">
          <li><b className="text-hivis">1.</b> Every sale shows up as <b className="text-white">“#12 → BIN 4”</b>. Drop the item in that buyer’s bin.</li>
          <li><b className="text-hivis">2.</b> <b className="text-white">Profit</b> uses this stream’s own cost per item, not a blend. Set different costs for lot ranges if you like.</li>
          <li><b className="text-hivis">3.</b> After the live: <b className="text-white">Pack out</b> bin by bin, and print <b className="text-white">Labels</b> in bin order.</li>
        </ol>
      </div>
    </div>
  );
}

/* ---------- profit ---------- */
export function ProfitView({ L, onChange }: { L: Live; onChange: () => void }) {
  const t = L.totals, s = L.stream;
  const tone = t.margin >= 0.4 ? 'text-good' : t.margin >= 0.2 ? 'text-amber-300' : 'text-red';
  return (
    <div className="mt-5 space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl bg-hivis p-5 text-ink"><div className="text-sm font-bold">Profit so far</div><div className="display mt-1 text-5xl num">{gbp(t.profit, false)}</div><div className="text-sm font-semibold">{t.minutes >= 10 ? `${gbp(t.perHour, false)} an hour` : `${t.orders} sale${t.orders === 1 ? '' : 's'} so far`}</div></div>
        <div className="card p-5"><div className="text-sm text-white/60">Sales</div><div className="display mt-1 text-5xl num">{gbp(t.gross, false)}</div><div className="text-sm text-white/60">{t.items} items · {t.buyers} buyers</div></div>
        <div className="card p-5"><div className="text-sm text-white/60">Margin</div><div className={`display mt-1 text-5xl num ${tone}`}>{Math.round(t.margin * 100)}%</div><div className="text-sm text-white/60">after {s.feePct}% fees and stock</div></div>
        <div className="card p-5"><div className="text-sm text-white/60">Average per item</div><div className={`display mt-1 text-5xl num ${s.breakEven && t.avgItem < s.breakEven ? 'text-red' : ''}`}>{gbp(t.avgItem)}</div><div className="text-sm text-white/60">break-even {s.breakEven ? gbp(s.breakEven) : '—'}</div></div>
      </div>
      {t.under > 0 && <div className="rounded-2xl bg-amber-400/15 p-4 font-semibold text-amber-200">{t.under} sale{t.under === 1 ? '' : 's'} went under break-even. They’re highlighted below.</div>}

      <Ranges L={L} onChange={onChange} />

      <div className="card overflow-x-auto p-2 sm:p-4">
        <table className="w-full text-[14px]">
          <thead><tr className="text-left text-[12px] uppercase tracking-wide text-white/50">{['Time', 'Lot', 'Buyer', 'Price', 'Fees', 'Stock', 'Profit'].map((h, i) => <th key={h} className={`px-3 py-2 ${i >= 3 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{L.feed.map(r => (
            <tr key={r.id} className={`border-t border-white/5 ${!r.live ? 'text-white/35 line-through' : r.under ? 'bg-amber-400/10' : ''}`}>
              <td className="px-3 py-2 text-white/60">{time(r.at)}</td><td className="px-3 py-2 font-extrabold">{r.lot != null ? `#${r.lot}` : '—'}</td>
              <td className="max-w-52 truncate px-3 py-2">{r.buyer}</td>
              <td className="px-3 py-2 text-right num">{gbp(r.gross)}</td><td className="px-3 py-2 text-right num text-white/60">−{gbp(r.fees)}</td>
              <td className="px-3 py-2 text-right num text-white/60">−{gbp(r.cost)}</td>
              <td className={`px-3 py-2 text-right font-extrabold num ${r.profit < 0 ? 'text-red' : 'text-good'}`}>{gbp(r.profit)}</td>
            </tr>))}
            {!L.feed.length && <tr><td colSpan={7} className="px-3 py-6 text-white/50">Waiting for the first sale…</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Ranges({ L, onChange }: { L: Live; onChange: () => void }) {
  const [open, setOpen] = useState(L.ranges.length > 0);
  return (
    <div className="card p-4 sm:p-5">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-left">
        <span><b>Different costs for different lots?</b> <span className="text-white/60">Everything else uses {gbp(L.stream.cpu)} an item.</span></span>
        <span className="text-white/60">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="mt-4">
        {L.ranges.length > 0 && <ul className="mb-3 space-y-1.5">{L.ranges.map(r => (
          <li key={r.id} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2"><b>Lots {r.from}–{r.to}</b><span>{gbp(r.cost)} each</span>{r.label && <span className="text-white/50">· {r.label}</span>}
            <button onClick={async () => { await deleteRange(r.id); onChange(); }} className="ml-auto text-white/50 hover:text-white">Remove</button></li>))}</ul>}
        <form action={async f => { await addRange(L.stream.id, f); onChange(); }} className="grid grid-cols-2 gap-2 sm:grid-cols-[90px_90px_120px_1fr_auto]">
          <input name="from" inputMode="numeric" placeholder="From lot" required className="fld" />
          <input name="to" inputMode="numeric" placeholder="To lot" required className="fld" />
          <input name="cost" inputMode="decimal" placeholder="£ each" required className="fld" />
          <input name="label" placeholder="Note, e.g. Ralph polos" className="fld" />
          <button className="btn btn-hivis">Add</button>
        </form>
      </div>}
    </div>
  );
}

/* ---------- bins (during the live) ---------- */
function BinsView({ board, flash }: { board: Board; flash: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const top = board.latest[0], bins = board.bins;
  const sel = open != null ? bins.find(b => b.no === open) : null;
  return (
    <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div>
        {top ? (
          <div key={flash} className={`rounded-3xl p-6 sm:p-8 ${cancelled(top.status) ? 'bg-red-900/60' : 'card'}`} style={{ animation: 'binflash .9s ease-out' }}>
            <div className="text-sm font-bold uppercase tracking-widest text-white/50">Just sold · {time(top.at)}</div>
            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="display text-[clamp(3.5rem,9vw,7rem)] leading-none">{lotText(top)}</div>
              <div className="display text-[clamp(2.5rem,6vw,4.5rem)] leading-none text-white/40">→</div>
              <div className="display rounded-2xl bg-hivis px-5 py-1 text-[clamp(3.5rem,9vw,7rem)] leading-none text-ink">BIN {top.bin ?? '–'}</div>
            </div>
            <div className="mt-4 text-2xl font-extrabold">{at(top.buyer)}<span className="ml-2 text-hivis">· {top.nth > 1 ? `their ${ord(top.nth)} item` : 'new bin'}</span></div>
            {top.qty > 1 && <div className="mt-1 text-lg font-bold text-hivis">{top.qty} items in this order</div>}
            {unpaid(top.status) && <div className="mt-3 inline-block rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-ink">Not paid yet: bin it, but don’t post until paid</div>}
            {cancelled(top.status) && <div className="mt-3 inline-block rounded-full bg-red-500 px-3 py-1 text-sm font-bold">Cancelled: put it back in stock</div>}
          </div>
        ) : (
          <div className="card p-8">
            <div className="display text-4xl">Waiting for the first sale</div>
            <p className="mt-2 max-w-prose text-white/65">Keep this open at the packing spot. When someone wins, it shows the lot and which bin it goes in, and beeps. A buyer’s first win gives them the next bin; everything else they win goes in the same bin.</p>
          </div>
        )}
        <div className="card mt-5 p-4">
          <div className="mb-2 text-sm font-bold uppercase tracking-wide text-white/50">Latest</div>
          <ul className="divide-y divide-white/10">
            {board.latest.slice(1, 9).map(o => (
              <li key={o.orderId} className={`flex items-center gap-3 py-2 text-[15px] ${cancelled(o.status) ? 'line-through opacity-50' : ''}`}>
                <span className="w-12 text-white/50">{time(o.at)}</span><span className="w-14 font-extrabold">{lotText(o)}</span>
                <span className="rounded-lg bg-hivis px-2 py-0.5 font-extrabold text-ink">Bin {o.bin ?? '–'}</span>
                <span className="truncate">{at(o.buyer)}</span>
                {unpaid(o.status) && <span className="ml-auto rounded-full bg-amber-400 px-2 text-xs font-bold text-ink">unpaid</span>}
              </li>))}
            {board.latest.length <= 1 && <li className="py-2 text-white/50">Nothing yet.</li>}
          </ul>
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-baseline justify-between"><div className="text-sm font-bold uppercase tracking-wide text-white/50">{bins.length} bins · {board.orders} sales today</div><div className="text-xs text-white/40">Tap a bin to see inside</div></div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
          {bins.map(b => {
            const n = b.items.filter(i => !cancelled(i.status)).length, hot = top && top.bin === b.no;
            return (
              <button key={b.no} onClick={() => setOpen(b.no)} className={`rounded-2xl p-2.5 text-left ${hot ? 'bg-hivis text-ink' : b.packed ? 'bg-white/5 text-white/40' : 'bg-white/10'} ${b.unpaid ? 'ring-2 ring-amber-400' : ''}`}>
                <div className="display text-3xl leading-none">{b.no}</div>
                <div className="truncate text-[12px] font-bold">{at(b.buyer)}</div>
                <div className="text-[12px]">{n} item{n === 1 ? '' : 's'}{b.packed ? ' · packed' : ''}</div>
              </button>);
          })}
        </div>
      </div>
      {sel && <BinModal b={sel} onClose={() => setOpen(null)} />}
    </div>
  );
}

function BinModal({ b, onClose }: { b: Bin; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-md rounded-3xl bg-paper p-5 text-ink" onClick={e => e.stopPropagation()}>
        <div className="flex items-baseline justify-between"><div className="display text-5xl">Bin {b.no}</div><button onClick={onClose} className="text-2xl">×</button></div>
        <div className="mt-1 text-lg font-extrabold">{at(b.buyer)}</div>
        <ul className="mt-3 divide-y divide-line">{b.items.map(i => (
          <li key={i.orderId} className={`flex items-center gap-3 py-2 ${cancelled(i.status) ? 'line-through opacity-50' : ''}`}>
            <span className="w-12 text-ink2">{time(i.at)}</span><span className="rounded-md bg-ink/10 px-2 py-0.5 font-extrabold">{lotText(i)}</span>
            <span className="truncate text-[14px] text-ink2">{i.label}</span>
            {unpaid(i.status) && <span className="ml-auto rounded-full bg-amber-400 px-2 text-xs font-bold">unpaid</span>}
          </li>))}</ul>
      </div>
    </div>
  );
}

/* ---------- pack out ---------- */
function PackView({ board, setD, load }: { board: Board; setD: (f: (s: State) => State) => void; load: () => void }) {
  const [hidePacked, setHidePacked] = useState(false);
  const bins = board.bins, packed = bins.filter(b => b.packed).length;
  const toggle = async (b: Bin) => {
    setD(x => ({ ...x, board: { ...x.board, bins: x.board.bins.map(y => (y.no === b.no ? { ...y, packed: !b.packed } : y)) } }));
    await setPacked(board.day, b.no, !b.packed); load();
  };
  const fixLot = async (it: Item) => {
    const v = prompt('Lot number for this item', it.lot != null ? String(it.lot) : '');
    if (v === null) return; await setOrderLot(it.orderId, v.trim() === '' ? null : Number(v)); load();
  };
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-lg font-extrabold">{packed} of {bins.length} bins packed</div>
        <div className="h-2.5 min-w-40 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-hivis transition-all" style={{ width: `${bins.length ? (100 * packed) / bins.length : 0}%` }} /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hidePacked} onChange={e => setHidePacked(e.target.checked)} className="h-5 w-5" /> Hide packed</label>
      </div>
      <ul className="mt-4 grid gap-2 lg:grid-cols-2">
        {bins.filter(b => !hidePacked || !b.packed).map(b => {
          const live = b.items.filter(i => !cancelled(i.status));
          return (
            <li key={b.no} className={`flex items-center gap-4 rounded-2xl p-3 ${b.packed ? 'bg-white/[0.04] text-white/40' : 'bg-white/10'}`}>
              <div className="display w-16 text-center text-4xl leading-none">{b.no}</div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-extrabold">{at(b.buyer)} <span className="font-bold text-white/55">· {live.length} item{live.length === 1 ? '' : 's'}</span></div>
                <div className="mt-1 flex flex-wrap gap-1">{b.items.map(i => <button key={i.orderId} onClick={() => fixLot(i)} title="Tap to fix the lot number" className={`rounded-md px-2 py-0.5 text-[13px] font-bold ${cancelled(i.status) ? 'bg-red-500/30 line-through' : unpaid(i.status) ? 'bg-amber-400 text-ink' : 'bg-white/15'}`}>{lotText(i)}{i.qty > 1 ? ` ×${i.qty}` : ''}</button>)}</div>
                {b.unpaid > 0 && <div className="mt-1 text-[13px] font-bold text-amber-300">{b.unpaid} not paid yet: hold this parcel</div>}
              </div>
              <button onClick={() => toggle(b)} className={`btn shrink-0 ${b.packed ? 'btn-ghost' : 'btn-hivis'}`}>{b.packed ? 'Undo' : 'Packed ✓'}</button>
            </li>);
        })}
      </ul>
      {!bins.length && <p className="mt-4 text-white/50">No bins yet today.</p>}
    </div>
  );
}
