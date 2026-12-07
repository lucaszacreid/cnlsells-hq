import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { baseline, forecast } from '@/lib/forecast';
import { gbp, pounds, toPence } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { Card, Field } from '@/components/ui';
import { Submit } from '@/components/client';
import { CashChart } from '@/components/Charts';

export const dynamic = 'force-dynamic';

async function saveCash(f: FormData) {
  'use server';
  await requireUser('owner');
  await db()`update settings set cash_balance_pence = ${toPence(f.get('cash'))}, cash_balance_date = ${today()} where id = 1`;
  revalidatePath('/forecast');
}
const g = (p: number) => gbp(Math.round(p), { dp: false });
const g2 = (p: number) => gbp(Math.round(p));
const d = (s: string | null) => (s ? fmtDate(s).replace(/ \d{4}$/, '') : '—');

export default async function Forecast({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser('owner');
  const q = await searchParams;
  const b = await baseline();
  const num = (k: string) => (q[k] != null && q[k] !== '' ? Number(String(q[k]).replace(/[£,%\s]/g, '')) : null);
  const inp = {
    weeks: Math.min(52, Math.max(4, num('w') ?? 13)),
    aov: num('aov') != null ? Math.round(num('aov')! * 100) : Math.round(b.aov),
    pace: num('pace') ?? Math.round(b.pace),
    feeRate: num('fee') != null ? num('fee')! / 100 : b.feeRate,
    lagDays: num('lag') ?? 7,
    buyPerWeek: num('buy') != null ? Math.round(num('buy')! * 100) : 0,
    cash: Number(b.s.cash_balance_pence) || 0,
  };
  const f = await forecast(inp);
  const changed = ['w', 'aov', 'pace', 'fee', 'lag', 'buy'].some(k => q[k]);
  const bad = f.flags.filter(x => x.level === 'bad').length, warn = f.flags.filter(x => x.level === 'warn').length;
  const tone = { bad: 'border-red bg-[#f9e2e0] text-red', warn: 'border-gold bg-[#fbefcf] text-[#6b4c00]', info: 'border-line bg-white text-ink' };
  const icon = { bad: '!', warn: '?', info: 'i' };
  const maxStock = Math.max(1, ...f.weeks.map(w => w.stockStart + w.arriving));
  return (
    <>
      <section className="-mx-4 -mt-6 bg-ink px-4 pb-8 pt-8 text-white sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-10 lg:px-10 lg:pt-12">
        <h1 className="display text-5xl leading-none sm:text-6xl">Forecast</h1>
        <p className="mt-4 max-w-4xl text-[19px] leading-relaxed text-[#e9e3d6]">
          Selling <b className="text-white">{inp.pace.toLocaleString('en-GB')} items a week</b> at <b className="text-white">{g2(inp.aov)}</b> each, the next {inp.weeks} weeks could bring in <b className="text-white">{g(f.totals.revenue)}</b> and <b className={f.totals.profit >= 0 ? 'text-[#7fd49b]' : 'text-[#ff8a80]'}>{g(f.totals.profit)} profit</b>.
          {' '}You have <b className="text-white">{f.allStock.toLocaleString('en-GB')} items</b> on hand and on order, worth about <b className="text-white">{g(f.sellAllRevenue)}</b> if they all sell at that price ({g(f.sellAllProfit)} profit){f.lastSoldOut ? <>, selling out around <b className="text-white">{d(f.lastSoldOut)}</b></> : <>, which takes longer than {inp.weeks} weeks at this pace</>}.
          {f.restockUnits > 0 && <> To keep selling at this pace you'd need about <b className="text-white">{f.restockUnits.toLocaleString('en-GB')} more items</b> (≈{g(f.restockCost)} at your {g2(b.blended)} blended cost), which could add <b className="text-white">{g(f.restockRevenue)}</b> in sales and <b className="text-[#7fd49b]">{g(f.restockProfit)}</b> profit after fees.</>}
          {' '}Cash is lowest at <b className={f.low.cash < 0 ? 'text-[#ff8a80]' : 'text-white'}>{g(f.low.cash)}</b> in the week of {f.low.label}.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[[`Revenue, next ${inp.weeks} weeks`, g(f.totals.revenue), `${Math.round(f.totals.sold).toLocaleString('en-GB')} items`],
            [`Profit, next ${inp.weeks} weeks`, g(f.totals.profit), 'after stock, fees, overheads, team'],
            ['If all stock sells', g(f.sellAllRevenue), `${g(f.sellAllProfit)} profit`],
            ['Lowest cash', g(f.low.cash), `week of ${f.low.label}`]].map(([l, v, s], i) => (
            <div key={i} className={`rounded-2xl p-4 ${i === 3 && f.low.cash < 0 ? 'bg-red' : 'bg-white/10'}`}><div className="text-[13px] text-taupe-l">{l}</div><div className="display num text-4xl">{v}</div><div className="text-[13px] text-taupe-l">{s}</div></div>))}
        </div>
      </section>

      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title={f.flags.length ? `Things to check (${f.flags.length})` : 'Things to check'} actions={f.flags.length ? <span className="text-sm text-ink2">{bad} serious · {warn} to look at</span> : null}>
          {f.flags.length === 0 ? <p className="font-semibold text-good">Nothing looks off. The numbers add up.</p> : (
            <ul className="space-y-3">{f.flags.map((x, i) => (
              <li key={i} className={`flex gap-3 rounded-xl border-2 p-3 ${tone[x.level]}`}>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-current/10 font-extrabold">{icon[x.level]}</span>
                <div className="min-w-0 text-ink"><div className="font-extrabold">{x.title}</div><div className="text-[14px] text-ink2">{x.detail}</div>{x.href && <Link href={x.href} className="mt-1 inline-block text-[13px] font-bold underline">Sort it</Link>}</div>
              </li>))}</ul>)}
        </Card>
        <div className="space-y-6">
          <Card title="What if…">
            <form className="grid grid-cols-2 gap-3">
              <Field label="Weeks ahead"><select name="w" defaultValue={String(inp.weeks)}>{[4, 8, 13, 26, 52].map(n => <option key={n} value={n}>{n}{n === 13 ? ' (3 months)' : n === 26 ? ' (6 months)' : ''}</option>)}</select></Field>
              <Field label="Items sold per week"><input name="pace" inputMode="numeric" defaultValue={inp.pace} /></Field>
              <Field label="AOV (£ per item)"><input name="aov" inputMode="decimal" defaultValue={pounds(inp.aov)} /></Field>
              <Field label="Platform fees %"><input name="fee" inputMode="decimal" defaultValue={(inp.feeRate * 100).toFixed(1)} /></Field>
              <Field label="Days until sales hit the bank"><input name="lag" inputMode="numeric" defaultValue={inp.lagDays} /></Field>
              <Field label="New stock buying £/week"><input name="buy" inputMode="decimal" defaultValue={inp.buyPerWeek ? pounds(inp.buyPerWeek) : ''} placeholder="0" /></Field>
              <button className="col-span-2 min-h-11 rounded-xl bg-ink font-bold text-white">Recalculate</button>
            </form>
            <p className="mt-3 text-[13px] text-ink2">Starting points from your data: <b>{Math.round(b.pace)}</b> items/week (last 4 weeks), <b>{g2(b.aov)}</b> AOV (last 60 days, TikTok + Whatnot), fees <b>{(b.feeRate * 100).toFixed(1)}%</b> ({b.feeSource}).{changed && <> <Link href="/forecast" className="font-bold underline">Reset to my data</Link></>}</p>
          </Card>
          <Card title="Cash in the bank today">
            <form action={saveCash} className="flex flex-wrap items-end gap-3">
              <Field label="Balance £" className="min-w-40 flex-1"><input name="cash" inputMode="decimal" defaultValue={pounds(inp.cash)} /></Field>
              <Submit>Update</Submit>
            </form>
            <p className="mt-2 text-[13px] text-taupe">Last updated {b.s.cash_balance_date ? fmtDate(b.s.cash_balance_date) : 'never'}.</p>
          </Card>
        </div>
      </div>

      <Card title="Your stock, batch by batch" className="mt-6">
        <p className="mb-3 text-sm text-ink2">Stock on hand sells first, then each order as it arrives. Each batch is valued at your AOV ({g2(inp.aov)}) less platform fees and its share of running costs ({g2(f.runPerItem)} an item).</p>
        <div className="overflow-x-auto"><table className="t">
          <thead><tr><th>Batch</th><th>Arrives</th><th className="r">Items</th><th className="r">Cost each</th><th className="r">Breakeven</th><th className="r">Cost</th><th className="r">Could sell for</th><th className="r">Profit</th><th className="r">Return</th><th>Selling</th></tr></thead>
          <tbody>{f.batches.map((x, i) => {
            const be = (x.cpu + f.runPerItem) / Math.max(0.01, 1 - inp.feeRate);
            return (
              <tr key={i}>
                <td>{x.id ? <Link href={`/stock/${x.id}`} className="font-bold hover:underline">{x.label}</Link> : <b>{x.label}</b>}{x.owed > 0 && <div className="text-[12px] font-semibold text-red">{g(x.owed)} to pay{x.due ? ` by ${d(x.due)}` : ''}</div>}</td>
                <td className="whitespace-nowrap">{x.id ? d(x.arrive) : 'now'}{x.arriveGuessed && <span className="text-[12px] text-[#8a6200]"> (guess)</span>}</td>
                <td className="r">{Math.round(x.units).toLocaleString('en-GB')}</td><td className="r">{g2(x.cpu)}</td>
                <td className={`r ${inp.aov < be ? 'font-bold text-red' : ''}`}>{g2(be)}</td>
                <td className="r">{g(x.cost)}</td><td className="r">{g(x.revenue)}</td>
                <td className={`r font-extrabold ${x.profit < 0 ? 'text-red' : 'text-good'}`}>{g(x.profit)}</td>
                <td className="r">{x.cost ? `${Math.round(x.roi * 100)}%` : '—'}</td>
                <td className="whitespace-nowrap text-[13px]">{x.firstSale ? `${d(x.firstSale)} → ${x.soldOut ? d(x.soldOut) : 'beyond ' + inp.weeks + ' wks'}` : `not reached in ${inp.weeks} wks`}</td>
              </tr>);
          })}
            <tr className="font-extrabold"><td>All stock</td><td></td><td className="r">{Math.round(f.allStock).toLocaleString('en-GB')}</td><td></td><td></td><td className="r">{g(f.batches.reduce((s, x) => s + x.cost, 0))}</td><td className="r">{g(f.sellAllRevenue)}</td><td className={`r ${f.sellAllProfit < 0 ? 'text-red' : 'text-good'}`}>{g(f.sellAllProfit)}</td><td></td><td></td></tr>
          </tbody></table></div>
        <p className="mt-2 text-[12px] text-taupe">Breakeven = what an item must sell for to cover its cost, platform fees and running costs. Return = profit ÷ what the stock cost.</p>
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Cash in the bank, week by week"><CashChart data={f.weeks.map(w => ({ label: w.label, cash: w.cash }))} /></Card>
        <Card title="Stock level, week by week">
          <div className="flex h-72 items-end gap-1">{f.weeks.map(w => (
            <div key={w.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${w.label}: ${Math.round(w.stockStart)} in stock, ${Math.round(w.arriving)} arriving, ${Math.round(w.sold)} sold`}>
              <div className="w-full rounded-t bg-gold" style={{ height: `${(w.arriving / maxStock) * 100}%` }} />
              <div className={`w-full ${w.short > 0 ? 'bg-red' : 'bg-ink'}`} style={{ height: `${(w.stockStart / maxStock) * 100}%`, minHeight: w.short > 0 ? 3 : 0 }} />
            </div>))}</div>
          <div className="mt-2 flex justify-between text-[11px] text-taupe"><span>{f.weeks[0]?.label}</span><span>{f.weeks.at(-1)?.label}</span></div>
          <div className="mt-2 flex flex-wrap gap-4 text-[13px]"><span><i className="mr-1 inline-block h-2.5 w-2.5 bg-ink" />In stock</span><span><i className="mr-1 inline-block h-2.5 w-2.5 bg-gold" />Arriving that week</span><span><i className="mr-1 inline-block h-2.5 w-2.5 bg-red" />Running short</span></div>
        </Card>
      </div>

      <Card title="Week by week" className="mt-6">
        <div className="overflow-x-auto"><table className="t">
          <thead><tr><th>Week of</th><th className="r">In stock</th><th className="r">Arriving</th><th className="r">Sold</th><th className="r">Sales</th><th className="r">Cash in</th><th className="r">Wholesale in</th><th className="r">Stock bills</th><th className="r">Overheads</th><th className="r">Team + other</th><th className="r">Cash at end</th></tr></thead>
          <tbody>{f.weeks.map(w => (
            <tr key={w.start}><td className="whitespace-nowrap font-bold">{w.label}</td><td className="r">{Math.round(w.stockStart)}</td><td className="r">{w.arriving ? Math.round(w.arriving) : '—'}</td>
              <td className={`r ${w.short > 0.5 ? 'font-bold text-red' : ''}`}>{Math.round(w.sold)}{w.short > 0.5 && <span className="text-[11px]"> (−{Math.round(w.short)})</span>}</td>
              <td className="r">{g(w.revenue)}</td><td className="r text-good">{w.cashIn ? g(w.cashIn) : '—'}</td><td className="r text-good">{w.wholesaleIn ? g(w.wholesaleIn) : '—'}</td>
              <td className="r">{w.stockOut ? <span className="font-bold text-red">−{g(w.stockOut)}</span> : '—'}</td><td className="r">{w.overheads ? '−' + g(w.overheads) : '—'}</td>
              <td className="r">{w.team + w.other + w.buying ? '−' + g(w.team + w.other + w.buying) : '—'}</td>
              <td className={`r font-extrabold ${w.cash < 0 ? 'text-red' : ''}`}>{g(w.cash)}</td></tr>))}</tbody>
        </table></div>
        <p className="mt-2 text-[12px] text-taupe">Sales turn into cash {inp.lagDays} days later, after {(inp.feeRate * 100).toFixed(1)}% fees. Team + other = your average weekly team pay and non-regular expenses over the last 8 weeks. Stock bills = unpaid stock invoices on their due date.</p>
      </Card>
    </>
  );
}
