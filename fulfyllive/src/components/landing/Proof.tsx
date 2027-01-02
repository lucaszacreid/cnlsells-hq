/* eslint-disable @next/next/no-img-element */
/** "Built on our own bench": CNL Sells' own Seller Centre figures, pinned to the board. */
export function CnlBadge({ size = 96 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="CNL Sells">
      <circle cx="50" cy="50" r="48" fill="#1a1814" />
      <circle cx="50" cy="50" r="44" fill="none" stroke="#ffd60a" strokeWidth="1.5" />
      <text x="50" y="58" textAnchor="middle" fill="#fff" fontFamily="Big Shoulders Display, Impact, sans-serif" fontWeight="900" fontSize="38" transform="skewX(-10) translate(9 0)">CNL</text>
      <text x="50" y="74" textAnchor="middle" fill="#ffd60a" fontFamily="Archivo, sans-serif" fontWeight="800" fontSize="9" letterSpacing="3">SELLS</text>
    </svg>
  );
}

const SHOTS: [string, string, string][] = [
  ['/proof/cnl-30-days.jpg', '£33,862 in gross sales over 30 days', 'Seller Centre, 22 Nov – 21 Dec 2026'],
  ['/proof/cnl-week-payout.jpg', '£6,382 paid out in a single week', '14 – 20 Dec 2026'],
  ['/proof/cnl-3-days.jpg', '£5,130 in three days', '17 – 19 Dec 2026'],
];

export function Proof() {
  return (
    <section className="lp-proof lp-wrap" aria-labelledby="proof-h">
      <div className="lp-proof-copy">
        <CnlBadge />
        <h2 id="proof-h">Built on our own bench</h2>
        <p>FulfylLive comes out of CNL Sells, a UK TikTok live resale shop. We built it to run our own auctions: hundreds of lots a night, one packing table, and no time to sort numbered items after the stream.</p>
        <p>These are our own figures, straight from TikTok Seller Centre.</p>
        <a href="https://www.tiktok.com/@cnlsellsuk" className="lp-btn lp-btn-line-ink" rel="noopener">Watch us live on TikTok</a>
      </div>
      <div className="lp-proof-board">
        {SHOTS.map(([src, cap, when], i) => (
          <figure key={src} className={`lp-shot lp-shot-${i + 1}`}>
            <span className="lp-shot-tape" aria-hidden="true" />
            <img src={src} alt={`${cap}, ${when}`} loading="lazy" />
            <figcaption><b>{cap}</b><span>{when}</span></figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
