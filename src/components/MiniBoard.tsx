'use client';
import { useEffect, useState } from 'react';
import { logEvent } from '@/lib/liveActions';
import { BannerControls } from './BannerControls';

const gbp = (p: number, dp = false) => (p < 0 ? '−' : '') + '£' + (Math.abs(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: dp ? 2 : 0, maximumFractionDigits: dp ? 2 : 0 });

/** Compact live scoreboard: for a floating pop-out window or a second phone/tablet beside the stream. */
export function MiniBoard({ initial }: { initial: any }) {
  const [d, setD] = useState<any>(initial);
  const [tapped, setTapped] = useState('');
  useEffect(() => {
    const tick = async () => { try { const r = await fetch('/api/live', { cache: 'no-store' }); if (r.ok) setD(await r.json()); } catch {} };
    const t = setInterval(tick, 4000);
    return () => clearInterval(t);
  }, []);
  const tap = async (k: string) => { await logEvent(k); setTapped(k); setTimeout(() => setTapped(''), 1500); };

  if (!d?.session) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-ink p-6 text-center text-white">
      <div className="h-3 w-3 animate-pulse rounded-full bg-white/50" />
      <div className="text-lg font-extrabold">Waiting for your live</div>
      <div className="w-full max-w-[320px] text-left"><BannerControls o={d?.overlay} dark /></div>
      <div className="max-w-[260px] text-sm text-white/70">{d?.connected === false ? 'TikTok Shop isn’t connected yet. Connect it on the Live profit page.' : 'This starts by itself on the first order from your LIVE. Leave it open.'}</div>
    </div>
  );
  const t = d.totals, s = d.session, prompt = d.prompts?.[0];
  const marginTone = t.margin >= 0.5 ? 'text-[#7ee0a1]' : t.margin >= 0.3 ? 'text-[#f5d36b]' : 'text-[#ff8a80]';
  return (
    <div className="flex min-h-screen flex-col gap-3 bg-ink p-4 text-white">
      <div className="flex items-center gap-2 text-[13px] font-bold">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e0352b] px-2 py-0.5"><span className="h-2 w-2 animate-pulse rounded-full bg-white" />{s.practice ? 'PRACTICE' : 'LIVE'}</span>
        <span className="truncate text-white/80">{s.title}</span><span className="ml-auto text-white/60">{t.minutes}m</span>
      </div>
      <div>
        <div className="text-[12px] font-semibold uppercase tracking-wide text-white/60">Profit</div>
        <div className="text-6xl font-extrabold leading-none tabular-nums">{gbp(t.profit)}</div>
        <div className="mt-1 text-sm text-white/70">{gbp(t.perHour)} an hour</div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-white/10 p-2"><div className="text-[11px] text-white/60">Sales</div><div className="text-lg font-extrabold tabular-nums">{gbp(t.gross)}</div></div>
        <div className="rounded-xl bg-white/10 p-2"><div className="text-[11px] text-white/60">Items</div><div className="text-lg font-extrabold tabular-nums">{t.items}</div></div>
        <div className="rounded-xl bg-white/10 p-2"><div className="text-[11px] text-white/60">Margin</div><div className={`text-lg font-extrabold tabular-nums ${marginTone}`}>{Math.round(t.margin * 100)}%</div></div>
      </div>
      <div className="rounded-xl bg-white/10 p-2 text-center text-sm">Avg <b className={t.avgItem && t.avgItem < s.breakEven ? 'text-[#ff8a80]' : ''}>{gbp(t.avgItem, true)}</b> · {d.costing?.exactShare > 0.3 ? `${Math.round(d.costing.exactShare * 100)}% costed exactly` : `break-even ${gbp(s.breakEven, true)}`}{t.last15Avg ? <> · last 15m <b>{gbp(t.last15Avg, true)}</b></> : null}</div>
      {prompt && <div className={`rounded-xl p-3 text-[14px] font-semibold ${prompt.tone === 'go' ? 'bg-[#1f6b3a]' : prompt.tone === 'warn' ? 'bg-[#8a6200]' : 'bg-white/10'}`}>{prompt.text}</div>}
      <div className="grid grid-cols-3 gap-2">
        {[['giveaway', 'Giveaway'], ['bundle', 'Bundle'], ['flash', 'Flash']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => tap(k)} className={`min-h-[44px] rounded-xl text-sm font-extrabold ${tapped === k ? 'bg-[#7ee0a1] text-ink' : k === 'giveaway' ? 'bg-[#c9a227] text-ink' : 'bg-white text-ink'}`}>{tapped === k ? 'Logged ✓' : l}</button>))}
      </div>
      <BannerControls o={d.overlay} dark />
      <ul className="space-y-1 text-[13px]">{d.feed.filter((r: any) => r.live).slice(0, 4).map((r: any) => (
        <li key={r.id} className="flex justify-between gap-2 border-t border-white/10 pt-1"><span className="truncate text-white/80">{r.buyer || 'Buyer'} · {r.title || 'item'}</span><span className={`font-bold tabular-nums ${r.profit < 0 ? 'text-[#ff8a80]' : 'text-[#7ee0a1]'}`}>{gbp(r.gross, true)}</span></li>))}</ul>
    </div>
  );
}
