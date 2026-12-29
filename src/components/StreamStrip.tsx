'use client';
import { useEffect, useRef, useState } from 'react';
import { GarmentIcon, garmentOf } from './GarmentIcon';

/** Slim banner that sits on the live video (TikTok LIVE Studio Link source / OBS Browser source, 1080×1920, transparent).
 *  One strip: brand logo + name, type of top, size run. Plus a "won it, thank you" pop-up per auction win. Public handles only. */
type Ev = { id: string; buyer: string; kind: 'win' | 'buy'; lot: number | null; total: number };
type Pop = { k: string; who: string; what: string };

function demoState(i: number) {
  const p = Math.floor(i / 5) % 3;
  return { brand: { id: p, name: ['Tommy Hilfiger', 'Ralph Lauren', 'Lacoste'][p], logo: null }, itemLabel: ['Polo shirts', 'Quarter zips', 'Hoodies'][p], rrp: ['65', '120', '55'][p],
    sizeRun: [['S', 'M', 'L', 'XL'], ['M', 'L', 'XL', 'XXL'], ['XS', 'S', 'M']][p], mode: i % 10 >= 7 ? 'sudden' : 'regular', popupsOn: true, tipsOn: true, logoMono: true, shopLogo: null,
    tips: { custom: "Want it? Tap Custom, type the most you'd pay and lock it in before the timer runs out.", sudden: 'SUDDEN DEATH: no extra time. Highest bid when the timer hits 0 wins.' } };
}
const DEMO: Ev[] = [{ id: 'a', buyer: 'jess_finds', kind: 'win', lot: 214, total: 1 }, { id: 'b', buyer: 'mikeyb_', kind: 'win', lot: 215, total: 3 }, { id: 'c', buyer: 'cozy.closet', kind: 'buy', lot: null, total: 1 }];
const pop = (e: Ev, k: string): Pop => ({ k, who: `@${e.buyer}`, what: e.lot != null ? `won Lot ${e.lot}${e.total >= 3 ? ` · ${e.total} tonight` : ''}` : `won${e.total >= 3 ? ` · ${e.total} tonight` : ''}` });

export function StreamStrip({ token, demo, pos, brandName }: { token: string; demo: boolean; pos: 'top' | 'mid' | 'bottom'; brandName: string }) {
  const [st, setSt] = useState<any>(null);
  const [cur, setCur] = useState<Pop | null>(null);
  const [tick, setTick] = useState(0);
  const [tip, setTip] = useState<null | 'custom' | 'sudden'>(null);
  const nextTip = useRef(Date.now() + 40e3), lastMode = useRef<string | null>(null), tipN = useRef(0);
  const since = useRef<string | null>(null), seen = useRef(new Set<string>()), queue = useRef<Pop[]>([]);

  useEffect(() => {
    let i = 0, stop = false;
    const poll = async () => {
      if (demo) { setSt(demoState(i)); if (i % 6 === 3) queue.current.push(pop(DEMO[((i - 3) / 6) % 3], 'd' + i)); i++; return; }
      try {
        const r = await fetch(`/api/overlay/${token}?t=${Date.now()}${since.current ? `&since=${encodeURIComponent(since.current)}` : ''}`, { cache: 'no-store' }); if (!r.ok) return;
        const j = await r.json(); if (stop) return;
        if (!since.current) since.current = new Date(Date.parse(j.now) - 20e3).toISOString(); // server clock, not the Mac's
        setSt(j.state);
        if (j.state.popupsOn) for (const e of j.events as Ev[]) { if (!seen.current.has(e.id) && queue.current.length < 5) { seen.current.add(e.id); queue.current.push(pop(e, e.id)); } }
        if (j.events.length) since.current = j.events[j.events.length - 1].at;
      } catch {}
    };
    poll(); const t = setInterval(poll, demo ? 2600 : 3000), c = setInterval(() => setTick(x => x + 1), 400);
    return () => { stop = true; clearInterval(t); clearInterval(c); };
  }, [token, demo]);

  useEffect(() => { // one pop-up at a time, a few seconds each
    if (cur || !queue.current.length) return;
    setCur(queue.current.shift()!);
  }, [cur, tick]);
  useEffect(() => { // hide each pop-up after a few seconds (own effect so the ticking clock can't cancel it)
    if (!cur) return;
    const h = setTimeout(() => setCur(null), 3600); return () => clearTimeout(h);
  }, [cur]);

  useEffect(() => { // occasional custom-bid reminder; sudden death explained the moment it switches on
    if (!st) return;
    if (lastMode.current && lastMode.current !== st.mode && st.mode === 'sudden' && st.tipsOn) { setTip('sudden'); nextTip.current = Date.now() + (demo ? 20e3 : 150e3); }
    lastMode.current = st.mode;
    if (st.tipsOn && !tip && !cur && Date.now() >= nextTip.current) {
      tipN.current++; setTip(st.mode === 'sudden' && tipN.current % 2 === 0 ? 'sudden' : 'custom');
      nextTip.current = Date.now() + (demo ? 25e3 : 150e3);
    }
    if (!st.tipsOn && tip) setTip(null);
  }, [tick, st, cur, tip, demo]);
  useEffect(() => { if (!tip) return; const h = setTimeout(() => setTip(null), 9000); return () => clearTimeout(h); }, [tip]);

  if (!st) return null;
  const has = st.brand || st.sizeRun?.length || st.itemLabel || st.rrp;
  const rrpTxt = st.rrp ? `RRP £${Number(st.rrp) % 1 ? Number(st.rrp).toFixed(2) : Number(st.rrp)}` : '';
  const sudden = st.mode === 'sudden';
  const top = pos === 'top' ? '12vh' : pos === 'mid' ? '46vh' : '62vh';
  const key = `${st.brand?.id ?? 'x'}|${st.itemLabel}|${st.rrp}|${(st.sizeRun || []).join()}`;

  return (
    <div className="sb" style={{ top }}>
      <style>{`
        html,body{background:transparent!important;margin:0;overflow:hidden}
        .sb{position:fixed;left:3.5vw;right:3.5vw;font-family:Inter,system-ui,sans-serif;color:#fff}
        .sb-bar{position:relative;display:flex;align-items:center;gap:2.4vw;padding:1.6vw 2.2vw;border-radius:2.6vw;background:rgba(16,12,6,.86);border:.3vw solid #d8b23a;box-shadow:0 1vw 3.5vw rgba(0,0,0,.4);animation:sbin .55s cubic-bezier(.2,1.25,.3,1) both;overflow:hidden}
        .sb-bar.sd{border-color:#e0352b}
        .sb-bar::after{content:'';position:absolute;inset:0;background:linear-gradient(100deg,transparent 35%,rgba(255,255,255,.12) 50%,transparent 65%);transform:translateX(-100%);animation:sbshine 5s 1.2s infinite;pointer-events:none}
        .sb-logo{flex:none;position:relative;width:13vw;height:9vw;border-radius:1.6vw;background:#fff;overflow:hidden;box-sizing:border-box}
        .sb-logo img{position:absolute;inset:.9vw;width:calc(100% - 1.8vw);height:calc(100% - 1.8vw);object-fit:contain;object-position:center;display:block}
        .sb-logo.mono{background:rgba(255,255,255,.08)}
        .sb-logo.mono img{filter:brightness(0) invert(1)}
        .sb-logo.shop{width:24vw;height:10.5vw}
        .sb-tip{margin-top:1.8vw;display:flex;align-items:center;gap:2.2vw;padding:1.6vw 2.2vw;border-radius:2.4vw;background:rgba(255,255,255,.96);color:#17130a;box-shadow:0 1vw 3vw rgba(0,0,0,.35);animation:sbslide .45s cubic-bezier(.2,1.3,.3,1) both}
        .sb-tip.sd{background:#e0352b;color:#fff}
        .sb-tip p{margin:0;font-weight:800;font-size:3.1vw;line-height:1.2}
        .sb-btns{flex:none;display:flex;gap:1vw;position:relative}
        .sb-btns span{padding:1vw 2vw;border-radius:1.6vw;font-weight:900;font-size:2.7vw;white-space:nowrap}
        .sb-btns .c{background:#ececec;color:#17130a;outline:.45vw solid #ff2d55;outline-offset:.2vw;animation:sbthrob 1.1s ease-in-out infinite}
        .sb-btns .b{background:#ff2d55;color:#fff;opacity:.55}
        @keyframes sbthrob{50%{transform:scale(1.08)}}
        .sb-txt{min-width:0;flex:1}
        .sb-name{font-weight:900;font-size:4vw;line-height:1.05;text-transform:uppercase;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
        .sb-type{font-weight:700;font-size:2.9vw;line-height:1.15;color:#f4d774;margin-top:.3vw}
        .sb-icon{flex:none;width:8.5vw;height:8.5vw;color:#f4d774;animation:sbpop .5s .1s cubic-bezier(.2,1.6,.4,1) both}
        .sb-rrp{color:#fff;font-weight:800}
        .sb-sizes{flex:none;display:grid;grid-template-columns:repeat(2,auto);gap:.9vw;justify-content:end}
        .sb-sizes.one{grid-template-columns:auto}
        .sb-sizes.wide{grid-template-columns:repeat(3,auto)}
        .sb-sizes span{min-width:6vw;text-align:center;padding:.4vw 1.1vw;border-radius:1.2vw;background:#d8b23a;color:#17130a;font-weight:900;font-size:3.3vw;animation:sbpop .4s cubic-bezier(.2,1.6,.4,1) both}
        .sb-tag{position:absolute;z-index:2;right:2.6vw;bottom:calc(100% - .3vw);padding:.5vw 1.6vw;border-radius:1.2vw 1.2vw 0 0;background:#e0352b;font-weight:900;font-size:2.6vw;letter-spacing:.02em}
        .sb-pop{margin-top:1.8vw;display:inline-flex;align-items:center;gap:1.6vw;padding:1.4vw 2.6vw 1.4vw 1.8vw;border-radius:2.4vw;background:#d8b23a;color:#17130a;box-shadow:0 1vw 3vw rgba(0,0,0,.35);animation:sbslide .45s cubic-bezier(.2,1.3,.3,1) both}
        .sb-pop .e{font-size:5vw;line-height:1;animation:sbwig .9s ease-in-out 2}
        .sb-pop b{font-weight:900;font-size:3.6vw}
        .sb-pop span{display:block;font-weight:700;font-size:2.8vw;opacity:.85}
        @keyframes sbin{from{opacity:0;transform:translateY(-2.5vw)}to{opacity:1;transform:none}}
        @keyframes sbpop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
        @keyframes sbslide{from{opacity:0;transform:translateX(-6vw) scale(.95)}to{opacity:1;transform:none}}
        @keyframes sbshine{0%{transform:translateX(-100%)}25%,100%{transform:translateX(100%)}}
        @keyframes sbwig{25%{transform:rotate(-14deg)}75%{transform:rotate(14deg)}}
        @media (prefers-reduced-motion:reduce){.sb *{animation:none!important}}
      `}</style>

      {has ? <div style={{ position: 'relative' }}>{sudden && <div className="sb-tag">⚡ SUDDEN DEATH</div>}<div className={`sb-bar ${sudden ? 'sd' : ''}`} key={key}>
        {st.brand?.logo && <div className={`sb-logo ${st.logoMono ? 'mono' : ''}`}><img src={st.brand.logo} alt={st.brand.name} /></div>}
        {!st.brand && st.shopLogo && <div className="sb-logo mono shop"><img src={st.shopLogo} alt={brandName} /></div>}
        <div className="sb-txt">
          {(st.brand || !st.shopLogo) && <div className="sb-name">{st.brand?.name || brandName}</div>}
          {(st.itemLabel || rrpTxt) && <div className="sb-type">{st.itemLabel}{st.itemLabel && rrpTxt ? ' · ' : ''}{rrpTxt && <span className="sb-rrp">{rrpTxt}</span>}</div>}
        </div>
        {garmentOf(st.itemLabel) && <GarmentIcon kind={garmentOf(st.itemLabel)!} className="sb-icon" />}
        {st.sizeRun?.length > 0 && <div className={`sb-sizes ${st.sizeRun.length === 1 ? 'one' : st.sizeRun.length > 4 ? 'wide' : ''}`}>{st.sizeRun.map((z: string, i: number) => <span key={z} style={{ animationDelay: `${0.12 + i * 0.06}s` }}>{z}</span>)}</div>}
      </div></div> : null}

      {!cur && tip === 'custom' && <div className="sb-tip"><div className="sb-btns"><span className="c">Custom</span><span className="b">Bid</span></div><p>{st.tips?.custom || "Tap Custom, type the most you'd pay and lock it in before the timer runs out."}</p></div>}
      {!cur && tip === 'sudden' && <div className="sb-tip sd"><p>⚡ {(st.tips?.sudden || 'SUDDEN DEATH: no extra time. Highest bid when the timer hits 0 wins.').replace(/^\s*⚡?\s*/, '')}{/custom/i.test(st.tips?.sudden || '') ? '' : ' Use Custom to get your max in early.'}</p></div>}
      {cur && <div key={cur.k} className="sb-pop"><div className="e">🎉</div><div><b>{cur.who} {cur.what}!</b><span>Thank you for bidding 💛</span></div></div>}
    </div>
  );
}
