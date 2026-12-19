import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { insights, type Group } from '@/lib/insights';
import { gbp } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { Card, Field, Badge } from '@/components/ui';
import { Submit } from '@/components/client';
import { saveTarget, saveCount } from './actions';
import { EngagementOverview } from '@/components/Engagement';

export const dynamic = 'force-dynamic';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const m2 = (p: number) => gbp(Math.round(p));
const m0 = (p: number) => gbp(Math.round(p), { dp: false });

function GroupTable({ title, rows, target }: { title: string; rows: Group[]; target: number }) {
  if (!rows.length) return null;
  const top = Math.max(...rows.map(r => r.aov), 1);
  return (
    <Card title={title}>
      <table className="t w-full"><thead><tr><th></th><th className="r">Streams</th><th className="r">£ per item</th><th className="r">Margin</th><th className="r">Profit / hour</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.label}>
            <td className="min-w-[140px]"><div className="text-[14px] font-semibold">{r.label}</div><div className="mt-1 h-1.5 rounded-full bg-paper"><div className="h-full rounded-full bg-ink" style={{ width: `${(r.aov / top) * 100}%` }} /></div></td>
            <td className="r">{r.streams}</td><td className="r num font-semibold">{m2(r.aov)}</td>
            <td className={`r font-bold ${r.margin >= target ? 'text-good' : r.margin < 0 ? 'text-red' : ''}`}>{pct(r.margin)}</td>
            <td className="r num">{r.perHour == null ? '—' : m0(r.perHour)}</td>
          </tr>))}</tbody></table>
    </Card>
  );
}

export default async function Insights() {
  await requireUser('owner');
  const x = await insights();
  const basisLabel = x.basis === 'stock' ? 'after stock' : 'after stock and fees';
  const now = x.last7.items ? x.last7 : x.total;
  const mNow = x.marginOf(now), mAll = x.marginOf(x.total);
  const recentAov = x.last7.aov || x.total.aov;
  const topWeek = Math.max(...x.weeks.map(w => w.aov), 1);
  return (
    <>
      <section className="-mx-4 -mt-6 mb-8 bg-ink px-4 pb-10 pt-8 text-white sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-10 lg:px-10 lg:pt-12">
        <h1 className="display text-5xl leading-none sm:text-7xl">Profit & insights</h1>
        <p className="mt-3 max-w-3xl text-[15px] text-taupe-l">Every sale is costed against the actual batch of stock it came from, oldest stock first, not one blended average. So each stream, week and invoice shows its real margin against your target.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <div className={`rounded-2xl p-5 ${mNow >= x.target ? 'bg-good' : 'bg-red'}`}><div className="text-sm font-bold">Margin, last 7 days</div><div className="display num mt-1 text-6xl leading-none">{pct(mNow)}</div><div className="mt-1 text-[13px]">target {pct(x.target)} {basisLabel}</div></div>
          {x.byCount ? <div className="rounded-2xl bg-white/10 p-5"><div className="text-sm font-bold text-taupe-l">Margin since you started</div><div className="display num mt-1 text-5xl leading-none">{pct(x.basis === 'stock' ? x.byCount.grossMargin : x.byCount.marginAfterFees)}</div><div className="mt-1 text-[13px] text-taupe-l">{m0(x.byCount.profit)} profit, from your stock count</div></div>
            : <div className="rounded-2xl bg-white/10 p-5"><div className="text-sm font-bold text-taupe-l">Margin, all time</div><div className="display num mt-1 text-5xl leading-none">{pct(mAll)}</div><div className="mt-1 text-[13px] text-taupe-l">{m0(x.total.profit)} on {m0(x.total.gross)} of streams</div></div>}
          <div className="rounded-2xl bg-white/10 p-5"><div className="text-sm font-bold text-taupe-l">Selling at</div><div className="display num mt-1 text-5xl leading-none">{m2(recentAov)}</div><div className="mt-1 text-[13px] text-taupe-l">per item, last 7 days</div></div>
          <div className="rounded-2xl bg-gold p-5 text-ink"><div className="text-sm font-bold">Needed for {pct(x.target)}</div><div className="display num mt-1 text-5xl leading-none">{m2(x.reqAov(x.curCost))}</div><div className="mt-1 text-[13px]">per item on stock costing {m2(x.curCost)}</div></div>
        </div>
      </section>

      {x.byCount && <Card className="mb-6" title="Your real profit, from the stock count">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div>
            <div className="display num text-6xl leading-none">{m0(x.byCount.profit)}</div>
            <div className="mt-2 text-[15px]">profit since you started · <b>{pct(x.byCount.net)}</b> of sales after everything</div>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className={`rounded-full px-3 py-1 text-[14px] font-bold ${x.byCount.grossMargin >= x.target ? 'bg-good/15 text-good' : 'bg-gold/20'}`}>{pct(x.byCount.grossMargin)} after stock</span>
              <span className="rounded-full bg-paper px-3 py-1 text-[14px] font-bold">{pct(x.byCount.marginAfterFees)} after stock and fees</span>
            </div>
            <p className="mt-4 text-[13px] text-taupe">This doesn't rely on item counts. It's sales, minus fees, minus the stock you've used up (everything bought, less what's on the shelf now), minus running costs. It's how your accountant will work it out at year end.</p>
          </div>
          <table className="t w-full"><tbody>
            <tr><td>Sales (streams + wholesale)</td><td className="r num">{m0(x.byCount.sales)}</td></tr>
            <tr><td>Platform fees{x.feeSource.startsWith('from') ? '' : ` (est. ${pct(x.feeRate)})`}</td><td className="r num">−{m0(x.byCount.fees)}</td></tr>
            {x.byCount.opening > 0 && <tr><td className="pl-6 text-ink2">Stock you had before the company</td><td className="r num text-ink2">{m0(x.byCount.opening)}</td></tr>}
            <tr><td className="pl-6 text-ink2">Stock bought and arrived (invoices)</td><td className="r num text-ink2">{m0(x.byCount.bought)}</td></tr>
            {x.byCount.unmatchedStock > 0 && <tr><td className="pl-6 text-ink2">Stock paid for with no invoice yet</td><td className="r num text-ink2">{m0(x.byCount.unmatchedStock)}</td></tr>}
            <tr><td className="pl-6 text-ink2">Less on the shelf: {x.count?.toLocaleString('en-GB')} items × {m2(x.byCount.shelfCost)}{x.byCount.shelfCostSet ? '' : ' (average cost, set yours below)'}</td><td className="r num text-ink2">−{m0(x.byCount.closing)}</td></tr>
            <tr><td>Stock used</td><td className="r num">−{m0(x.byCount.stockUsed)}</td></tr>
            <tr><td>Running costs and team</td><td className="r num">−{m0(x.byCount.running)}</td></tr>
            <tr className="font-extrabold"><td>Profit</td><td className="r num">{m0(x.byCount.profit)}</td></tr>
          </tbody></table>
        </div>
      </Card>}

      <div className="mb-6"><EngagementOverview /></div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="What to do next">
          <ul className="space-y-3">{x.tips.map((t, i) => (
            <li key={i} className={`rounded-xl border-l-4 bg-paper p-3 ${t.tone === 'good' ? 'border-good' : t.tone === 'bad' ? 'border-red' : 'border-gold'}`}>
              <div className="text-[15px] font-bold">{t.title}</div><div className="mt-0.5 text-[14px] text-ink2">{t.detail}</div></li>))}</ul>
        </Card>
        <div className="space-y-6">
          <Card title={`How to hit ${pct(x.target)}`}>
            <div className="grid grid-cols-2 gap-3 text-[14px]">
              <div className="rounded-xl bg-paper p-3"><div className="text-taupe">Sell stock costing {m2(x.curCost)} at</div><div className="num text-2xl font-extrabold">{m2(x.reqAov(x.curCost))}+</div></div>
              <div className="rounded-xl bg-paper p-3"><div className="text-taupe">Or, selling at {m2(recentAov)}, buy at</div><div className="num text-2xl font-extrabold">{m2(x.maxBuy(recentAov))} or less</div></div>
              <div className="rounded-xl bg-paper p-3"><div className="text-taupe">Break-even per item now</div><div className="num text-2xl font-extrabold">{m2(x.breakeven(x.curCost))}</div></div>
              {x.leftUnits > 0 ? <div className="rounded-xl bg-paper p-3"><div className="text-taupe">Shelf stock ({x.leftUnits.toLocaleString('en-GB')} items) needs</div><div className="num text-2xl font-extrabold">{m2(x.reqAov(x.leftAvgCost))}+</div></div>
                : <div className="rounded-xl bg-paper p-3"><div className="text-taupe">Shelf stock</div><div className="text-[14px] font-semibold">Invoices show none left: check your count below</div></div>}
            </div>
            <p className="mt-3 text-[12px] text-taupe">Fees {pct(x.feeRate)} ({x.feeSource}). Running costs {m2(x.runPerItem)} an item (last 30 days) are in break-even but not in the target margin.</p>
            <form action={saveTarget} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
              <Field label="Target margin %" className="w-32"><input name="target" inputMode="decimal" defaultValue={Math.round(x.target * 100)} /></Field>
              <Field label="Measured" className="flex-1"><select name="basis" defaultValue={x.basis}><option value="fees">After stock and TikTok fees</option><option value="stock">After stock only (gross)</option></select></Field>
              <Submit variant="light">Save</Submit>
            </form>
          </Card>
          <Card title="Stock count">
            <form action={saveCount} className="flex flex-wrap items-end gap-3">
              <Field label="Items on the shelf" className="w-40"><input name="count" inputMode="numeric" defaultValue={x.count ?? ''} placeholder="e.g. 1256" /></Field>
              <Field label="Counted on" className="w-44"><input type="date" name="date" defaultValue={x.countDate ?? today()} /></Field>
              <Field label="Avg cost of what's left £ (optional)" className="w-56"><input name="shelf_cost" inputMode="decimal" defaultValue={x.byCount?.shelfCostSet ? (x.byCount.shelfCost / 100).toFixed(2) : ''} placeholder={x.byCount ? (x.byCount.shelfCost / 100).toFixed(2) : 'e.g. 6.50'} /></Field>
              <Field label="Stock you had before the company started £" className="w-64"><input name="opening" inputMode="decimal" defaultValue={x.byCount?.opening ? (x.byCount.opening / 100).toFixed(2) : ''} placeholder="0" /></Field>
              <Submit variant="light">Save count</Submit>
            </form>
            <p className="mt-3 text-[14px]">Invoices say <b>{x.leftUnits.toLocaleString('en-GB')}</b> left{x.count != null && <>; you counted <b>{x.count.toLocaleString('en-GB')}</b>{x.countDate && ` on ${fmtDate(x.countDate)}`}</>}.</p>
            <p className="mt-1 text-[13px] text-taupe">If they're far apart, open the invoice and set <b>Sold as</b> on any packs you split (a 5-pack sold as 5 lots = 5). The cost per item then corrects across the HQ.</p>
          </Card>
        </div>
      </div>

      <Card className="mt-6" title="Stock batches: paid back and profit">
        <div className="overflow-x-auto"><table className="t w-full min-w-[860px]">
          <thead><tr><th>Invoice</th><th className="r">Cost / item</th><th className="r">Sell at for {pct(x.target)}</th><th>Sold</th><th className="r">Brought in (after fees)</th><th>Paid back</th><th className="r">Margin on sold</th><th className="r">If the rest sells at today's prices</th></tr></thead>
          <tbody>{[...x.batches].reverse().map(b => {
            const back = Math.min(1, b.cost ? b.net / b.cost : 0);
            return (
              <tr key={b.id}>
                <td><Link href={`/stock/${b.id}`} className="font-semibold underline-offset-2 hover:underline">{b.supplier}</Link><div className="text-[12px] text-taupe">{b.invoice_no} · {fmtDate(b.date)} · {m0(b.cost)}</div></td>
                <td className="r num">{m2(b.unitCost)}</td>
                <td className="r num font-bold">{m2(x.reqAov(b.unitCost))}</td>
                <td className="text-[13px]">{b.sold.toLocaleString('en-GB')} of {b.units.toLocaleString('en-GB')}<div className="mt-1 h-1.5 w-28 rounded-full bg-paper"><div className="h-full rounded-full bg-taupe" style={{ width: `${(b.sold / Math.max(1, b.units)) * 100}%` }} /></div></td>
                <td className="r num">{m0(b.net)}</td>
                <td className="text-[13px]">{b.paidBackOn ? <Badge tone="good">Paid back {fmtDate(b.paidBackOn)}</Badge> : <><span>{pct(back)}</span><div className="mt-1 h-1.5 w-24 rounded-full bg-paper"><div className="h-full rounded-full bg-gold" style={{ width: `${back * 100}%` }} /></div></>}
                  {b.paidBackOn && b.profitSoFar > 0 && <div className="mt-1 text-good">+{m0(b.profitSoFar)} profit since</div>}</td>
                <td className={`r font-bold ${b.sold ? (b.marginOnSold >= x.target ? 'text-good' : b.marginOnSold < 0 ? 'text-red' : '') : 'text-taupe'}`}>{b.sold ? pct(b.marginOnSold) : '—'}</td>
                <td className={`r num font-semibold ${b.projected < 0 ? 'text-red' : ''}`}>{m0(b.projected)} <span className="text-[12px] font-normal text-taupe">({pct(b.projectedMargin)})</span></td>
              </tr>);
          })}</tbody></table></div>
        <p className="mt-2 text-[12px] text-taupe">Oldest stock is treated as sold first. "Paid back" is when what that batch brought in, after fees, covered what you paid for it. Everything after that is profit on the batch, which is your way of looking at it.</p>
      </Card>

      <Card className="mt-6" title="Week by week">
        <div className="overflow-x-auto"><table className="t w-full min-w-[640px]"><thead><tr><th>Week of</th><th className="r">Streams</th><th className="r">Items</th><th className="r">Sales</th><th>£ per item</th><th className="r">Margin</th><th className="r">Profit</th></tr></thead>
          <tbody>{[...x.weeks].reverse().map(w => (
            <tr key={w.label}><td>{fmtDate(w.label)}</td><td className="r">{w.streams}</td><td className="r">{w.items.toLocaleString('en-GB')}</td><td className="r num">{m0(w.gross)}</td>
              <td><div className="flex items-center gap-2"><div className="h-2 w-28 rounded-full bg-paper"><div className="h-full rounded-full bg-ink" style={{ width: `${(w.aov / topWeek) * 100}%` }} /></div><span className="num text-[13px] font-semibold">{m2(w.aov)}</span></div></td>
              <td className={`r font-bold ${w.margin >= x.target ? 'text-good' : w.margin < 0 ? 'text-red' : ''}`}>{pct(w.margin)}</td><td className="r num">{m0(w.profit)}</td></tr>))}</tbody></table></div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <GroupTable title="By stream length" rows={x.dur} target={x.target} />
        <GroupTable title="By start time" rows={x.tod} target={x.target} />
        <GroupTable title="By day" rows={x.dow} target={x.target} />
        <GroupTable title="By selling speed" rows={x.pace} target={x.target} />
      </div>

      <Card className="mt-6" title="Every stream, costed by batch">
        <div className="overflow-x-auto"><table className="t w-full min-w-[900px]"><thead><tr><th>Date</th><th>Stream</th><th className="r">Length</th><th className="r">Items</th><th className="r">Sales</th><th className="r">£ / item</th><th className="r">Stock cost</th><th className="r">Fees</th><th className="r">Profit</th><th className="r">Margin</th></tr></thead>
          <tbody>{[...x.rows].reverse().map(r => {
            const mg = x.basis === 'stock' ? r.marginStock : r.marginFees;
            return (
              <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.date)}</td><td><Link href={`/sales/${r.id}`} className="font-semibold hover:underline">{r.title}</Link><div className="text-[12px] text-taupe">{r.platform === 'whatnot' ? 'Whatnot · ' : ''}{r.batches.join(', ') || '—'}</div></td>
                <td className="r">{r.mins ? `${Math.floor(r.mins / 60)}h${String(r.mins % 60).padStart(2, '0')}` : '—'}</td><td className="r">{r.items}</td><td className="r num">{m0(r.gross)}</td><td className="r num font-semibold">{m2(r.aov)}</td>
                <td className="r num">{m0(r.cogs)}</td><td className="r num">{m0(r.fees)}{r.feesEstimated && <span className="text-taupe">*</span>}</td>
                <td className={`r num font-semibold ${r.profit < 0 ? 'text-red' : ''}`}>{m0(r.profit)}</td>
                <td className="r"><span className={`rounded-full px-2 py-0.5 text-[13px] font-bold ${mg >= x.target ? 'bg-good/15 text-good' : mg < 0 ? 'bg-red/10 text-red' : 'bg-gold/20 text-ink'}`}>{pct(mg)}</span></td></tr>);
          })}</tbody></table></div>
        <p className="mt-2 text-[12px] text-taupe">*Fees estimated at {pct(x.feeRate)} until the stream's settlement is entered. Wholesale deals use stock too and are included in the batch figures above.</p>
      </Card>
    </>
  );
}
