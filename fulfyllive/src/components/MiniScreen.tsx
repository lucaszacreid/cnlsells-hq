'use client';
import { useLiveState, gbp, ord, type State } from './LiveScreen';
import { moveLot } from '@/lib/actions';

/** The pop-up: latest sale → bin, profit, and the lot counter. Sized for a 340px floating window or a phone. */
export function MiniScreen({ initial }: { initial: State }) {
  const { d, load, flash } = useLiveState(initial, { sound: true });
  const top = d.board.latest[0], L = d.live, s = L?.stream;
  const fresh = top && Date.now() - new Date(top.at).getTime() < 60 * 60e3;
  return (
    <div className="flex min-h-screen flex-col gap-3 bg-ink p-3 text-white">
      <div className="flex items-center gap-2 text-[13px] font-bold">
        {s ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8352b] px-2 py-0.5"><span className="h-2 w-2 animate-pulse rounded-full bg-white" />{s.practice ? 'PRACTICE' : 'LIVE'}</span>
          : <span className="rounded-full bg-white/10 px-2 py-0.5">Not live</span>}
        <span className="truncate text-white/70">{s?.title || 'FulfylLive'}</span>
        {L && <span className="ml-auto text-white/50">{L.totals.minutes}m</span>}
      </div>

      {fresh ? (
        <div key={flash} className="rounded-2xl bg-hivis p-3 text-ink" style={{ animation: 'binflash .9s ease-out' }}>
          <div className="flex items-center gap-2">
            <div className="text-[11px] font-black uppercase leading-tight">Just<br />sold</div>
            <div className="display text-4xl leading-none">{top.lot != null ? `#${top.lot}` : 'Lot'}</div>
            <div className="text-xl font-black">→</div>
            <div className="display ml-auto rounded-xl bg-ink px-3 py-1 text-4xl leading-none text-hivis">BIN {top.bin ?? '–'}</div>
          </div>
          <div className="mt-1.5 truncate text-[14px] font-extrabold">{top.buyer.startsWith('Buyer ···') ? top.buyer : '@' + top.buyer} · {top.nth > 1 ? `their ${ord(top.nth)} item` : 'new bin'}</div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white/[0.06] p-4 text-center text-sm text-white/60">{s ? 'Waiting for the next sale…' : 'Sales show up here as “#12 → BIN 4” once your live starts.'}</div>
      )}

      {d.board.latest.slice(1, 4).length > 0 && <ul className="space-y-1 text-[13px]">{d.board.latest.slice(1, 4).map(o => (
        <li key={o.orderId} className="flex items-center gap-2 text-white/70"><b className="w-10 text-white">{o.lot != null ? `#${o.lot}` : '—'}</b><span className="rounded bg-white/10 px-1.5 font-bold text-white">Bin {o.bin ?? '–'}</span><span className="truncate">{o.buyer}</span></li>))}</ul>}

      {L && <>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white/[0.07] p-2"><div className="text-[11px] text-white/50">Profit</div><div className={`text-lg font-black num ${L.totals.profit < 0 ? 'text-red' : 'text-good'}`}>{gbp(L.totals.profit, false)}</div></div>
          <div className="rounded-xl bg-white/[0.07] p-2"><div className="text-[11px] text-white/50">Items</div><div className="text-lg font-black num">{L.totals.items}</div></div>
          <div className="rounded-xl bg-white/[0.07] p-2"><div className="text-[11px] text-white/50">Avg</div><div className={`text-lg font-black num ${s!.breakEven && L.totals.avgItem < s!.breakEven ? 'text-red' : ''}`}>{gbp(L.totals.avgItem)}</div></div>
        </div>
        <div className="text-center text-[12px] text-white/50">{s!.cpuSet ? `Cost ${gbp(s!.cpu)} an item · break-even ${gbp(s!.breakEven)}` : 'Set this stream’s cost per item on the Live screen'}</div>
        <div className="mt-auto flex items-center gap-2">
          <button onClick={async () => { await moveLot(-1); load(); }} className="btn btn-ghost !px-4">‹</button>
          <div className="flex-1 text-center font-black">{s!.lotNow ? `Up next #${s!.lotNow}` : 'Lot counter off'}</div>
          <button onClick={async () => { await (s!.lotNow ? moveLot(1) : moveLot(0, 1)); load(); }} className="btn btn-hivis">{s!.lotNow ? 'Skip ›' : 'Start'}</button>
        </div>
      </>}
    </div>
  );
}
