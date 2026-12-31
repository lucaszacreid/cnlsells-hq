'use client';
import '@fontsource/anton/400.css';
import '@fontsource/archivo/700.css';
import '@fontsource/archivo/800.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { geoOrthographic, geoPath, geoDistance } from 'd3-geo';
import { CITIES } from '@/lib/geo/cities';

/** "What our year looked like": a cinematic 9:16 film for TikTok.
 *  Space → dive to HQ → every order flies out from HQ and lights its postcode district at its real date and time.
 *  Uses each order's real time when HQ has it (orders export or synced orders); otherwise each area lights on its
 *  first-order date and its glow builds in line with daily order totals. Postcode districts only: no names or addresses. */
type Area = { pc: string; lat: number; lon: number; t: string; o: number; f: string };
type Props = {
  districts: Area[]; orders: [number, string][]; curve: [string, number][]; year: number; handle: string; sales?: number;
  brand: { mark: string; sub: string }; logoUrl?: string | null; hq?: { lat: number; lon: number; name: string };
};

const W = 1080, H = 1920, FPS = 30;
const GOLD = '#d4a021', INK = '#221d0b', CREAM = '#f6efe0';
const STOPS = ['#3a0f5e', '#7b1fa2', '#d81b60', '#ff5722', '#ffab00', '#ffe57f', '#fffde7'];
const hex2 = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rampRGB = (t: number) => {
  const x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
  const a = hex2(STOPS[i]), b = hex2(STOPS[i + 1]);
  return a.map((v, k) => Math.round(v + (b[k] - v) * f));
};
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const num = (n: number) => Math.round(n).toLocaleString('en-GB');
const upper = (s: string) => s.toUpperCase();
const DAYS = 86400;
const tsOfDay = (s: string) => Date.parse(s.slice(0, 10) + 'T12:00:00Z') / 1000;
const ub = (a: ArrayLike<number>, x: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; };

// Film structure (fractions of the whole film)
const TL0 = 0.2, TL1 = 0.84;
type Key = { k: number; lon: number; lat: number; s: number };
const camAt = (K: Key[], k: number) => {
  let i = 0; while (i < K.length - 2 && k > K[i + 1].k) i++;
  const a = K[i], b = K[i + 1], e = ease(clamp((k - a.k) / (b.k - a.k)));
  return { lon: lerp(a.lon, b.lon, e), lat: lerp(a.lat, b.lat, e), s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), e)) };
};

function glowSprites() {
  return Array.from({ length: 24 }, (_, k) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!, [r, gg, b] = rampRGB(k / 23), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,240,1)'); grad.addColorStop(0.12, `rgba(${r},${gg},${b},0.95)`);
    grad.addColorStop(0.45, `rgba(${r},${gg},${b},0.26)`); grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128); return c;
  });
}
function grainTile() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, d = g.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return c;
}

export function YearReplay({ districts, orders, curve, year, handle: rawHandle, sales, brand, logoUrl, hq = { lat: 55.855, lon: -4.31, name: 'Glasgow' } }: Props) {
  const h0 = (rawHandle || '').trim(), handle = !h0 ? '' : /\s/.test(h0) ? h0 : '@' + h0.replace(/^@/, '');
  const cv = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null);
  const [len, setLen] = useState(45);
  const [showSales, setShowSales] = useState(false);
  const [state, setState] = useState<'idle' | 'playing' | 'paused' | 'recording' | 'done'>('idle');
  const [land, setLand] = useState<any[] | null>(null);
  const [ready, setReady] = useState(false);
  const [video, setVideo] = useState<{ url: string; ext: string } | null>(null);
  const [prog, setProg] = useState(0);
  const clock = useRef({ t0: 0, paused: 0, at: 0 }), raf = useRef(0);
  const assets = useRef<{ glow: HTMLCanvasElement[]; grain: HTMLCanvasElement; logo: HTMLImageElement | null } | null>(null);

  // ---------- data → events ----------
  const D = useMemo(() => {
    const areas = districts.filter(d => d.o > 0);
    const idx = new Map(areas.map((a, i) => [a.pc, i]));
    let ev: [number, number][] = [];
    const exact = orders.filter(([, pc]) => idx.has(pc));
    const isExact = exact.length >= Math.max(20, areas.reduce((s, a) => s + a.o, 0) * 0.3);
    if (isExact) {
      ev = exact.map(([ts, pc]) => [ts, idx.get(pc)!]);
    } else {
      // Estimate: first order on its real date, the rest spread in line with daily order totals.
      const days = curve.map(([d, n]) => [tsOfDay(d), Math.max(0, n)] as [number, number]).sort((a, b) => a[0] - b[0]);
      const cumT: number[] = [], cumV: number[] = []; let acc = 0;
      for (const [t, n] of days) { cumT.push(t); acc += n; cumV.push(acc); }
      const Cat = (t: number) => { const i = ub(cumT, t); return i ? cumV[i - 1] : 0; };
      const inv = (v: number) => { let lo = 0, hi = cumV.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cumV[m] < v) lo = m + 1; else hi = m; } return cumT[lo] ?? 0; };
      const last = Math.max(cumT.length ? cumT[cumT.length - 1] : 0, ...areas.map(a => tsOfDay(a.f)));
      areas.forEach((a, i) => {
        const f = tsOfDay(a.f); ev.push([f, i]);
        const c0 = Cat(f), span = acc - c0;
        for (let j = 1; j < a.o; j++) ev.push([span > 0 ? Math.max(f, inv(c0 + (span * j) / a.o)) + ((j * 7919) % 36000) : f + ((last - f) * j) / a.o, i]);
      });
    }
    ev.sort((a, b) => a[0] - b[0]);
    const T = new Float64Array(ev.map(e => e[0])), N = ev.length;
    const per: number[][] = areas.map(() => []);
    for (const [t, i] of ev) per[i].push(t);
    const first = per.map(p => p[0] ?? Infinity);
    const t0 = Math.floor((T[0] ?? 0) / DAYS) * DAYS, t1 = Math.max(T[N - 1] ?? 0, t0 + DAYS);
    // Time warp: part calendar time, part order count, so quiet weeks don't drag and busy weeks don't blur.
    const S = 600, sT = new Float64Array(S + 1), sF = new Float64Array(S + 1);
    for (let i = 0; i <= S; i++) { const t = lerp(t0, t1, i / S); sT[i] = t; sF[i] = 0.22 * (i / S) + 0.78 * (ub(T, t) / Math.max(1, N)); }
    const timeAt = (u: number) => { const i = clamp(ub(sF, u) - 1, 0, S - 1), f = (u - sF[i]) / Math.max(1e-9, sF[i + 1] - sF[i]); return lerp(sT[i], sT[i + 1], clamp(f)); };
    const uAt = (t: number) => { const i = clamp(ub(sT, t) - 1, 0, S - 1); return lerp(sF[i], sF[i + 1], clamp((t - sT[i]) / (sT[i + 1] - sT[i]))); };
    const maxO = Math.max(1, ...per.map(p => p.length));
    // Towns, ranked by orders, for labels and the end card
    const km = (a: number, b: number, c: number, d: number) => { const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
    const townOf = (a: Area) => { let best = '', bd = 20; for (const [n, la, lo] of CITIES) { const d = km(a.lat, a.lon, la, lo); if (d < bd) { bd = d; best = n; } } return best || a.t || a.pc; };
    const towns = new Map<string, { n: string; o: number; la: number; lo: number; f: number }>();
    areas.forEach((a, i) => { const key = townOf(a); const x = towns.get(key) ?? { n: key, o: 0, la: 0, lo: 0, f: Infinity };
      x.la += a.lat * per[i].length; x.lo += a.lon * per[i].length; x.o += per[i].length; x.f = Math.min(x.f, first[i]); towns.set(key, x); });
    const top = [...towns.values()].filter(x => x.o > 0).map(x => ({ ...x, la: x.la / x.o, lo: x.lo / x.o })).sort((a, b) => b.o - a.o);
    const miles = [1, 100, 500, 1000, 2500, 5000, 10000, 25000, 50000].filter(m => m <= N).map(m => ({ m, t: T[m - 1] }));
    return { areas, per, first, T, N, t0, t1, timeAt, uAt, maxO, top, miles, exact: isExact };
  }, [districts, orders, curve]);

  // Camera path: space → HQ close-up → pull back over the UK
  const K: Key[] = useMemo(() => [
    { k: 0, lon: 38, lat: 18, s: 330 }, { k: 0.06, lon: 22, lat: 30, s: 350 },
    { k: 0.15, lon: hq.lon, lat: hq.lat, s: 26000 }, { k: 0.2, lon: hq.lon + 0.2, lat: hq.lat - 0.2, s: 17000 },
    { k: 0.29, lon: -3.2, lat: 54.5, s: 8400 }, { k: TL1, lon: -3.3, lat: 54.65, s: 7700 }, { k: 1, lon: -3.3, lat: 54.85, s: 6900 },
  ], [hq.lat, hq.lon]);

  useEffect(() => {
    let dead = false;
    (async () => {
      const [f] = await Promise.all([
        fetch('/geo/land.json').then(r => r.json()).catch(() => []),
        document.fonts?.load('italic 100px Anton').catch(() => {}), document.fonts?.load('800 40px Archivo').catch(() => {}), document.fonts?.load('700 40px Archivo').catch(() => {}),
      ]);
      for (const ft of f as any[]) {
        let a = 180, b = 90, c = -180, d = -90;
        const walk = (x: any) => { if (typeof x[0] === 'number') { a = Math.min(a, x[0]); c = Math.max(c, x[0]); b = Math.min(b, x[1]); d = Math.max(d, x[1]); } else x.forEach(walk); };
        walk(ft.geometry.coordinates); ft.bb = [a, b, c, d];
      }
      let logo: HTMLImageElement | null = null;
      if (logoUrl) logo = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = logoUrl; });
      if (dead) return;
      assets.current = { glow: glowSprites(), grain: grainTile(), logo };
      setLand(f as any[]); setReady(true);
    })();
    return () => { dead = true; };
  }, [logoUrl]);

  const stars = useMemo(() => { let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 320 }, () => ({ x: r() * W, y: r() * H, z: r(), p: r() * 6.28 })); }, []);

  // ---------- one frame ----------
  const draw = (sec: number) => {
    const c = cv.current, A = assets.current; if (!c || !land || !A) return;
    const g = c.getContext('2d')!, k = clamp(sec / len);
    const cam = camAt(K, k), s = cam.s, close = s > 1800;
    const cy = H * (s < 2000 ? 0.6 : 0.57);
    const proj = geoOrthographic().translate([W / 2, cy]).scale(s).rotate([-cam.lon, -cam.lat]).clipAngle(90).precision(0.6);
    const path = geoPath(proj, g), centre: [number, number] = [cam.lon, cam.lat];
    const vis = (lon: number, lat: number) => geoDistance([lon, lat], centre) < 1.5;
    const sFor = (uu: number) => (TL0 + uu * (TL1 - TL0)) * len; // film second for a timeline position

    // Timeline clock
    const u = clamp((k - TL0) / (TL1 - TL0));
    const tc = k < TL0 ? D.t0 - 1 : k >= TL1 ? D.t1 + 1 : D.timeAt(u);
    const nOrders = ub(D.T, tc);

    // Space
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.fillStyle = '#02030a'; g.fillRect(0, 0, W, H);
    const starA = clamp(1 - (s - 330) / 1600);
    if (starA > 0.01) for (const st of stars) { g.globalAlpha = starA * (0.3 + 0.7 * st.z) * (0.7 + 0.3 * Math.sin(sec * 1.7 + st.p)); g.fillStyle = '#fff'; const z = 1 + st.z * 1.8; g.fillRect(st.x, st.y, z, z); }
    g.globalAlpha = 1;
    if (s < 3500) { const R = s, a = clamp(1 - (s - 330) / 3000); const halo = g.createRadialGradient(W / 2, cy, R * 0.97, W / 2, cy, R * 1.22);
      halo.addColorStop(0, `rgba(90,150,255,${0.42 * a})`); halo.addColorStop(1, 'rgba(90,150,255,0)'); g.fillStyle = halo; g.beginPath(); g.arc(W / 2, cy, R * 1.22, 0, 6.29); g.fill(); }
    g.beginPath(); path({ type: 'Sphere' } as any); g.fillStyle = '#040915'; g.fill();
    g.beginPath();
    for (const ft of land) { if (close && (ft.bb[2] < -16 || ft.bb[0] > 10 || ft.bb[3] < 46 || ft.bb[1] > 63)) continue; path(ft); }
    g.fillStyle = '#0b1322'; g.fill(); g.lineWidth = close ? 1.8 : 0.8; g.strokeStyle = 'rgba(120,150,210,0.3)'; g.stroke();
    // Faint texture: every area we've reached, as dim specks
    if (close) { g.fillStyle = 'rgba(150,170,220,0.10)'; const r = clamp(s / 9000, 0.8, 3);
      for (const a of D.areas) { if (!vis(a.lon, a.lat)) continue; const p = proj([a.lon, a.lat]); if (p) g.fillRect(p[0] - r / 2, p[1] - r / 2, r, r); } }

    const hqP = proj([hq.lon, hq.lat]), hqVis = vis(hq.lon, hq.lat);
    // Lights + arcs from HQ
    g.globalCompositeOperation = 'lighter';
    const base = Math.max(1.2, (s / 7700) * 12);
    let places = 0;
    if (k >= TL0) D.areas.forEach((a, i) => {
      if (D.first[i] > tc) return;
      places++;
      const cum = ub(D.per[i], tc);
      if (!vis(a.lon, a.lat)) return;
      const p = proj([a.lon, a.lat]); if (!p) return;
      const litSec = sFor(D.uAt(D.first[i])), age = sec - litSec;
      if (hqP && hqVis && age < 1.3 && k < TL1) {
        const head = clamp((age + 0.5) / 0.5), tail = clamp((age + 0.15) / 0.5);
        const mx = (hqP[0] + p[0]) / 2, my = (hqP[1] + p[1]) / 2, d = Math.hypot(p[0] - hqP[0], p[1] - hqP[1]);
        const qx = mx, qy = my - d * 0.35;
        const pt = (t: number) => [(1 - t) ** 2 * hqP[0] + 2 * (1 - t) * t * qx + t * t * p[0], (1 - t) ** 2 * hqP[1] + 2 * (1 - t) * t * qy + t * t * p[1]];
        g.globalAlpha = 0.6 * (1 - clamp((age - 0.2) / 1.1));
        g.strokeStyle = GOLD; g.lineWidth = 2.2; g.beginPath();
        for (let j = 0; j <= 18; j++) { const q = pt(lerp(tail, head, j / 18)); j ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }
        g.stroke();
      }
      const heat = Math.log1p(cum) / Math.log1p(D.maxO), flash = age >= 0 && age < 0.6 ? 1 - age / 0.6 : 0;
      const r = base * (1 + 2.3 * Math.sqrt(heat)) * (1 + 1.3 * flash);
      g.globalAlpha = clamp(0.42 + 0.33 * heat + 0.45 * flash);
      g.drawImage(A.glow[Math.round(clamp(heat * 0.8 + 0.1 + flash * 0.3) * 23)], p[0] - r, p[1] - r, r * 2, r * 2);
    });
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (hqP && hqVis && k > 0.09) {
      const pa = clamp((k - 0.09) / 0.04) * (1 - clamp((k - TL1) / 0.03)), pulse = 0.5 + 0.5 * Math.sin(sec * 3);
      g.globalAlpha = pa; g.strokeStyle = GOLD; g.lineWidth = 3; g.beginPath(); g.arc(hqP[0], hqP[1], 14 + 10 * pulse, 0, 6.29); g.stroke();
      g.fillStyle = GOLD; g.beginPath(); g.arc(hqP[0], hqP[1], 8, 0, 6.29); g.fill(); g.globalAlpha = 1;
    }

    // Town labels: the biggest towns, as they join (skip any that would overlap)
    if (k >= TL0 && close) {
      g.font = 'italic 34px Anton'; g.textAlign = 'left'; g.textBaseline = 'middle';
      const boxes: number[][] = [];
      for (const tw of D.top.slice(0, 16)) {
        if (tw.f > tc || !vis(tw.lo, tw.la)) continue;
        const p = proj([tw.lo, tw.la]); if (!p) continue;
        const label = upper(tw.n), w = g.measureText(label).width + 26, box = [p[0] + 10, p[1] - 22, p[0] + 10 + w, p[1] + 22];
        if (box[0] < 30 || box[2] > W - 30 || box[1] < 640 || boxes.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
        boxes.push(box);
        const a = clamp((sec - sFor(D.uAt(tw.f))) / 0.5) * (1 - clamp((k - 0.86) / 0.03));
        if (a <= 0) continue;
        g.globalAlpha = a; g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 12;
        g.fillStyle = '#fff'; g.beginPath(); g.arc(p[0], p[1], 4, 0, 6.29); g.fill();
        g.fillText(label, p[0] + 16, p[1]); g.shadowBlur = 0;
      }
      g.globalAlpha = 1; g.textBaseline = 'alphabetic';
    }

    // Film look: vignette + grain
    const vg = g.createRadialGradient(W / 2, H * 0.55, H * 0.28, W / 2, H * 0.55, H * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.62)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.032; const gx = (sec * 977) % 256, gy = (sec * 613) % 256;
    for (let x = -gx; x < W; x += 256) for (let y = -gy; y < H; y += 256) g.drawImage(A.grain, x, y);
    g.globalAlpha = 1;

    // ---------- text ----------
    const badge = (x: number, y: number, r: number, a: number) => {
      if (a <= 0) return; g.globalAlpha = a;
      if (A.logo) { g.save(); g.beginPath(); g.arc(x, y, r, 0, 6.29); g.clip(); g.drawImage(A.logo, x - r, y - r, r * 2, r * 2); g.restore(); }
      else {
        g.fillStyle = INK; g.beginPath(); g.arc(x, y, r, 0, 6.29); g.fill();
        g.strokeStyle = 'rgba(246,239,224,.35)'; g.lineWidth = Math.max(2, r * 0.03); g.stroke();
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `italic ${Math.round(r * 0.78)}px Anton`; g.fillText(upper(brand.mark), x, y + r * 0.2);
        if (brand.sub) { g.font = `800 ${Math.round(r * 0.2)}px Archivo`; g.fillText(upper(brand.sub), x, y + r * 0.52); }
      }
      g.globalAlpha = 1;
    };
    const fade = (a: number, b: number, c2: number, d: number) => clamp((k - a) / (b - a)) * (1 - clamp((k - c2) / (d - c2)));
    g.textAlign = 'center';
    const intro = fade(-1, 0, 0.085, 0.115);
    if (intro > 0) {
      badge(W / 2, 330, 118, intro);
      g.globalAlpha = intro; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '800 40px Archivo'; g.fillText('WHAT OUR YEAR LOOKED LIKE', W / 2, 545);
      g.fillStyle = GOLD; g.font = 'italic 230px Anton'; g.fillText(String(year), W / 2, 790);
      g.globalAlpha = 1;
    }
    const hqT = fade(0.125, 0.145, 0.178, 0.196);
    if (hqT > 0) {
      g.globalAlpha = hqT; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '800 40px Archivo'; g.fillText('WHERE IT STARTED', W / 2, 330);
      g.fillStyle = '#fff'; g.font = 'italic 150px Anton'; g.fillText(upper(hq.name), W / 2, 485);
      g.fillStyle = GOLD; g.font = '800 34px Archivo'; g.fillText(`${upper(brand.mark)} HQ`, W / 2, 545);
      g.globalAlpha = 1;
    }
    const hud = fade(TL0, TL0 + 0.03, TL1, TL1 + 0.02);
    if (hud > 0) {
      g.globalAlpha = hud; g.textAlign = 'left';
      const d = new Date(clamp(tc, D.t0, D.t1) * 1000);
      g.fillStyle = '#fff'; g.font = 'italic 132px Anton';
      g.fillText(upper(d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' })), 76, 300);
      g.fillStyle = GOLD; g.font = '800 40px Archivo'; g.fillText(String(year), 80, 356);
      g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(80, 388, 560, 7); g.fillStyle = GOLD; g.fillRect(80, 388, 560 * u, 7);
      g.fillStyle = '#fff'; g.font = 'italic 76px Anton'; g.fillText(num(nOrders), 80, 500); g.fillText(num(places), 420, 500);
      g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '800 28px Archivo'; g.fillText('ORDERS', 82, 540); g.fillText('PLACES', 422, 540);
      badge(W - 140, 250, 70, hud);
      for (const m of D.miles) {
        const a = sec - sFor(D.uAt(m.t));
        if (a < 0 || a > 2.2) continue;
        const al = clamp(a / 0.25) * (1 - clamp((a - 1.6) / 0.6)), sc = 1 + 0.12 * (1 - clamp(a / 0.4));
        g.globalAlpha = al * hud; g.textAlign = 'center';
        g.save(); g.translate(W / 2, 650); g.scale(sc, sc);
        g.fillStyle = GOLD; g.font = 'italic 88px Anton'; g.fillText(m.m === 1 ? 'FIRST ORDER' : `${num(m.m)} ORDERS`, 0, 0);
        g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '800 30px Archivo';
        g.fillText(upper(new Date(m.t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' })), 0, 46);
        g.restore();
      }
      g.globalAlpha = 1;
    }
    const end = clamp((k - TL1 - 0.022) / 0.035);
    if (end > 0) {
      g.globalAlpha = end;
      const grd = g.createLinearGradient(0, 0, 0, 1250); grd.addColorStop(0, 'rgba(2,3,10,.94)'); grd.addColorStop(0.75, 'rgba(2,3,10,.7)'); grd.addColorStop(1, 'rgba(2,3,10,0)');
      g.fillStyle = grd; g.fillRect(0, 0, W, 1250);
      badge(W / 2, 250, 96, end);
      g.globalAlpha = end; g.textAlign = 'center';
      g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '800 38px Archivo'; g.fillText(`OUR ${year}`, W / 2, 420);
      g.fillStyle = GOLD; g.font = 'italic 170px Anton'; g.fillText(num(D.N), W / 2, 590);
      g.fillStyle = '#fff'; g.font = '800 44px Archivo'; g.fillText(`ORDERS · ${num(D.areas.length)} PLACES`, W / 2, 655);
      let y = 720;
      if (showSales && sales) { g.fillText(`£${num(sales)} IN SALES`, W / 2, y); y += 60; }
      g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '800 28px Archivo'; g.fillText('TOP PLACES', W / 2, y + 20); y += 72;
      g.font = 'italic 50px Anton';
      D.top.slice(0, 5).forEach((tw, i) => { g.fillStyle = i === 0 ? GOLD : '#fff'; g.fillText(`${i + 1}. ${upper(tw.n)}`, W / 2, y + i * 62); });
      y += 5 * 62 + 20;
      g.fillStyle = CREAM; g.font = '700 42px Archivo'; g.fillText('Thank you for every bid 💛', W / 2, y);
      if (handle) { g.fillStyle = GOLD; g.font = '800 40px Archivo'; g.fillText(handle, W / 2, y + 58); }
      g.globalAlpha = 1;
    }
    const fb = 1 - clamp(sec / 0.6);
    if (fb > 0) { g.globalAlpha = fb; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  };

  useEffect(() => { if (ready && state === 'idle') draw(len * 0.02); }, [ready, len]); // eslint-disable-line react-hooks/exhaustive-deps

  const loop = () => {
    const sec = (performance.now() - clock.current.t0) / 1000;
    clock.current.at = sec; draw(Math.min(sec, len));
    if (sec >= len) { setState(st => (st === 'recording' ? st : 'done')); return; }
    raf.current = requestAnimationFrame(loop);
  };
  const play = (from = 0) => { cancelAnimationFrame(raf.current); clock.current.t0 = performance.now() - from * 1000; raf.current = requestAnimationFrame(loop); };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const onPlay = () => {
    if (state === 'playing') { cancelAnimationFrame(raf.current); clock.current.paused = clock.current.at; setState('paused'); return; }
    setState('playing'); play(state === 'paused' ? clock.current.paused : 0);
  };

  // Renders every frame offline (WebCodecs) so the file is a smooth 30fps however fast the computer is.
  const encodeOffline = async () => {
    const VE = (window as any).VideoEncoder, VF = (window as any).VideoFrame;
    if (!VE || !VF) return false;
    let cfg: any = null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
      const c = { codec, width: W, height: H, bitrate: 9_000_000, framerate: FPS };
      try { if ((await VE.isConfigSupported(c)).supported) { cfg = c; break; } } catch {}
    }
    if (!cfg) return false;
    const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
    let fail: any = null;
    const enc = new VE({ output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta), error: (e: any) => { fail = e; } });
    enc.configure(cfg); cancelAnimationFrame(raf.current);
    const total = Math.round(len * FPS);
    for (let i = 0; i < total && !fail; i++) {
      draw(i / FPS);
      const f = new VF(cv.current!, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(f, { keyFrame: i % (FPS * 2) === 0 }); f.close();
      if (i % 10 === 0) { setProg(i / total); await new Promise(r => setTimeout(r, 0)); }
      while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 5));
    }
    await enc.flush(); enc.close();
    if (fail) throw fail;
    muxer.finalize();
    setVideo({ url: URL.createObjectURL(new Blob([(muxer.target as any).buffer], { type: 'video/mp4' })), ext: 'mp4' }); setProg(1); setState('done');
    return true;
  };
  const recordRealtime = () => {
    const c = cv.current!;
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => (window as any).MediaRecorder?.isTypeSupported?.(t));
    if (!type) { alert('This browser can’t make a video file. Use Chrome, or screen-record the full-screen player.'); setState('idle'); return; }
    const stream = c.captureStream(FPS), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 14_000_000 });
    const chunks: BlobPart[] = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => { setVideo({ url: URL.createObjectURL(new Blob(chunks, { type: type.split(';')[0] })), ext: type.includes('mp4') ? 'mp4' : 'webm' }); setState('done'); };
    rec.start(500); play(0);
    setTimeout(() => { rec.stop(); stream.getTracks().forEach(t => t.stop()); }, len * 1000 + 400);
  };
  const onRecord = async () => {
    if (!cv.current || !ready) return;
    setVideo(null); setProg(0); setState('recording');
    try { if (await encodeOffline()) return; } catch (e) { console.warn('Offline encode failed; recording in real time instead', e); }
    recordRealtime();
  };
  const full = () => wrap.current?.requestFullscreen?.();
  const busy = state === 'recording';

  return (
    <section id="year-replay" className="mt-8 overflow-hidden rounded-3xl bg-ink p-6 text-white sm:p-8">
      <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div ref={wrap} className="mx-auto flex items-center justify-center bg-black [&:fullscreen]:h-screen [&:fullscreen]:w-screen">
          <canvas ref={cv} width={W} height={H} className="block h-[min(70vh,720px)] w-auto rounded-2xl [:fullscreen_&]:h-screen [:fullscreen_&]:rounded-none" style={{ aspectRatio: '9 / 16' }} />
        </div>
        <div>
          <div className="text-sm font-bold uppercase tracking-wide text-gold">{year} film · for TikTok</div>
          <h2 className="display mt-1 text-4xl leading-none">What {year} looked like</h2>
          <p className="mt-3 max-w-prose text-[15px] text-taupe-l">From space down to {hq.name}, then every order flies out from HQ and lights up its area as it happened, with towns named as they join and milestones along the way. 9:16, ready to post: add a sound in TikTok. Areas are postcode districts only, so no customer can be picked out.</p>
          {!ready && <p className="mt-4 text-sm text-taupe-l">Loading the map…</p>}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button onClick={onPlay} disabled={!ready || busy} className="rounded-full bg-gold px-5 py-2.5 font-bold text-ink disabled:opacity-50">{state === 'playing' ? 'Pause' : state === 'paused' ? 'Resume' : state === 'done' ? 'Play again' : 'Play'}</button>
            <button onClick={full} disabled={!ready} className="rounded-full border border-white/30 px-4 py-2.5 font-bold disabled:opacity-50">Full screen</button>
            <button onClick={onRecord} disabled={!ready || busy} className="rounded-full border border-white/30 px-4 py-2.5 font-bold disabled:opacity-50">{busy ? `Making video… ${Math.round(prog * 100)}%` : 'Make video file'}</button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">Length
              <select value={len} disabled={busy || state === 'playing'} onChange={e => { setLen(Number(e.target.value)); setState('idle'); }} className="w-auto rounded-lg bg-white/10 px-2 py-1 text-white">
                {[30, 45, 60].map(v => <option key={v} value={v} className="text-ink">{v} seconds</option>)}</select></label>
            {sales ? <label className="flex items-center gap-2"><input type="checkbox" checked={showSales} onChange={e => setShowSales(e.target.checked)} disabled={busy} /> Show sales total at the end</label> : null}
          </div>
          {video && <a href={video.url} download={`${year}-film.${video.ext}`} className="mt-5 inline-block rounded-full bg-white px-5 py-2.5 font-bold text-ink">Download {year}-film.{video.ext}</a>}
          <p className="mt-4 text-[13px] text-taupe-l">{num(D.N)} orders across {num(D.areas.length)} areas. {D.exact ? 'Every order is shown at its real date and time.' : 'Each area lights up on its real first-order date; the build-up after that is estimated from daily order totals. Import your TikTok orders export on the map above to make it exact.'}</p>
        </div>
      </div>
    </section>
  );
}
