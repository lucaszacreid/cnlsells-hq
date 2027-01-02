'use client';
import { useEffect, useRef, useState } from 'react';

/** A self-contained simulation of a live: each "sale" goes to its buyer's crate. Runs by itself while on screen; visitors can sell lots themselves. */
const BUYERS = ['martine.finds', 'peezy_afterdark', 'jess.thrifts', 'lewis_93', 'cozy.closet', 'bladesgirl73', 'juju.vintage', 'danny.k', 'sarahsells', 'mikeyb_'];
const WEIGHT = [5, 4, 2, 3, 3, 1, 2, 2, 1, 2]; // some buyers come back again and again, like a real live
type Sale = { lot: number; buyer: string; bin: number; nth: number; price: number };

function pick() {
  const total = WEIGHT.reduce((a, b) => a + b, 0); let r = Math.random() * total;
  for (let i = 0; i < BUYERS.length; i++) { r -= WEIGHT[i]; if (r <= 0) return BUYERS[i]; }
  return BUYERS[0];
}

export function DemoBench() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [view, setView] = useState<'live' | 'pack'>('live');
  const [packed, setPacked] = useState<Set<number>>(new Set());
  const [auto, setAuto] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const visible = useRef(false);

  const sell = () => setSales(prev => {
    if (prev.length >= 40) return prev;
    const buyer = pick();
    const bins = new Map<string, number>(); prev.forEach(s => bins.set(s.buyer, s.bin));
    const bin = bins.get(buyer) ?? bins.size + 1;
    const nth = prev.filter(s => s.buyer === buyer).length + 1;
    return [...prev, { lot: prev.length + 1, buyer, bin, nth, price: 800 + Math.round(Math.random() * 900) }];
  });

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; }, { threshold: 0.35 });
    if (ref.current) io.observe(ref.current);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const h = setInterval(() => { if (auto && !reduce && visible.current && view === 'live') sell(); }, 2200);
    return () => { clearInterval(h); io.disconnect(); };
  }, [auto, view]);

  const top = sales[sales.length - 1];
  const crates = new Map<number, { buyer: string; lots: number[] }>();
  sales.forEach(s => { const c = crates.get(s.bin) ?? { buyer: s.buyer, lots: [] }; c.lots.push(s.lot); crates.set(s.bin, c); });
  const list = [...crates.entries()].sort((a, b) => a[0] - b[0]);

  return (
    <div ref={ref} className="lp-bench">
      <div className="lp-bench-bar">
        <div className="lp-seg" role="tablist" aria-label="Demo view">
          <button role="tab" aria-selected={view === 'live'} onClick={() => setView('live')}>During the live</button>
          <button role="tab" aria-selected={view === 'pack'} onClick={() => { setView('pack'); setAuto(false); }}>Pack out</button>
        </div>
        <div className="lp-bench-actions">
          {view === 'live' && <button className="lp-btn lp-btn-hv" onClick={() => { setAuto(false); sell(); }} disabled={sales.length >= 40}>Sell the next lot</button>}
          <button className="lp-btn lp-btn-line" onClick={() => { setSales([]); setPacked(new Set()); setView('live'); setAuto(true); }}>Start again</button>
        </div>
      </div>

      {view === 'live' ? (
        <div className="lp-bench-grid">
          <div className="lp-sold" aria-live="polite">
            {top ? (
              <div key={top.lot} className="lp-sold-card">
                <p className="lp-sold-small">Just sold</p>
                <div className="lp-sold-row"><span className="lp-lot">#{top.lot}</span><span className="lp-into">into</span><span className="lp-bin">Bin {top.bin}</span></div>
                <p className="lp-sold-who">@{top.buyer}, {top.nth > 1 ? `their ${top.nth}${top.nth === 2 ? 'nd' : top.nth === 3 ? 'rd' : 'th'} item` : 'new bin'}</p>
              </div>
            ) : <div className="lp-sold-card lp-sold-empty"><p>Sales land here as they happen. Press <b>Sell the next lot</b>, or wait a second.</p></div>}
            <ol className="lp-feed" reversed>
              {sales.slice(-6, -1).reverse().map(s => <li key={s.lot}><b>#{s.lot}</b><span className="lp-chip">Bin {s.bin}</span><span>@{s.buyer}</span></li>)}
            </ol>
          </div>
          <div>
            <p className="lp-crates-head">{list.length} crates, {sales.length} items</p>
            <ul className="lp-crates">
              {list.map(([no, c]) => (
                <li key={no} className={top?.bin === no ? 'is-hot' : ''}>
                  <span className="lp-crate-no">{no}</span>
                  <span className="lp-crate-who">@{c.buyer}</span>
                  <span className="lp-crate-n">{c.lots.length} item{c.lots.length === 1 ? '' : 's'}</span>
                </li>))}
              {!list.length && Array.from({ length: 8 }, (_, i) => <li key={i} className="is-empty"><span className="lp-crate-no">{i + 1}</span></li>)}
            </ul>
          </div>
        </div>
      ) : (
        <div className="lp-pack">
          <p className="lp-pack-head">{packed.size} of {list.length} parcels packed</p>
          {!list.length && <p className="lp-pack-empty">Sell a few lots first, then come back here.</p>}
          <ul>
            {list.map(([no, c]) => (
              <li key={no} className={packed.has(no) ? 'is-done' : ''}>
                <span className="lp-crate-no">{no}</span>
                <span className="lp-pack-who"><b>@{c.buyer}</b><span>{c.lots.map(l => `#${l}`).join('  ')}</span></span>
                <button className={`lp-btn ${packed.has(no) ? 'lp-btn-line' : 'lp-btn-hv'}`} onClick={() => setPacked(p => { const n = new Set(p); n.has(no) ? n.delete(no) : n.add(no); return n; })}>{packed.has(no) ? 'Undo' : 'Packed'}</button>
              </li>))}
          </ul>
        </div>
      )}
    </div>
  );
}
