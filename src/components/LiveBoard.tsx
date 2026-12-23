'use client';
import { useEffect, useRef, useState } from 'react';
import { simulateSale, endSession, logEvent } from '@/lib/liveActions';
import { PopOut } from './PopOut';
import { addLots, deleteLots } from '@/lib/costActions';
import { BannerControls } from './BannerControls';

const gbp = (p: number, dp = true) => (p < 0 ? '−' : '') + '£' + (Math.abs(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: dp ? 2 : 0, maximumFractionDigits: dp ? 2 : 0 });
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function LiveBoard({ initial }: { initial: any }) {
  const [d, setD] = useState<any>(initial);
  const [auto, setAuto] = useState(false);
  const [flash, setFlash] = useState(false);
  const lastTop = useRef<string | undefined>(initial?.feed?.[0]?.id);
  const practice = d?.session?.practice;

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try { const r = await fetch('/api/live', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (!stop && j.session) { if (j.feed?.[0]?.id !== lastTop.current) { lastTop.current = j.feed?.[0]?.id; setFlash(true); setTimeout(() => setFlash(false), 700); } setD(j); } } } catch {}
    };
    const t = setInterval(tick, practice ? 2000 : 4000);
    return () => { stop = true; clearInterval(t); };
  }, [practice]);

  useEffect(() => {
    if (!auto || !practice) return;
    const t = setInterval(() => { simulateSale(); }, 2500);
    return () => clearInterval(t);
  }, [auto, practice]);

  const t = d.totals, s = d.session;
  const good = t.margin >= 0.5, ok = t.margin >= 0.3;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-2 rounded-full bg-[#e0352b] px-3 py-1 text-sm font-extrabold text-white"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />{practice ? 'PRACTICE' : 'LIVE'}</span>
        <span className="text-lg font-extrabold">{s.title}</span>
        <span className="text-ink2">since {time(s.startedAt).slice(0, 5)} · {t.minutes} min</span>
        <span className="flex-1" />
        {practice && <>
          <form action={simulateSale}><button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-bold">+ Pretend sale</button></form>
          <button type="button" onClick={() => setAuto(a => !a)} className={`rounded-lg px-3 py-2 text-sm font-bold ${auto ? 'bg-ink text-white' : 'border border-line bg-white'}`}>{auto ? 'Stop auto sales' : 'Auto sales'}</button>
        </>}
        <PopOut />
        <form action={endSession} onSubmit={e => { if (!confirm(practice ? 'End the practice run?' : 'End this live and save it to Sales?')) e.preventDefault(); }}>
          <button className="rounded-lg bg-ink px-4 py-2 text-sm font-bold text-white">End live</button>
        </form>
      </div>
      {d.syncError && <p className="rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">{d.syncError}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`rounded-2xl p-5 text-white transition-colors ${flash ? 'bg-[#1f6b3a]' : 'bg-ink'}`}>
          <div className="text-sm font-semibold text-white/70">Profit so far</div>
          <div className="mt-1 text-5xl font-extrabold tabular-nums">{gbp(t.profit, false)}</div>
          <div className="mt-1 text-sm text-white/70">{gbp(t.perHour, false)} an hour</div>
        </div>
        <div className="rounded-2xl border border-line bg-white p-5"><div className="text-sm font-semibold text-ink2">Sales</div><div className="mt-1 text-4xl font-extrabold tabular-nums">{gbp(t.gross, false)}</div><div className="mt-1 text-sm text-ink2">{t.items} items · {t.orders} orders</div></div>
        <div className="rounded-2xl border border-line bg-white p-5"><div className="text-sm font-semibold text-ink2">Margin</div><div className={`mt-1 text-4xl font-extrabold tabular-nums ${good ? 'text-good' : ok ? 'text-[#8a6200]' : 'text-red'}`}>{Math.round(t.margin * 100)}%</div><div className="mt-1 text-sm text-ink2">after fees and stock cost</div></div>
        <div className="rounded-2xl border border-line bg-white p-5"><div className="text-sm font-semibold text-ink2">Average per item</div><div className={`mt-1 text-4xl font-extrabold tabular-nums ${t.avgItem && t.avgItem < s.breakEven ? 'text-red' : ''}`}>{gbp(t.avgItem)}</div><div className="mt-1 text-sm text-ink2">{d.costing?.exactShare > 0.3 ? 'break-even varies by item' : `break-even ${gbp(s.breakEven)}`} · last 15 min {t.last15Avg ? gbp(t.last15Avg) : '—'}</div></div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => logEvent('giveaway')} className="min-h-[44px] rounded-xl bg-[#c9a227] px-4 text-sm font-extrabold text-ink">Giveaway now</button>
        <button type="button" onClick={() => logEvent('bundle')} className="min-h-[44px] rounded-xl border-2 border-ink bg-white px-4 text-sm font-extrabold">Bundle offer</button>
        <button type="button" onClick={() => logEvent('flash')} className="min-h-[44px] rounded-xl border-2 border-ink bg-white px-4 text-sm font-extrabold">Flash deal</button>
        <span className="text-[13px] text-ink2">Tap when you do one, so the system can learn what works. {d.events?.length ? `This live: ${['giveaway', 'bundle', 'flash'].map(k => `${d.events.filter((e: any) => e.kind === k).length} ${k}${d.events.filter((e: any) => e.kind === k).length === 1 ? '' : 's'}`).join(' · ')}` : ''}</span>
        <span className="flex-1" />
        {d.pace != null && <span className={`rounded-full px-3 py-1 text-sm font-bold ${d.pace >= 0 ? 'bg-[#e3f1e8] text-good' : 'bg-[#fbefcf] text-[#7a5600]'}`}>{d.pace >= 0 ? '▲' : '▼'} {Math.abs(Math.round(d.pace * 100))}% vs your usual pace</span>}
        {d.buyers > 0 && <span className="rounded-full bg-paper px-3 py-1 text-sm font-bold text-ink2">{Math.round(d.repeatShare * 100)}% of buyers bought 2+</span>}
      </div>
      {d.prompts?.length > 0 && <div className="space-y-2">{d.prompts.map((p: any, i: number) => (
        <p key={i} className={`rounded-xl p-3 text-[15px] font-semibold ${p.tone === 'go' ? 'bg-[#e3f1e8] text-good' : p.tone === 'warn' ? 'bg-[#fbefcf] text-[#7a5600]' : 'bg-white border border-line text-ink2'}`}>{p.text}</p>))}</div>}
      {t.under > 0 && <p className="rounded-xl bg-[#fbefcf] p-3 text-[15px] font-semibold text-[#7a5600]">{t.under} sale{t.under === 1 ? '' : 's'} went under {d.costing?.exactShare > 0.3 ? 'their own item’s break-even' : `break-even (${gbp(s.breakEven)} an item)`}. They’re highlighted below: raise the starting price on lots like these.</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-2xl border border-line bg-white p-5">
          <h2 className="mb-3 text-lg font-extrabold">Sales as they come in</h2>
          {d.feed.length === 0 ? <p className="text-ink2">{practice ? 'Press “+ Pretend sale” or “Auto sales”.' : 'Waiting for the first sale…'}</p> : (
            <div className="overflow-x-auto"><table className="t"><thead><tr><th>Time</th><th>Buyer</th><th>What</th><th className="r">Price</th><th className="r">Fees</th><th className="r">Stock</th><th className="r">Profit</th></tr></thead><tbody>
              {d.feed.map((r: any) => <tr key={r.id} className={!r.live ? 'opacity-40 line-through' : r.under ? 'bg-[#fdf6e0]' : ''}>
                <td className="tabular-nums">{time(r.at)}</td><td>{r.buyer || '—'}</td><td className="max-w-[220px] truncate">{r.title || '—'}{r.items > 1 ? ` ×${r.items}` : ''}</td>
                <td className="r">{gbp(r.gross)}</td><td className="r text-ink2">{gbp(-r.fees)}</td><td className="r text-ink2" title={r.costedBy}>{gbp(-r.cost)}</td><td className={`r font-bold ${r.profit < 0 ? 'text-red' : 'text-good'}`}>{gbp(r.profit)}</td></tr>)}
            </tbody></table></div>)}
        </section>
        <div className="space-y-5">
        <BannerControls o={d.overlay} />
        <section className="space-y-3 rounded-2xl border border-line bg-white p-5 text-[14px]">
          <h2 className="text-lg font-extrabold">Breakdown</h2>
          <div className="flex justify-between"><span>Sales</span><b>{gbp(t.gross)}</b></div>
          <div className="flex justify-between"><span>TikTok fees ({s.feePct}%)</span><span>{gbp(-t.fees)}</span></div>
          <div className="flex justify-between"><span>Stock{d.costing?.exactShare >= 0.99 ? ' (per item)' : s.cpu ? ` (default ${gbp(s.cpu)})` : ''}</span><span>{gbp(-t.cost)}</span></div>
          <div className="flex justify-between border-t border-line pt-2 text-base"><b>Profit</b><b className={t.profit < 0 ? 'text-red' : 'text-good'}>{gbp(t.profit)}</b></div>
          {d.costing && <div className={`rounded-lg p-2 text-[13px] ${d.costing.exactShare >= 0.8 || !d.costing.total ? 'bg-paper text-ink2' : 'bg-[#fbefcf] text-[#7a5600]'}`}>
            <b>{Math.round(d.costing.exactShare * 100)}% of items costed exactly</b>{d.costing.bySource.length > 0 && <> ({d.costing.bySource.map((b: any) => `${b.items} by ${b.source}`).join(', ')})</>}.{d.costing.missing > 0 && <> {d.costing.missing} have no cost: add lot ranges or item costs.</>}
          </div>}
          <div className="border-t border-line pt-2">
            <div className="text-[13px] font-bold">Lot ranges for this live</div>
            {d.lots?.length > 0 && <ul className="mt-1 space-y-1 text-[13px]">{d.lots.map((l: any) => <li key={l.id} className="flex justify-between gap-2"><span>Lots {l.from}–{l.to} {l.label && <span className="text-ink2">· {l.label}</span>}</span><span>{gbp(l.cost)} <form action={deleteLots.bind(null, l.id)} className="inline"><button className="text-taupe">×</button></form></span></li>)}</ul>}
            <form action={addLots} className="mt-2 flex gap-2"><input name="lots" placeholder="151-300 9.00 Tommy polos" className="min-w-0 flex-1 text-[13px]" /><button className="rounded-lg bg-ink px-3 text-[13px] font-bold text-white">Add</button></form>
          </div>
          <div className="pt-2 text-[13px] text-ink2">Last 15 min: {t.last15Items} items. {t.cancelled > 0 ? `${t.cancelled} cancelled or unpaid (not counted).` : ''} Fees are estimated until TikTok settles; postage nets out because buyers pay it.</div>
        </section>
        </div>
      </div>
    </div>
  );
}
