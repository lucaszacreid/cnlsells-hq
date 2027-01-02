'use client';
import { useEffect, useRef, useState } from 'react';

const gbp = (p: number, dp = 2) => (p < 0 ? '−' : '') + '£' + (Math.abs(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });

/** Runs a callback every `ms` while the element is on screen (and motion is allowed). */
function useOnScreenTick(ms: number, fn: () => void) {
  const ref = useRef<HTMLDivElement>(null), seen = useRef(false), f = useRef(fn); f.current = fn;
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; }, { threshold: 0.3 });
    if (ref.current) io.observe(ref.current);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const h = setInterval(() => { if (seen.current && !reduce) f.current(); }, ms);
    return () => { clearInterval(h); io.disconnect(); };
  }, [ms]);
  return ref;
}

/* ---------- the pop-up over a stream ---------- */
const WHO = ['martine.finds', 'peezy_afterdark', 'lewis_93', 'jess.thrifts', 'cozy.closet', 'martine.finds', 'danny.k', 'peezy_afterdark'];
export function PopupDemo() {
  const [n, setN] = useState(14);
  const [bins] = useState(() => new Map<string, number>([['martine.finds', 2], ['peezy_afterdark', 5], ['lewis_93', 4], ['jess.thrifts', 1]]));
  const [sale, setSale] = useState({ lot: 14, who: 'martine.finds', bin: 2, nth: 3 });
  const [profit, setProfit] = useState(8841);
  const counts = useRef(new Map<string, number>([['martine.finds', 3], ['peezy_afterdark', 2], ['lewis_93', 1], ['jess.thrifts', 2]]));
  const ref = useOnScreenTick(2600, () => {
    const who = WHO[Math.floor(Math.random() * WHO.length)];
    if (!bins.has(who)) bins.set(who, bins.size + 1);
    const nth = (counts.current.get(who) || 0) + 1; counts.current.set(who, nth);
    const lot = n + 1; setN(lot);
    setSale({ lot, who, bin: bins.get(who)!, nth });
    setProfit(p => p + 150 + Math.round(Math.random() * 600));
  });
  return (
    <div ref={ref} className="lp-stage" aria-label="Example: the pop-up floating over a streaming setup">
      <div className="lp-stage-screen">
        <div className="lp-stage-top"><span className="lp-stage-live"><i />LIVE</span><span>2,418 watching</span></div>
        <div className="lp-stage-host" aria-hidden="true"><span /><b /></div>
        <div className="lp-stage-item">Tommy polo, size M, starting £5</div>
      </div>
      <div className="lp-pop" key={sale.lot}>
        <div className="lp-pop-head"><span className="lp-stage-live"><i />LIVE</span><span>42 min</span></div>
        <div className="lp-pop-sale"><small>Just sold</small><b>#{sale.lot}</b><span>into</span><em>Bin {sale.bin}</em></div>
        <p className="lp-pop-who">@{sale.who}{sale.nth > 1 ? `, their ${sale.nth}${sale.nth === 2 ? 'nd' : sale.nth === 3 ? 'rd' : 'th'} item` : ', new bin'}</p>
        <div className="lp-pop-stats"><div><small>Profit</small><b>{gbp(profit, 0)}</b></div><div><small>Items</small><b>{sale.lot}</b></div><div><small>Up next</small><b>#{sale.lot + 1}</b></div></div>
      </div>
    </div>
  );
}

/* ---------- profit calculator ---------- */
export function ProfitDemo() {
  const [items, setItems] = useState(200);
  const [price, setPrice] = useState(1150);
  const [cost, setCost] = useState(650);
  const fee = 9;
  const sales = items * price, fees = Math.round(sales * fee / 100), stock = items * cost, profit = sales - fees - stock;
  const be = Math.ceil(cost / (1 - fee / 100));
  return (
    <div className="lp-calc">
      <div className="lp-calc-controls">
        <label><span>Items sold <b>{items}</b></span><input type="range" min={20} max={500} step={10} value={items} onChange={e => setItems(+e.target.value)} /></label>
        <label><span>Average sale price <b>{gbp(price)}</b></span><input type="range" min={400} max={3000} step={25} value={price} onChange={e => setPrice(+e.target.value)} /></label>
        <label><span>What this stream’s stock cost you, per item <b>{gbp(cost)}</b></span><input type="range" min={100} max={1500} step={10} value={cost} onChange={e => setCost(+e.target.value)} /></label>
        <p className="lp-calc-note">Break-even for this stream is <b>{gbp(be)}</b> an item. Lots that sell below it lose money, and FulfylLive flags them as they happen.</p>
      </div>
      <div className="lp-receipt" aria-live="polite">
        <p className="lp-receipt-h">Tonight’s stream</p>
        <p className="lp-receipt-d">Your numbers, worked out live</p>
        <dl>
          <div><dt>Items sold</dt><dd>{items}</dd></div>
          <div><dt>Sales</dt><dd>{gbp(sales)}</dd></div>
          <div><dt>TikTok fees ({fee}%)</dt><dd>−{gbp(fees)}</dd></div>
          <div><dt>Stock ({items} × {gbp(cost)})</dt><dd>−{gbp(stock)}</dd></div>
        </dl>
        <div className={`lp-receipt-total ${profit < 0 ? 'is-loss' : ''}`}><span>Profit</span><span>{gbp(profit)}</span></div>
        <p className="lp-receipt-foot">Move the sliders. Fees are set to 9% here; you set your own.</p>
      </div>
    </div>
  );
}

/* ---------- FulfylLive+ dashboard preview ---------- */
const WEEKS = [412, 538, 497, 644, 702, 655, 781, 846];
export function PlusDemo() {
  const [tab, setTab] = useState<'insights' | 'books'>('insights');
  const max = Math.max(...WEEKS);
  return (
    <div className="lp-dash" aria-label="Example FulfylLive+ dashboard with made-up figures">
      <div className="lp-dash-bar">
        <span className="lp-mark lp-mark-small"><span>Fulfyl</span><span className="lp-mark-live"><i />Live+</span></span>
        <div className="lp-seg lp-seg-light" role="tablist">
          <button role="tab" aria-selected={tab === 'insights'} onClick={() => setTab('insights')}>Insights</button>
          <button role="tab" aria-selected={tab === 'books'} onClick={() => setTab('books')}>Books</button>
        </div>
        <span className="lp-dash-ex">Example figures</span>
      </div>
      {tab === 'insights' ? (
        <div className="lp-dash-grid">
          <div className="lp-dash-card lp-dash-wide">
            <p className="lp-dash-t">Profit by week</p>
            <div className="lp-bars">{WEEKS.map((w, i) => <div key={i} style={{ height: `${(w / max) * 100}%` }} title={`£${w * 1}`}><span>£{w}</span></div>)}</div>
          </div>
          <div className="lp-dash-card"><p className="lp-dash-t">Best time to go live</p><p className="lp-dash-big">Sun 7–9pm</p><p>£4.10 more profit an item than your average</p></div>
          <div className="lp-dash-card"><p className="lp-dash-t">Repeat buyers</p><p className="lp-dash-big">38%</p><p>of buyers won 2+ items. Offer them a bundle.</p></div>
          <div className="lp-dash-card"><p className="lp-dash-t">Price slipping</p><p className="lp-dash-big">Lots 90+</p><p>Average falls near break-even late in long streams.</p></div>
        </div>
      ) : (
        <div className="lp-dash-grid">
          <div className="lp-dash-card lp-dash-wide">
            <p className="lp-dash-t">This month</p>
            <table className="lp-books"><tbody>
              <tr><td>Sales (TikTok payouts)</td><td>£18,420.00</td></tr>
              <tr><td>Stock bought (supplier invoices)</td><td>−£7,380.00</td></tr>
              <tr><td>Postage and packaging</td><td>−£1,112.40</td></tr>
              <tr><td>Unit rent, software, wages</td><td>−£1,245.00</td></tr>
              <tr className="is-total"><td>Profit before tax</td><td>£8,682.60</td></tr>
            </tbody></table>
          </div>
          <div className="lp-dash-card"><p className="lp-dash-t">VAT threshold</p><p className="lp-dash-big">£71,240</p><div className="lp-meter"><span style={{ width: '79%' }} /></div><p>of £90,000 over the last 12 months</p></div>
          <div className="lp-dash-card"><p className="lp-dash-t">Receipts</p><p className="lp-dash-big">3 to match</p><p>Drop in bank statements and invoices; they’re sorted into categories.</p></div>
          <div className="lp-dash-card"><p className="lp-dash-t">For your accountant</p><p className="lp-dash-big">One export</p><p>Sales, costs and stock in the format they ask for.</p></div>
        </div>
      )}
    </div>
  );
}
