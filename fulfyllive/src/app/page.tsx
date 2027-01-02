import Link from 'next/link';
import '@fontsource/big-shoulders-display/700.css';
import '@fontsource/big-shoulders-display/800.css';
import '@fontsource/big-shoulders-display/900.css';
import './landing.css';
import { DemoBench } from '@/components/landing/DemoBench';
import { Waitlist } from '@/components/landing/Waitlist';
import { PopupDemo, ProfitDemo, PlusDemo } from '@/components/landing/MoreDemos';
import { StickyCta } from '@/components/landing/StickyCta';
import { Proof } from '@/components/landing/Proof';
import { DemoVideos } from '@/components/landing/DemoVideos';

export const metadata = { title: { absolute: 'FulfylLive: every live sale, straight into the right bin' } };

const FAQ: [string, string][] = [
  ['Does it work with auctions and temporary listings?', 'Yes. That’s who it’s built for. Each sale is numbered in the order it sells. If your listing says “Lot 12”, FulfylLive uses that instead, or you can tap Next on the lot counter as each lot goes up.'],
  ['Do I have to change how I list or go live?', 'No. Connect your TikTok Shop once. Your stream starts by itself on the first LIVE order and asks what the stock cost you.'],
  ['What if a buyer doesn’t pay or cancels?', 'Unpaid items are flagged so you don’t post them. Cancelled items are crossed out, and the buyer only gets a bin once they’ve paid for something.'],
  ['Can it print my TikTok shipping labels?', 'Labels in bin order are in beta. FulfylLive checks which labels TikTok has ready and prints them so label 1 goes on bin 1. It never ships or changes an order.'],
  ['How is profit worked out?', 'Each stream has its own cost per item, so a £4 job-lot night and an £8 branded night aren’t averaged together. You can also set costs for lot ranges, and change them after the live.'],
  ['Is it worth it if I’m just starting out?', 'Yes. It works the same at twenty lots as at hundreds, and starting early means sort-as-you-go is simply how your shop runs as it grows.'],
  ['What’s the difference between the plans?', 'FulfylLive runs the live and the packing. FulfylLive+ adds the business dashboard: insights, bookkeeping from your payouts and invoices, VAT threshold tracking and accountant exports. FulfylLive Scale is a full custom HQ built around your shop, with wholesale, stock, team and multiple shops, set up with you.'],
  ['Which devices does it run on?', 'Anything with a browser. Most sellers keep the bins on a tablet at the packing spot and the pop-up floating over their streaming setup.'],
];

export default function Landing() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <Link href="/" className="lp-mark" aria-label="FulfylLive home"><span>Fulfyl</span><span className="lp-mark-live"><i />Live</span></Link>
        <nav>
          <a href="#watch">Demos</a><a href="#how">How it works</a><a href="#pricing">Pricing</a><a href="#faq">Questions</a>
          <Link href="/login" className="lp-nav-in">Sign in</Link>
          <a href="#join" className="lp-btn lp-btn-ink">Get early access</a>
        </nav>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <h1>Arrange as you sell. Not after the stream.</h1>
            <p className="lp-lede">FulfylLive is for TikTok live auction sellers. Every win goes straight into its buyer’s bin while you’re still live, so when the stream ends you’re packing, not sorting.</p>
            <div className="lp-hero-cta">
              <a href="#join" className="lp-btn lp-btn-ink lp-btn-big">Get early access</a>
              <a href="#watch" className="lp-btn lp-btn-line-ink lp-btn-big">Watch the demos</a>
            </div>
            <p className="lp-hero-small">Built by <a href="#proof-h">CNL Sells</a> and used every week by UK live sellers doing up to £25k a week.</p>
          </div>
          <div className="lp-hero-art" aria-hidden="true">
            <div className="lp-printer"><div className="lp-slot" /></div>
            <div className="lp-label">
              <div className="lp-label-top"><span>BIN</span><span>3 items</span></div>
              <div className="lp-label-bin">4</div>
              <div className="lp-label-who">@lewis_93</div>
              <div className="lp-label-lots"><span>#6</span><span>#15</span><span>#22</span></div>
              <div className="lp-barcode" />
              <div className="lp-label-foot">Packed from the FulfylLive bench</div>
            </div>
            <div className="lp-tape" />
          </div>
        </section>

        <section id="watch" className="lp-watch lp-wrap">
          <div className="lp-watch-head"><h2>Watch it work</h2><p>One take through the whole system, recorded from a practice stream. Tap a chapter to jump.</p></div>
          <DemoVideos />
        </section>

        <section id="demo" className="lp-demo">
          <div className="lp-wrap">
            <h2>Now try it yourself</h2>
            <p className="lp-sub">This is the screen your packer watches. A buyer’s first win opens a new crate; everything else they win goes in the same one. When the live ends, every crate is a parcel.</p>
            <DemoBench />
          </div>
        </section>

        <Proof />

        <section id="how" className="lp-how lp-wrap">
          <h2>How it works</h2>
          <ol className="lp-steps">
            <li><span className="lp-step-n">1</span><div><h3>Connect your TikTok Shop</h3><p>One click, once. Your stream starts by itself on the first LIVE order and asks what the stock cost you per item.</p></div></li>
            <li><span className="lp-step-n">2</span><div><h3>Go live as normal</h3><p>Every sale pops up as “#12 into Bin 4”, with a beep or a spoken callout. Drop the item in the crate and carry on.</p></div></li>
            <li><span className="lp-step-n">3</span><div><h3>Pack out and print</h3><p>Work down the crates, tick each parcel off, and print your labels in bin order so label 1 goes on bin 1.</p></div></li>
          </ol>
        </section>

        <section className="lp-parts lp-wrap">
          <h2>What’s on the bench</h2>
          <div className="lp-parts-grid">
            <div className="lp-part lp-part-big">
              <h3>Buyer bins</h3>
              <p>Sales are grouped by buyer as they happen, not after. Repeat buyers like the one who wins six lots in a row all end up in one crate, one parcel, one postage charge.</p>
              <div className="lp-minicrates" aria-hidden="true">{[['1', 2], ['2', 6], ['3', 1], ['4', 3]].map(([n, c]) => <span key={n}><b>{n}</b>{c} items</span>)}</div>
            </div>
            <div className="lp-part">
              <h3>The pop-up</h3>
              <p>A small window that floats over OBS or LIVE Studio, showing the last sale, its bin and your running profit, so the host never has to switch screens.</p>
            </div>
            <div className="lp-part">
              <h3>Pack out</h3>
              <p>A checklist of every crate with its lot numbers. Tap Packed, watch the bar fill. Unpaid parcels are held back automatically.</p>
            </div>
            <div className="lp-part">
              <h3>Labels in bin order</h3>
              <p>One PDF, sorted to match your crates, with an optional bin slip in front of each label. In beta.</p>
            </div>
          </div>
        </section>

        <section className="lp-popsec">
          <div className="lp-wrap lp-popsec-inner">
            <div>
              <h2>The host sees it too</h2>
              <p>A small pop-up floats over OBS or LIVE Studio with the last sale, its bin, the lot up next and your running profit. Nobody has to shout across the room or switch screens mid-auction.</p>
              <p>Keep it on a second phone if you stream from one.</p>
            </div>
            <PopupDemo />
          </div>
        </section>

        <section className="lp-profit">
          <div className="lp-wrap">
            <h2>Profit per stream, not a guess</h2>
            <p className="lp-sub">Most tools blend every bit of stock into one cost. A night of £4 job-lot tees and a night of £9 branded polos shouldn’t share a number, so each stream gets its own cost per item, with lot ranges if you mix stock. Try it:</p>
            <ProfitDemo />
          </div>
        </section>

        <section className="lp-size lp-wrap">
          <div className="lp-size-copy">
            <h2>Works at 20 items or 2,000</h2>
            <p>Sellers turning over £25k a week run their lives on it. So can a first stream with twenty lots.</p>
            <p>The earlier you start, the less there is to change. Sort-as-you-go becomes how your shop works from day one, instead of a new habit you force onto a busy team later.</p>
          </div>
          <ul className="lp-size-scale" aria-label="How FulfylLive scales">
            <li><b>First lives</b><span>One phone, one table. Bins stop mix-ups before they start.</span></li>
            <li><b>Growing</b><span>A packer on a tablet, the host on the pop-up. No sorting session after each stream.</span></li>
            <li><b>£25k weeks</b><span>Hundreds of lots a night, repeat buyers in one parcel, labels printed in bin order.</span></li>
          </ul>
        </section>

        <section className="lp-plus">
          <div className="lp-wrap">
            <h2>FulfylLive+ runs the rest of the business</h2>
            <p className="lp-sub">The same live data, turned into a full optimisation, bookkeeping and insights dashboard: what to stream when, where profit is slipping, your books and your VAT threshold, ready for your accountant.</p>
            <PlusDemo />
          </div>
        </section>

        <section id="pricing" className="lp-pricing lp-wrap">
          <h2>Pricing</h2>
          <p className="lp-sub">Founding prices for sellers who join early. Cancel any month.</p>
          <div className="lp-tags">
            <div className="lp-tag">
              <div className="lp-tag-hole" />
              <h3>FulfylLive</h3>
              <p className="lp-price">£29.99<span>a month</span></p>
              <ul><li>Buyer bins, sorted as you sell</li><li>Pack-out checklist</li><li>The floating pop-up and lot counter</li><li>Live profit with your own cost per stream</li><li>Labels in bin order (beta)</li></ul>
              <a href="#join" className="lp-btn lp-btn-line-ink">Get early access</a>
            </div>
            <div className="lp-tag lp-tag-hv">
              <div className="lp-tag-hole" />
              <h3>FulfylLive+</h3>
              <p className="lp-price">£49.99<span>a month</span></p>
              <ul><li>Everything in FulfylLive</li><li>Insights: best times, repeat buyers, price slips</li><li>Bookkeeping: payouts, invoices, expenses</li><li>VAT threshold tracking</li><li>Accountant-ready exports</li></ul>
              <a href="#join" className="lp-btn lp-btn-ink">Get early access</a>
            </div>
            <div className="lp-tag lp-tag-ink">
              <div className="lp-tag-hole" />
              <h3>FulfylLive Scale</h3>
              <p className="lp-price lp-price-custom">Custom<span>built for your shop</span></p>
              <ul><li>Everything in FulfylLive+</li><li>Your own branded HQ, built around your shop</li><li>Wholesale, stock, team rotas and payroll</li><li>Multiple shops and hosts</li><li>Set up and run with you</li></ul>
              <a href="#join" className="lp-btn lp-btn-hv">Book a call</a>
            </div>
          </div>
        </section>

        <section id="faq" className="lp-faq lp-wrap">
          <h2>Questions sellers ask</h2>
          <div>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </section>

        <section id="join" className="lp-join">
          <div className="lp-wrap lp-join-inner">
            <div>
              <h2>Start sorting as you sell</h2>
              <p>We’re opening FulfylLive to UK TikTok live auction sellers in small groups. The sooner you’re in, the sooner your next stream ends with packing, not sorting.</p>
            </div>
            <Waitlist />
          </div>
        </section>
      </main>

      <StickyCta />

      <footer className="lp-foot lp-wrap">
        <span className="lp-mark lp-mark-small"><span>Fulfyl</span><span className="lp-mark-live"><i />Live</span></span>
        <p>FulfylLive is an independent tool and isn’t affiliated with TikTok.</p>
        <Link href="/login">Sign in</Link>
      </footer>
    </div>
  );
}
