'use client';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { CITIES } from '@/lib/geo/cities';
import { importAreas } from '@/lib/customerMapActions';

type D = { pc: string; lat: number; lon: number; t: string; o: number; i: number; s: number; f: string };
type City = { n: string; lat: number; lon: number; done: boolean; o: number; near: number };

const HQ = { lat: 55.855, lng: -4.31 };
const STOPS = ['#3a0f5e', '#7b1fa2', '#d81b60', '#ff5722', '#ffab00', '#ffe57f', '#fffde7'];
const hex2 = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const ramp = (t: number) => {
  const x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
  const a = hex2(STOPS[i]), b = hex2(STOPS[i + 1]);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',')})`;
};
const km = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const gbp = (n: number) => '£' + Math.round(n).toLocaleString('en-GB');
const num = (n: number) => Math.round(n).toLocaleString('en-GB');
const fmtD = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function useCount(target: number, ms = 1400) {
  const [v, setV] = useState(0);
  const cur = useRef(0);
  useEffect(() => {
    if (ms === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) { cur.current = target; setV(target); return; }
    let raf = 0; const t0 = performance.now(), from = cur.current;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / ms); cur.current = from + (target - from) * (1 - (1 - k) ** 3); setV(cur.current); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function CustomerGlobe({ districts: initial, until, note, liveCount }: { districts: D[]; until: string | null; note: string; liveCount: number }) {
  const box = useRef<HTMLDivElement>(null);
  const G = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [districts, setDistricts] = useState<D[]>(initial);
  const [day, setDay] = useState<number | null>(null); // replay position
  const [playing, setPlaying] = useState(false);
  const [touring, setTouring] = useState(true);
  const [card, setCard] = useState<{ h: string; p: string; rows?: [string, string][] } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'done' | 'todo'>('all');
  const [labels, setLabels] = useState(true);
  useEffect(() => setDistricts(initial), [initial]);
  const [state, formAction, pending] = useActionState(importAreas, {} as { ok?: string; error?: string });

  const days = useMemo(() => {
    if (!districts.length) return [] as string[];
    const first = districts.reduce((a, d) => (d.f < a ? d.f : a), '9999'), out: string[] = [];
    const end = new Date(); end.setHours(12);
    for (let d = new Date(first + 'T12:00:00'); d <= end; d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10));
    return out;
  }, [districts]);
  const shown = useMemo(() => (day == null ? districts : districts.filter(d => d.f <= days[day])), [districts, day, days]);

  const cities: City[] = useMemo(() => CITIES.map(([n, lat, lon]) => {
    const near = shown.filter(d => km(lat, lon, d.lat, d.lon) < 7);
    return { n, lat, lon, done: near.length > 0, o: near.reduce((a, d) => a + d.o, 0), near: near.length };
  }), [shown]);
  const towns = useMemo(() => {
    const m = new Map<string, { t: string; o: number; s: number; lat: number; lon: number; best: number }>();
    for (const d of shown) { const x = m.get(d.t) ?? { t: d.t, o: 0, s: 0, lat: d.lat, lon: d.lon, best: 0 }; x.o += d.o; x.s += d.s; if (d.o > x.best) { x.best = d.o; x.lat = d.lat; x.lon = d.lon; } m.set(d.t, x); }
    return [...m.values()].sort((a, b) => b.o - a.o);
  }, [shown]);
  const totals = useMemo(() => ({ o: shown.reduce((a, d) => a + d.o, 0), s: shown.reduce((a, d) => a + d.s, 0), d: shown.length, t: towns.length }), [shown, towns]);
  const done = cities.filter(c => c.done).length;
  const ms = playing ? 0 : 1400;
  const cO = useCount(totals.o, ms), cS = useCount(totals.s, ms), cD = useCount(totals.d, ms), cC = useCount(done, ms);

  // build the globe once
  useEffect(() => {
    let dead = false, ro: ResizeObserver | null = null;
    (async () => {
      const [{ default: Globe }, land] = await Promise.all([import('globe.gl'), fetch('/geo/land.json').then(r => r.json())]);
      if (dead || !box.current) return;
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const g: any = (Globe as any)({ animateIn: false })(box.current)
        .backgroundColor('rgba(0,0,0,0)')
        .showAtmosphere(true).atmosphereColor('#ff8a3d').atmosphereAltitude(0.16)
        .hexPolygonsData(land).hexPolygonResolution((f: any) => (f.properties.uk ? 5 : f.properties.e ? 4 : 3)).hexPolygonMargin((f: any) => (f.properties.uk ? 0.2 : 0.35))
        .hexPolygonColor((f: any) => (f.properties.uk ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.07)'))
        .hexBinPointLat('lat').hexBinPointLng('lon').hexBinPointWeight('o').hexBinResolution(4).hexMargin(0.12).hexBinMerge(false)
        .hexTransitionDuration(reduce ? 0 : 1400)
        .arcColor(() => ['rgba(255,255,255,.9)', 'rgba(255,171,0,.9)']).arcStroke((a: any) => a.w).arcAltitudeAutoScale(0.5)
        .arcDashLength(0.4).arcDashGap(1.6).arcDashInitialGap(() => Math.random() * 2).arcDashAnimateTime(reduce ? 0 : 2600)
        .ringLat('lat').ringLng('lon').ringColor((r: any) => (t: number) => r.gold ? `rgba(255,196,0,${1 - t})` : `rgba(255,82,82,${0.8 * (1 - t)})`)
        .ringMaxRadius((r: any) => (r.gold ? 3 : 1.3)).ringPropagationSpeed((r: any) => (r.gold ? 3 : 1.2)).ringRepeatPeriod((r: any) => (r.gold ? 700 : 1600))
        .htmlLat('lat').htmlLng('lon').htmlAltitude(0.012)
        .htmlElement((c: any) => {
          const el = document.createElement('div');
          el.className = 'cg-city' + (c.done ? ' is-done' : '');
          el.innerHTML = c.done ? `<b>✓</b><s>${esc(c.n)}</s>` : `<i></i>${esc(c.n)}`;
          el.onclick = () => { setTouring(false); flyCity(c); };
          return el;
        });
      g.globeMaterial().color.set('#120d1c');
      g.globeMaterial().emissive?.set('#0b0712');
      const size = () => g.width(box.current!.clientWidth).height(box.current!.clientHeight);
      size(); ro = new ResizeObserver(size); ro.observe(box.current);
      const ctl = g.controls(); ctl.enableDamping = true; ctl.minDistance = 103;
      g.onZoom((pov: any) => { const r = pov.altitude < 0.16 ? 5 : 4; if (g.hexBinResolution() !== r) g.hexBinResolution(r); });
      g.onHexClick((h: any) => { setTouring(false); showHex(h); });
      g.hexLabel((h: any) => { const top = [...h.points].sort((a: D, b: D) => b.o - a.o).slice(0, 3); return `<div class="cg-tip"><b>${num(h.sumWeight)} orders</b><br>${top.map((d: D) => esc(`${d.pc} ${d.t}`)).join('<br>')}</div>`; });
      g.pointOfView({ lat: 25, lng: -60, altitude: 2.8 });
      setTimeout(() => g.pointOfView({ lat: 54.4, lng: -3.6, altitude: 0.32 }, reduce ? 0 : 3000), 200);
      box.current.addEventListener('pointerdown', () => setTouring(false));
      G.current = g; setReady(true);
    })();
    return () => { dead = true; ro?.disconnect(); G.current?._destructor?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showHex = (h: any) => {
    const pts: D[] = [...h.points].sort((a: D, b: D) => b.o - a.o);
    const t = pts[0]?.t || '';
    setCard({ h: `${num(h.sumWeight)} orders around ${t}`, p: `${pts.length} postcode district${pts.length > 1 ? 's' : ''} · ${gbp(pts.reduce((a, d) => a + d.s, 0))} item sales · first order ${fmtD(pts.reduce((a, d) => (d.f < a ? d.f : a), '9999-12-31'))}`, rows: pts.slice(0, 5).map(d => [d.pc + ' ' + d.t, num(d.o)]) });
  };
  const flyCity = (c: City) => {
    G.current?.pointOfView({ lat: c.lat, lng: c.lon, altitude: 0.14 }, 1600);
    setCard(c.done ? { h: `${c.n} ✓ crossed off`, p: `${num(c.o)} orders from ${c.near} postcode district${c.near > 1 ? 's' : ''} in and around ${c.n}.` } : { h: `${c.n}: not yet`, p: `No orders within about 7 km of ${c.n} yet. One to target.` });
  };

  // layers follow the data
  useEffect(() => {
    const g = G.current; if (!g) return;
    const max = Math.max(1, ...shown.map(d => d.o));
    const top3 = [...shown].sort((a, b) => b.o - a.o).slice(0, 3).reduce((a, d) => a + d.o, 0) || 1;
    const lmax = Math.log(1 + top3);
    g.hexBinPointsData(shown)
      .hexAltitude((h: any) => 0.003 + 0.045 * Math.sqrt(Math.min(1, h.sumWeight / top3)))
      .hexTopColor((h: any) => ramp(Math.log(1 + h.sumWeight) / lmax))
      .hexSideColor((h: any) => ramp(Math.log(1 + h.sumWeight) / lmax * 0.8));
    if (day == null) g.arcsData([...shown].sort((a, b) => b.o - a.o).slice(0, 36).map(d => ({ startLat: HQ.lat, startLng: HQ.lng, endLat: d.lat, endLng: d.lon, w: 0.15 + (d.o / max) * 0.35 })));
    else g.arcsData([]);
    g.ringsData(cities.filter(c => !c.done).map(c => ({ lat: c.lat, lon: c.lon })));
    const topDone = new Set(cities.filter(c => c.done).sort((a, b) => b.o - a.o).slice(0, 10).map(c => c.n));
    g.htmlElementsData(labels ? cities.filter(c => !c.done || topDone.has(c.n)) : []);
  }, [ready, shown, cities, labels, day]);

  // guided tour of the busiest towns until someone touches the globe
  useEffect(() => {
    if (!ready || !touring || day != null || !towns.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let i = 0;
    const next = () => {
      const t = towns[i % Math.min(8, towns.length)]; i++;
      G.current?.pointOfView({ lat: t.lat, lng: t.lon, altitude: 0.2 }, 2400);
      setCard({ h: `#${((i - 1) % Math.min(8, towns.length)) + 1} ${t.t}`, p: `${num(t.o)} orders · ${gbp(t.s)} item sales` });
    };
    const first = setTimeout(next, 5200), id = setInterval(next, 6500);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [ready, touring, towns, day]);

  // replay
  useEffect(() => {
    if (!playing) return;
    G.current?.hexTransitionDuration(250);
    G.current?.pointOfView({ lat: 54.4, lng: -3.6, altitude: 0.32 }, 1200);
    const stepN = Math.max(1, Math.ceil(days.length / 70));
    const id = setInterval(() => setDay(d => { const n = (d ?? -1) + stepN; if (n >= days.length) { setPlaying(false); return days.length - 1; } return n; }), 160);
    return () => { clearInterval(id); G.current?.hexTransitionDuration(1400); };
  }, [playing, days.length]);

  // live: new synced orders fly in from Glasgow
  useEffect(() => {
    if (!ready) return;
    let since = new Date().toISOString();
    const id = setInterval(async () => {
      try {
        const r = await fetch(`/api/map?since=${encodeURIComponent(since)}`, { cache: 'no-store' }); if (!r.ok) return;
        const j = await r.json(); if (!j.orders?.length) return;
        since = j.orders[0].at;
        const g = G.current;
        for (const o of j.orders) {
          g.arcsData([...g.arcsData(), { startLat: HQ.lat, startLng: HQ.lng, endLat: o.lat, endLng: o.lon, w: 0.9 }]);
          g.ringsData([...g.ringsData(), { lat: o.lat, lon: o.lon, gold: true }]);
          setToast(`New order · ${o.pc} ${o.t}`);
          setDistricts(ds => { const ex = ds.find(d => d.pc === o.pc); return ex ? ds.map(d => (d.pc === o.pc ? { ...d, o: d.o + 1 } : d)) : [...ds, { pc: o.pc, lat: o.lat, lon: o.lon, t: o.t, o: 1, i: 1, s: 0, f: o.at.slice(0, 10) }]; });
        }
        setTimeout(() => setToast(null), 6000);
      } catch {}
    }, 20000);
    return () => clearInterval(id);
  }, [ready]);

  const list = cities.filter(c => (filter === 'all' ? true : filter === 'done' ? c.done : !c.done)).sort((a, b) => Number(b.done) - Number(a.done) || b.o - a.o);
  const btn = 'min-h-[40px] rounded-full px-4 text-[13px] font-bold transition';
  return (
    <section className="cg -mx-4 bg-[#0d0914] px-4 py-10 text-white sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
      <style>{`
        .cg-city{font:600 11px/1 Inter,system-ui,sans-serif;color:#fff;white-space:nowrap;transform:translate(-50%,-150%);cursor:pointer;display:flex;align-items:center;gap:5px;padding:4px 7px;border-radius:999px;background:rgba(13,9,20,.72);pointer-events:auto}
        .cg-city i{width:7px;height:7px;border-radius:50%;background:#ff5252;box-shadow:0 0 0 0 rgba(255,82,82,.7);animation:cgp 1.8s infinite}
        .cg-city.is-done{color:#ffd54f}.cg-city b{font-size:11px;color:#69f0ae}
        .cg-city s{text-decoration-thickness:2px;text-decoration-color:#69f0ae}
        @keyframes cgp{70%{box-shadow:0 0 0 8px rgba(255,82,82,0)}100%{box-shadow:0 0 0 0 rgba(255,82,82,0)}}
        .cg-tip{background:#1b1328;border:1px solid #3d2b55;padding:6px 10px;border-radius:8px;font:13px Inter,system-ui,sans-serif;color:#fff}
        .cg-chip{position:relative;transition:transform .15s}.cg-chip:hover{transform:translateY(-1px)}
        .cg-chip.done .nm{position:relative;color:#b9a9cf}
        .cg-chip.done .nm::after{content:'';position:absolute;left:-2px;right:-2px;top:52%;height:2px;background:#69f0ae;transform-origin:left;animation:cgx .5s ease-out both;animation-delay:var(--d)}
        @keyframes cgx{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @keyframes cgin{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
        .cg-in{animation:cgin .5s ease-out both}
        @media (prefers-reduced-motion:reduce){.cg *{animation:none!important;transition:none!important}}
      `}</style>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="display text-4xl leading-none sm:text-6xl">Where your buyers are</h2>
          <p className="mt-2 max-w-2xl text-[15px] text-white/60">Each hexagon is an area you've sold to: taller and brighter means more orders. Cities you've reached are crossed off; red pulses are big cities still to win. Drag, zoom, tap anything.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => { if (playing) setPlaying(false); else { setTouring(false); setCard(null); setDay(0); setPlaying(true); } }} className={`${btn} ${playing ? 'bg-[#ffab00] text-black' : 'bg-white/10 hover:bg-white/20'}`} disabled={!days.length}>{playing ? '■ Stop' : '▶ Replay the spread'}</button>
          <button onClick={() => { setTouring(t => !t); setDay(null); setPlaying(false); }} className={`${btn} ${touring ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20'}`}>{touring ? 'Touring…' : 'Tour top towns'}</button>
          <button onClick={() => setLabels(l => !l)} className={`${btn} bg-white/10 hover:bg-white/20`}>{labels ? 'Hide' : 'Show'} city names</button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[[num(cO), 'orders mapped'], [gbp(cS), 'item sales'], [num(cD), 'postcode districts'], [`${num(cC)}/${CITIES.length}`, 'cities crossed off']].map(([v, l], i) => (
          <div key={l} className="cg-in rounded-2xl bg-white/[.06] p-4" style={{ animationDelay: `${i * 90}ms` }}><div className="display text-[clamp(26px,3.4vw,40px)] leading-none">{v}</div><div className="mt-1 text-[13px] text-white/60">{l}</div></div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="relative overflow-hidden rounded-3xl bg-[radial-gradient(circle_at_45%_45%,#2a1640_0,#0d0914_70%)]">
          <div ref={box} className="h-[460px] w-full sm:h-[600px] lg:h-[680px]" />
          {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-white/60">Loading the globe…</div>}
          {ready && !districts.length && <div className="absolute inset-x-6 top-6 rounded-2xl bg-black/60 p-4 text-[14px]">No buyer areas yet. Import your TikTok orders export below and the map fills in.</div>}
          {day != null && <div className="absolute left-4 top-4 rounded-xl bg-black/60 px-3 py-2 text-[13px]"><b className="text-[#ffab00]">{fmtD(days[day])}</b> · {num(totals.d)} districts · {num(totals.o)} orders</div>}
          {toast && <div className="cg-in absolute right-4 top-4 rounded-xl bg-[#ffab00] px-3 py-2 text-[13px] font-bold text-black">{toast}</div>}
          {card && <div key={card.h} className="cg-in absolute bottom-4 left-4 right-4 max-w-md rounded-2xl bg-black/70 p-4 backdrop-blur sm:right-auto">
            <div className="text-lg font-extrabold">{card.h}</div><div className="mt-0.5 text-[13px] text-white/70">{card.p}</div>
            {card.rows && <ul className="mt-2 space-y-0.5 text-[13px]">{card.rows.map(([a, b]) => <li key={a} className="flex justify-between gap-4"><span className="text-white/80">{a}</span><b>{b}</b></li>)}</ul>}
          </div>}
          <div className="absolute bottom-4 right-4 hidden w-44 sm:block">
            <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg,${STOPS.join(',')})` }} />
            <div className="mt-1 flex justify-between text-[11px] text-white/60"><span>1 order</span><span>most orders</span></div>
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-3xl bg-white/[.04] p-5">
          <div className="flex items-baseline justify-between gap-3"><h3 className="text-xl font-extrabold">City checklist</h3><span className="text-[13px] text-white/60"><b className="text-[#69f0ae]">{done}</b> of {CITIES.length} crossed off</span></div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-[#d81b60] via-[#ffab00] to-[#69f0ae] transition-all duration-1000" style={{ width: `${(done / CITIES.length) * 100}%` }} /></div>
          <div className="mt-3 flex gap-1.5">{(['all', 'done', 'todo'] as const).map(k => <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${filter === k ? 'bg-white text-black' : 'bg-white/10'}`}>{k === 'all' ? 'All' : k === 'done' ? 'Crossed off' : 'Still to win'}</button>)}</div>
          <ul className="mt-3 grid max-h-[520px] grid-cols-2 gap-1.5 overflow-y-auto pr-1 text-[13px]">
            {list.map((c, i) => (
              <li key={c.n}><button onClick={() => { setTouring(false); flyCity(c); }} className={`cg-chip flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left ${c.done ? 'done bg-[#69f0ae]/10' : 'bg-white/[.05]'}`} style={{ ['--d' as any]: playing ? '0ms' : `${Math.min(i, 40) * 35}ms` }}>
                <span className="flex min-w-0 items-center gap-1.5"><span className={c.done ? 'text-[#69f0ae]' : 'text-[#ff5252]'}>{c.done ? '✓' : '●'}</span><span className="nm truncate">{c.n}</span></span>
                <span className="shrink-0 text-[11px] text-white/50">{c.done ? num(c.o) : ''}</span>
              </button></li>
            ))}
          </ul>
        </div>
      </div>

      {day != null && days.length > 1 && <div className="mt-4 flex items-center gap-3 text-[13px]">
        <span className="text-white/60">{fmtD(days[0])}</span>
        <input type="range" min={0} max={days.length - 1} value={day} onChange={e => { setPlaying(false); setDay(+e.target.value); }} className="flex-1 accent-[#ffab00]" aria-label="Replay date" />
        <span className="text-white/60">{fmtD(days[days.length - 1])}</span>
        <button onClick={() => { setPlaying(false); setDay(null); }} className="font-bold underline">Show all</button>
      </div>}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h3 className="mb-2 font-extrabold">Top towns</h3>
          <div className="space-y-1.5">{towns.slice(0, 8).map((t, i) => (
            <button key={t.t} onClick={() => { setTouring(false); G.current?.pointOfView({ lat: t.lat, lng: t.lon, altitude: 0.14 }, 1600); setCard({ h: t.t, p: `${num(t.o)} orders · ${gbp(t.s)} item sales` }); }} className="cg-in grid w-full grid-cols-[9em_minmax(0,1fr)_3.5em] items-center gap-3 text-left text-[13px]" style={{ animationDelay: `${i * 60}ms` }}>
              <span className="truncate font-semibold">{t.t}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full transition-all duration-1000" style={{ width: `${(t.o / (towns[0]?.o || 1)) * 100}%`, background: ramp(1 - i * 0.09) }} /></span>
              <span className="text-right text-white/70">{num(t.o)}</span>
            </button>))}</div>
        </div>
        <form action={formAction} className="rounded-2xl bg-white/[.05] p-4 text-[13px]">
          <h3 className="font-extrabold">Update the map</h3>
          <p className="mt-1 text-white/60">{until ? <>Export up to {new Date(until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}{liveCount ? <>, plus {num(liveCount)} order{liveCount === 1 ? '' : 's'} synced from TikTok since</> : null}. New TikTok orders add themselves.</> : 'Import your TikTok orders export (Orders → Export) once; after that new orders add themselves.'} Only the first half of each postcode is kept.</p>
          <input type="file" name="file" accept=".csv,.xlsx,.txt" className="mt-3 block w-full text-[12px] text-white/80" />
          <button disabled={pending} className="mt-3 rounded-full bg-white px-4 py-2 font-bold text-black disabled:opacity-50">{pending ? 'Importing…' : 'Import export'}</button>
          {state?.ok && <p className="mt-2 font-semibold text-[#69f0ae]">{state.ok}</p>}
          {state?.error && <p className="mt-2 font-semibold text-[#ff8a80]">{state.error}</p>}
          {note && <p className="mt-2 text-[11px] text-white/40">Last import: {note}</p>}
        </form>
      </div>
    </section>
  );
}
