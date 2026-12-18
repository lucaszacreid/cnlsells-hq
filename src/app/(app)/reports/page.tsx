import Link from 'next/link';
import { ACCOUNTANT } from '@/lib/brand';
import { requireUser } from '@/lib/auth';
import { getSettings, financialYear, totals } from '@/lib/finance';
import { gbp, pct } from '@/lib/money';
import { addMonths, fmtDate, fmtMonth, monthEnd, monthStart, today } from '@/lib/dates';
import { ACADEMY } from '@/lib/mode';
import { PageHeader, Card, Field, Btn } from '@/components/ui';
import { PrintButton } from '@/components/PrintButton';

export const dynamic = 'force-dynamic';

export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireUser('owner');
  const s = await getSettings();
  const t = today(), fy = financialYear(s, t), lastFy = financialYear(s, addMonths(fy.start, -1));
  const q = await searchParams;
  const from = q.from || fy.start, to = q.to || fy.end;
  const r = await totals(from, to);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthStart(t), -i));
  const quick = [['This month', monthStart(t), monthEnd(t)], ['Last month', addMonths(monthStart(t), -1), monthEnd(addMonths(monthStart(t), -1))], ['This financial year', fy.start, fy.end], ['Last financial year', lastFy.start, lastFy.end]];
  const line = (l: string, v: number, o: { bold?: boolean; neg?: boolean; indent?: boolean } = {}) => (
    <tr className={o.bold ? 'font-extrabold' : ''}><td className={o.indent ? 'pl-6' : ''}>{l}</td><td className={`r ${o.bold ? 'text-[17px]' : ''}`}>{o.neg && v ? '(' + gbp(v) + ')' : gbp(v)}</td></tr>);
  return (
    <>
      <PageHeader title="Reports & statements" sub={`Profit and loss for any period, month-end statements for ${ACCOUNTANT}, and a full CSV of every transaction.`} actions={<PrintButton />} />
      <div className="no-print mb-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Month-end statements">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{months.map(m => <Link key={m} href={`/reports/statement/${m.slice(0, 7)}`} className="rounded-xl border border-line px-3 py-2 text-sm font-bold hover:bg-paper">{fmtMonth(m)}</Link>)}</div>
        </Card>
        <Card title="Choose a period">
          <div className="mb-4 flex flex-wrap gap-2">{quick.map(([l, a, b]) => <Link key={l} href={`/reports?from=${a}&to=${b}`} className={`rounded-full px-3 py-1.5 text-sm font-bold ${from === a && to === b ? 'bg-ink text-white' : 'border border-line'}`}>{l}</Link>)}</div>
          <form className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="From"><input type="date" name="from" defaultValue={from} /></Field>
            <Field label="To"><input type="date" name="to" defaultValue={to} /></Field>
            <button className="col-span-2 min-h-11 rounded-xl border-2 border-ink px-4 font-bold sm:col-span-1">Show</button>
          </form>
          <div className="mt-4"><Btn href={`/api/export?from=${from}&to=${to}`} variant="light">Download all transactions (CSV)</Btn></div>
        </Card>
      </div>
      <Card title={`Profit & loss: ${fmtDate(from)} to ${fmtDate(to)}`}>
        <table className="t max-w-2xl"><tbody>
          {ACADEMY ? <>
            {line('Fees (monthly, camps and other charges)', r.academyFees, { indent: true })}
            {line('Total income', r.gross, { bold: true })}
          </> : <>
          {line('TikTok Shop sales', r.auctionGross, { indent: true })}
          {line('Whatnot sales', r.whatnot, { indent: true })}
          {line('Wholesale sales', r.wholesale, { indent: true })}
          {line('Total sales', r.gross, { bold: true })}
          {line('Platform fees & commission (TikTok, Whatnot)', r.fees, { neg: true, indent: true })}
          {line('Shipping / label costs', r.shipping, { neg: true, indent: true })}
          {line('Refunds', r.refunds, { neg: true, indent: true })}
          {line('Net sales', r.netSales, { bold: true })}
          {line('Cost of stock sold', r.cogs, { neg: true, indent: true })}
          </>}
          {!ACADEMY && line(`Gross profit (${pct(r.grossProfit, r.gross)} of sales)`, r.grossProfit, { bold: true })}
          {r.byCategory.map(c => line(c.category, c.total, { neg: true, indent: true }))}
          {line(ACADEMY ? 'Coaches (sessions logged)' : 'Freelancers & casual staff (hours logged)', r.labour, { neg: true, indent: true })}
          {line('Net profit before tax', r.netProfit, { bold: true })}
        </tbody></table>
        {!ACADEMY && r.noCogs + r.wholesaleNoCost > 0 && <p className="mt-4 text-sm font-semibold text-[#8a6200]">{r.noCogs + r.wholesaleNoCost} sale(s) have no stock cost recorded, so profit is overstated. Add the cost on each stream or wholesale deal.</p>}
        <p className="mt-4 text-[13px] text-taupe">Management figures for running the business. Your statutory accounts and Corporation Tax are prepared by {ACCOUNTANT} and may differ (e.g. year-end stock valuation, depreciation, director pay).</p>
      </Card>
    </>
  );
}
