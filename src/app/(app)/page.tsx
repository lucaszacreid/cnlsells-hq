import { BRAND } from '@/lib/brand';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { getSettings, financialYear, totals, stockPosition, monthly, vatStatus, deals } from '@/lib/finance';
import { deadlines } from '@/lib/deadlines';
import { db } from '@/lib/db';
import { gbp, pct } from '@/lib/money';
import { today, fmtDate, monthStart, monthEnd, addDays, daysBetween } from '@/lib/dates';
import { PageHeader, Card, Stat, Btn, Badge, Grid } from '@/components/ui';
import { MonthlyChart } from '@/components/Charts';
import { ACADEMY } from '@/lib/mode';
import { AcademyDashboard } from './AcademyDashboard';

export const dynamic = 'force-dynamic';

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireUser('owner');
  if (ACADEMY) return <AcademyDashboard />;
  const { p = 'fy' } = await searchParams;
  const s = await getSettings();
  const t = today();
  const fy = financialYear(s, t);
  const range = p === 'month' ? { from: monthStart(t), to: monthEnd(t), label: 'this month' }
    : p === 'all' ? { from: '2000-01-01', to: '2999-12-31', label: 'all time' }
    : { from: fy.start, to: fy.end, label: `this financial year (${fmtDate(fy.start)} – ${fmtDate(fy.end)})` };
  const [tt, stock, months, vat, dl, team] = await Promise.all([
    totals(range.from, range.to), stockPosition(), monthly(12), vatStatus(), deadlines(s),
    db()<{ hours: number; owed: number }[]>`select coalesce(sum(hours),0)::float hours, coalesce(sum(pay_pence) filter (where not paid),0)::bigint owed from shifts where date >= ${monthStart(t)}`,
  ]);
  const upcoming = dl.filter(d => !d.done && d.date >= addDays(t, -14)).slice(0, 6);
  const dueSoon = stock.inv.filter(i => i.owed > 0 && (i.due_date ?? '9999') <= addDays(t, 30)).slice(0, 6);
  const cashFlow = tt.payout + tt.whatnotPayoutIncome + tt.dealPaymentsIn - tt.stockPaid - tt.expensesPaidCash - tt.labourPaid;
  // bank: latest statement balance, or the sum of every imported line (statement from account opening)
  const [bk] = await db()`select (select balance_pence from bank_txns where balance_pence is not null order by date desc, id desc limit 1) bal,
    (select coalesce(sum(amount_pence),0) from bank_txns)::bigint net, (select max(date)::text from bank_txns) last, (select count(*) from bank_txns)::int n`;
  const exp = await db()`select date::text, amount_pence, source from expected_receipts where status = 'expected' order by date`;
  const bankBal = bk.n ? Number(bk.bal ?? bk.net) : null;
  const expTotal = exp.reduce((a: number, e: any) => a + Number(e.amount_pence), 0);
  const custOwed = (await deals(`d.status <> 'cancelled'`)).reduce((a, d) => a + d.owed, 0);

  const tab = (k: string, l: string) => (
    <Link href={k === 'fy' ? '/' : `/?p=${k}`} className={`rounded-full px-4 py-2 text-sm font-bold ${p === k ? 'bg-ink text-white' : 'bg-white text-ink border border-line'}`}>{l}</Link>
  );

  return (
    <>
      <PageHeader title="Dashboard" sub={<>Where {BRAND.name} stands {range.label}.</>}
        actions={<><Btn href="/pick-pack">Pick &amp; Pack</Btn><Btn href="/sales/new" variant="light">+ Stream</Btn><Btn href="/wholesale/new" variant="light">+ Wholesale deal</Btn><Btn href="/stock/new" variant="light">+ Stock invoice</Btn><Btn href="/expenses" variant="light">+ Expense</Btn></>} />
      <div className="mb-5 flex flex-wrap gap-2">{tab('month', 'This month')}{tab('fy', 'Financial year')}{tab('all', 'All time')}</div>

      <Grid>
        <Stat tone="dark" label="Revenue (gross sales)" value={gbp(tt.gross, { dp: false })} sub={`TikTok ${gbp(tt.auctionGross, { dp: false })} · Whatnot ${gbp(tt.whatnot, { dp: false })} · wholesale ${gbp(tt.wholesale, { dp: false })}`} />
        <Stat tone={tt.netProfit >= 0 ? 'good' : 'bad'} label="Net profit" value={gbp(tt.netProfit, { dp: false })} sub={`after stock sold, fees, expenses and team pay`} />
        <Stat label="Gross margin" value={pct(tt.grossProfit, tt.gross)} sub={tt.noCogs + tt.wholesaleNoCost ? <span className="text-red">{tt.noCogs + tt.wholesaleNoCost} sale(s) missing stock cost</span> : 'sales minus fees and stock cost'} />
        <Stat label="Total spend" value={gbp(tt.stockPaid + tt.expenses + tt.labour, { dp: false })} sub={`stock ${gbp(tt.stockPaid, { dp: false })} · expenses ${gbp(tt.expenses, { dp: false })} · team ${gbp(tt.labour, { dp: false })}`} />
      </Grid>
      <div className="mt-4"><Grid>
        <Stat tone={stock.owed ? 'warn' : undefined} label="Owed to suppliers" value={gbp(stock.owed, { dp: false })} sub={stock.overdue.length ? <span className="font-bold text-red">{stock.overdue.length} overdue</span> : 'nothing overdue'} />
        <Stat label="Money tied up in stock" value={gbp(stock.tiedUp, { dp: false })} sub={`${gbp(stock.onHandValue, { dp: false })} on hand (${stock.onHandUnits.toLocaleString('en-GB')} units) + pre-order deposits`} />
        <Stat label="Wholesale customers owe you" value={gbp(custOwed, { dp: false })} tone={custOwed ? 'warn' : undefined} sub={<a href="/wholesale?f=unpaid" className="underline">see unpaid deals</a>} />
        {bankBal != null ? <Stat label="Bank" value={gbp(bankBal, { dp: false })} tone={bankBal >= 0 ? 'good' : 'bad'}
            sub={<>{`at ${fmtDate(bk.last)}`}{exp.length > 0 && <><br /><b>+{gbp(expTotal, { dp: false })}</b> expected{exp.length === 1 ? ` ${fmtDate(exp[0].date)}` : ` (${exp.length} payments)`}</>}</>} />
          : <Stat label="Cash in minus cash out" value={gbp(cashFlow, { dp: false })} tone={cashFlow >= 0 ? 'good' : 'bad'} sub="import your bank statement for the real balance" />}
      </Grid></div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Last 12 months">
          <MonthlyChart data={months} />
        </Card>
        <Card title="VAT threshold" actions={<Badge tone={vat.crossed ? 'bad' : vat.pct > 0.8 ? 'warn' : 'good'}>{vat.crossed ? 'Over' : `${Math.round(vat.pct * 100)}%`}</Badge>}>
          <div className="num text-3xl font-extrabold">{gbp(vat.rolling, { dp: false })}</div>
          <div className="text-sm text-ink2">sales in the last 12 months, of £90,000</div>
          <div className="my-4 h-4 overflow-hidden rounded-full bg-paper"><div className={`h-full rounded-full ${vat.crossed ? 'bg-red' : vat.pct > 0.8 ? 'bg-gold' : 'bg-ink'}`} style={{ width: `${Math.min(100, vat.pct * 100)}%` }} /></div>
          <ul className="space-y-1 text-[14px]">
            <li><b>{gbp(vat.remaining, { dp: false })}</b> left before you must register</li>
            <li>Average pace: <b>{gbp(vat.monthlyAvg, { dp: false })}</b> a month</li>
            <li>{vat.crossed ? <b className="text-red">Register within 30 days of the end of the month you went over.</b> : vat.projected ? <>On current pace you'd reach it around <b>{fmtDate(vat.projected)}</b>.</> : 'Not on course to reach it in the next 3 years.'}</li>
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Coming up" actions={<Link className="text-sm font-bold underline" href="/deadlines">All deadlines</Link>}>
          <ul className="space-y-3">{upcoming.map(d => {
            const n = daysBetween(t, d.date);
            return <li key={d.key} className="flex items-start justify-between gap-3"><span className="text-[14px] font-semibold">{d.title}</span>
              <Badge tone={n < 0 ? 'bad' : n <= 14 ? 'warn' : 'plain'}>{n < 0 ? `${-n}d late` : n === 0 ? 'Today' : fmtDate(d.date)}</Badge></li>;
          })}</ul>
        </Card>
        <Card title="Supplier payments due (30 days)" actions={<Link className="text-sm font-bold underline" href="/stock">Stock</Link>}>
          {dueSoon.length ? <ul className="space-y-3">{dueSoon.map(i => (
            <li key={i.id} className="flex items-start justify-between gap-3"><Link href={`/stock/${i.id}`} className="text-[14px] font-semibold underline-offset-2 hover:underline">{i.supplier}{i.invoice_no && ` · ${i.invoice_no}`}</Link>
              <span className="text-right"><b className="num">{gbp(i.owed)}</b><br /><span className={`text-[12px] ${i.due_date && i.due_date < t ? 'font-bold text-red' : 'text-taupe'}`}>{i.due_date ? fmtDate(i.due_date) : 'no due date'}</span></span></li>
          ))}</ul> : <p className="text-sm text-ink2">Nothing due in the next 30 days.</p>}
        </Card>
        <Card title="Team this month" actions={<Link className="text-sm font-bold underline" href="/team">Hours</Link>}>
          <div className="grid grid-cols-2 gap-3">
            <div><div className="text-sm text-taupe">Hours</div><div className="num text-2xl font-extrabold">{Number(team[0].hours).toLocaleString('en-GB')}</div></div>
            <div><div className="text-sm text-taupe">Unpaid</div><div className="num text-2xl font-extrabold">{gbp(Number(team[0].owed))}</div></div>
          </div>
        </Card>
      </div>
    </>
  );
}
