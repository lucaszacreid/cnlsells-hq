'use client';
import { useEffect, useRef, useState } from 'react';

/** Compact banner that sits on the live video (TikTok LIVE Studio / OBS browser source, 1080×1920, transparent).
 *  Brand + type of top + size run, with next up, goal bar, flash deal, sudden death and quick thank-yous. Public handles only. */
type Ev = { id: string; buyer: string; kind: 'win' | 'buy'; lot: number | null; total: number };
const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function demoState(i: number) {
  const now = Date.now(), phase = Math.floor(i / 4) % 3;
  return {
    brand: { id: phase, name: ['Tommy Hilfiger', 'Ralph Lauren', 'Lacoste'][phase], logo: null },
    itemLabel: ['Polo shirts', 'Quarter zips', 'T-shirts'][phase], sizeRun: [['S', 'M', 'L', 'XL'], ['M', 'L', 'XL', 'XXL'], ['XS', 'S', 'M']][phase],
    nextUp: ['Ralph Lauren quarter zips', 'Lacoste tees', 'Tommy polos'][phase], mode: i % 10 >= 7 ? 'sudden' : 'regular',
    goal: { target: 20, now: Math.min(20, (i * 2) % 24), label: 'Giveaway unlocks' },
    flash: i % 12 >= 6 ? { until: new Date(now + (90 - (i % 6) * 10) * 1000).toISOString(), label: '2 for £25' } : null,
    countdownUntil: null, popupsOn: true,
  };
}
const DEMO_EV: Ev[] = [{ id: 'a', buyer: 'jess_finds', kind: 'win', lot: 214, total: 1 }, { id: 'b', buyer: 'mikeyb_', kind: 'buy', lot: null, total: 3 }, { id: 'c', buyer: 'cozy.closet', kind: 'win', lot: 215, total: 2 }];

export function StreamStrip({ token, demo, pos, brandName }: { token: string; demo: boolean; pos: 'top' | 'mid' | 'bottom'; brandName: string }) {
  const [st, setSt] = useState<any>(null);
  const [now, setNow] = useState(Date.now());
  const [toast, setToast] = useState<{ k: string; text: string; win: boolean } | null>(null);
  const [goalHit, setGoalHit] = useState(false);
  const since = useRef(new Date(Date.now() - 15e3).toISOString()), seen = useRef(new Set<string>()), queue = useRef<{ k: string; text: string; win: boolean }[]>([]);
  const lastGoal = useRef(0);

  useEffect(() => {
    let i = 0, stop = false;
    const tick = async () => {
      if (demo) { setSt(demoState(i)); if (i % 2 === 0) { const e = DEMO_EV[(i / 2) % 3]; queue.current.push({ k: e.id + i, text: e.kind === 'win' ? `@${e.buyer} won Lot ${e.lot}! 🎉` : `Thanks @${e.buyer}!${e.total >= 3 ? ` ${e.total} today 🔥` : ''}`, win: e.kind === 'win' }); } i++; return; }
      try {
        const r = await fetch(`/api/overlay/${token}?since=${encodeURIComponent(since.current)}`, { cache: 'no-store' }); if (!r.ok) return;
        const j = await r.json(); if (stop) return;
        setSt(j.state);
        if (j.state.popupsOn) for (const e of j.events as Ev[]) {
          if (seen.current.has(e.id)) continue; seen.current.add(e.id);
          if (queue.current.length < 6) queue.current.push({ k: e.id, text: e.kind === 'win' ? `@${e.buyer} won Lot ${e.lot}! 🎉` : `Thanks @${e.buyer}!${e.total >= 3 ? ` ${e.total} today 🔥` : ''}`, win: e.kind === 'win' });
        }
        if (j.events.length) since.current = j.events[j.events.length - 1].at;
      } catch {}
    };
    tick(); const t = setInterval(tick, demo ? 2500 : 3000), c = setInterval(() => setNow(Date.now()), 500);
    return () => { stop = true; clearInterval(t); clearInterval(c); };
  }, [token, demo]);

  useEffect(() => { // one thank-you at a time
    if (toast || !queue.current.length) return;
    setToast(queue.current.shift()!); const h = setTimeout(() => setToast(null), 3200); return () => clearTimeout(h);
  }, [toast, now]);

  useEffect(() => { // goal reached celebration
    if (!st?.goal) { lastGoal.current = 0; return; }
    const hit = st.goal.now >= st.goal.target;
    if (hit && lastGoal.current < st.goal.target) { setGoalHit(true); setTimeout(() => setGoalHit(false), 7000); }
    lastGoal.current = st.goal.now;
  }, [st?.goal?.now, st?.goal?.target]);

  if (!st) return null;
  const has = st.brand || st.sizeRun?.length || st.itemLabel;
  const flashLeft = st.flash ? new Date(st.flash.until).getTime() - now : 0;
  const gw = st.countdownUntil ? new Date(st.countdownUntil).getTime() - now : null;
  const pct = st.goal ? Math.min(100, (st.goal.now / st.goal.target) * 100) : 0;
  const top = pos === 'top' ? '12vh' : pos === 'mid' ? '44vh' : '58vh';
  const key = `${st.brand?.id ?? 'x'}|${st.itemLabel}|${(st.sizeRun || []).join()}`;

  return (
    <div className="ss" style={{ top }}>
      <style>{`
        html,body{background:transparent!important;margin:0;overflow:hidden}
        .ss{position:fixed;left:4vw;right:4vw;font-family:Inter,system-ui,sans-serif;color:#fff;display:flex;flex-direction:column;gap:1.6vw}
        .ss-card{display:flex;align-items:center;gap:3vw;padding:2.4vw 3vw;border-radius:3.4vw;background:linear-gradient(135deg,rgba(18,14,8,.88),rgba(40,30,10,.82));border:.35vw solid rgba(216,178,58,.85);box-shadow:0 1.5vw 5vw rgba(0,0,0,.45);animation:ssin .6s cubic-bezier(.2,1.2,.3,1) both;overflow:hidden;position:relative}
        .ss-card::after{content:'';position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.14) 50%,transparent 70%);transform:translateX(-100%);animation:ssshine 4.5s 1s infinite}
        .ss-logo{flex:none;height:13vw;min-width:13vw;max-width:30vw;border-radius:2.2vw;background:#fff;display:grid;place-items:center;padding:1.2vw}
        .ss-logo img{max-height:100%;max-width:100%;object-fit:contain}
        .ss-name{font-weight:900;font-size:5.6vw;line-height:1.02;letter-spacing:-.01em;text-transform:uppercase}
        .ss-type{font-weight:700;font-size:3.6vw;color:#f4d774;margin-top:.4vw}
        .ss-sizes{display:flex;flex-wrap:wrap;gap:1.3vw;margin-top:1.4vw}
        .ss-sizes span{min-width:7.6vw;text-align:center;padding:.6vw 1.6vw;border-radius:1.6vw;background:#d8b23a;color:#17130a;font-weight:900;font-size:3.9vw;animation:sspop .45s cubic-bezier(.2,1.6,.4,1) both}
        .ss-row{display:flex;flex-wrap:wrap;gap:1.6vw}
        .ss-pill{display:flex;align-items:center;gap:1.4vw;padding:1.3vw 2.6vw;border-radius:99vw;background:rgba(10,8,5,.78);font-weight:800;font-size:3.3vw;animation:ssin .5s ease-out both}
        .ss-dot{width:2vw;height:2vw;border-radius:50%;background:#69f0ae;animation:sspulse 1.4s infinite}
        .ss-flash{background:#e0352b;animation:ssin .5s ease-out both,ssthrob 1s infinite}
        .ss-sd{background:#e0352b}
        .ss-goal{padding:1.6vw 2.6vw;border-radius:2.6vw;background:rgba(10,8,5,.78);animation:ssin .5s ease-out both}
        .ss-goal .t{display:flex;justify-content:space-between;font-weight:800;font-size:3.2vw}
        .ss-bar{height:2.6vw;border-radius:2vw;background:rgba(255,255,255,.15);margin-top:1vw;overflow:hidden}
        .ss-bar i{display:block;height:100%;border-radius:2vw;background:linear-gradient(90deg,#d8b23a,#ffe57f,#d8b23a);background-size:200% 100%;animation:ssflow 2s linear infinite;transition:width .8s cubic-bezier(.2,1,.3,1)}
        .ss-hit{background:linear-gradient(90deg,#1f6b3a,#2e9d57)}
        .ss-toast{align-self:flex-start;padding:1.6vw 3vw;border-radius:2.4vw;background:#fff;color:#17130a;font-weight:900;font-size:3.8vw;animation:ssslide .4s cubic-bezier(.2,1.3,.3,1) both}
        .ss-toast.win{background:#d8b23a}
        @keyframes ssin{from{opacity:0;transform:translateY(3vw) scale(.97)}to{opacity:1;transform:none}}
        @keyframes sspop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
        @keyframes ssslide{from{opacity:0;transform:translateX(-8vw)}to{opacity:1;transform:none}}
        @keyframes ssshine{0%{transform:translateX(-100%)}30%,100%{transform:translateX(100%)}}
        @keyframes sspulse{50%{opacity:.3}}
        @keyframes ssthrob{50%{transform:scale(1.04)}}
        @keyframes ssflow{to{background-position:-200% 0}}
        @media (prefers-reduced-motion:reduce){.ss *{animation:none!important;transition:none!important}}
      `}</style>

      {has ? <div className="ss-card" key={key}>
        {st.brand && (st.brand.logo ? <div className="ss-logo"><img src={st.brand.logo} alt={st.brand.name} /></div> : null)}
        <div style={{ minWidth: 0 }}>
          <div className="ss-name">{st.brand?.name || brandName}</div>
          {st.itemLabel && <div className="ss-type">{st.itemLabel}</div>}
          {st.sizeRun?.length > 0 && <div className="ss-sizes">{st.sizeRun.map((z: string, i: number) => <span key={z} style={{ animationDelay: `${0.15 + i * 0.07}s` }}>{z}</span>)}</div>}
        </div>
      </div> : null}

      <div className="ss-row">
        {st.mode === 'sudden' && <div className="ss-pill ss-sd">⚡ SUDDEN DEATH: highest bid at 0 wins</div>}
        {st.flash && flashLeft > 0 && <div className="ss-pill ss-flash">⚡ {st.flash.label} · {fmt(flashLeft)}</div>}
        {gw != null && gw > -60e3 && <div className="ss-pill">🎁 {gw > 0 ? `Giveaway in ${fmt(gw)}` : 'Giveaway now!'}</div>}
        {st.nextUp && <div className="ss-pill"><span className="ss-dot" />Next up: {st.nextUp}</div>}
      </div>

      {st.goal && <div className={`ss-goal ${goalHit ? 'ss-hit' : ''}`}>
        <div className="t"><span>{goalHit || st.goal.now >= st.goal.target ? `🎉 ${st.goal.label}!` : `${st.goal.label}`}</span><span>{Math.min(st.goal.now, st.goal.target)}/{st.goal.target}</span></div>
        <div className="ss-bar"><i style={{ width: `${pct}%` }} /></div>
      </div>}

      {toast && <div key={toast.k} className={`ss-toast ${toast.win ? 'win' : ''}`}>{toast.text}</div>}
    </div>
  );
}
