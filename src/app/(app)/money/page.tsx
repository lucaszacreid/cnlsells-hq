import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings, financialYear, totals } from '@/lib/finance';
import { gbp, pct } from '@/lib/money';
import { fmtDate, today, addMonths, monthStart, parse } from '@/lib/dates';
import { PageHeader, Card, Grid, Stat } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Money({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireUser('owner');
  const { p = 'fy' } = await searchParams;
  const s = await getSettings();
  const t = today(), fy = financialYear(s, t);
  const r = p === 'month' ? { from: monthStart(t), to: t, label: 'this month' } : p === 'all' ? { from: '2000-01-01', to: '2999-12-31', label: 'all time' } : { from: fy.start, to: fy.end, label: `this financial year (${fmtDate(fy.start)} – ${fmtDate(fy.end)})` };
  const tt = await totals(r.from, r.to);
  const start = addMonths(monthStart(t), -11);
  const rows = await db()`with m as (select to_char(generate_series(${start}::date, ${monthStart(t)}::date, '1 month'), 'YYYY-MM') m)
    select m.m,
      (select coalesce(sum(amount_pence),0) from player_fees where to_char(date,'YYYY-MM') = m.m)::bigint charged,
      (select coalesce(sum(paid_pence),0) from player_fees where to_char(paid_date,'YYYY-MM') = m.m)::bigint collected,
      (select coalesce(sum(amount_pence),0) from expenses where to_char(date,'YYYY-MM') = m.m)::bigint costs,
      (select coalesce(sum(pay_pence),0) from shifts where to_char(date,'YYYY-MM') = m.m)::bigint coaches,
      (select count(distinct player_id) from player_fees where to_char(date,'YYYY-MM') = m.m)::int players
    from m order by m.m desc`;
  const N = (x: any) => Number(x) || 0;
  const tab = (k: string, l: string) => <Link href={k === 'fy' ? '/money' : `/money?p=${k}`} className={`rounded-full px-4 py-2 text-sm font-bold ${p === k ? 'bg-ink text-white' : 'border border-line bg-white'}`}>{l}</Link>;
  const costs = tt.expenses + tt.labour;
  return (
    <>
      <PageHeader title="Money in & out" sub={`Fees against costs, ${r.label}. Fees count in the month they're charged; “collected” is what has actually been paid.`} />
      <div className="mb-5 flex flex-wrap gap-2">{tab('month', 'This month')}{tab('fy', 'Financial year')}{tab('all', 'All time')}</div>
      <Grid>
        <Stat tone="dark" label="Fees charged" value={gbp(tt.academyFees, { dp: false })} sub={`${gbp(tt.academyFeesPaid, { dp: false })} collected`} />
        <Stat label="Costs" value={gbp(costs, { dp: false })} sub={`expenses ${gbp(tt.expenses, { dp: false })} · coaches ${gbp(tt.labour, { dp: false })}`} />
        <Stat label="Profit" value={gbp(tt.netProfit, { dp: false })} tone={tt.netProfit >= 0 ? 'good' : 'bad'} sub={`${pct(tt.netProfit, tt.academyFees)} of fees`} />
        <Stat label="Still to collect" value={gbp(Math.max(0, tt.academyFees - tt.academyFeesPaid), { dp: false })} sub={<Link href="/fees?f=owed" className="underline">see who owes</Link>} />
      </Grid>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card title="Month by month">
          <div className="overflow-x-auto"><table className="t"><thead><tr><th>Month</th><th className="r">Players</th><th className="r">Fees charged</th><th className="r">Collected</th><th className="r">Expenses</th><th className="r">Coaches</th><th className="r">Profit</th></tr></thead><tbody>
            {rows.map((x: any) => { const pr = N(x.charged) - N(x.costs) - N(x.coaches); return (
              <tr key={x.m}><td>{parse(`${x.m}-01`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</td><td className="r">{x.players || '—'}</td><td className="r">{gbp(N(x.charged), { dp: false })}</td><td className="r">{gbp(N(x.collected), { dp: false })}</td><td className="r">{gbp(N(x.costs), { dp: false })}</td><td className="r">{gbp(N(x.coaches), { dp: false })}</td><td className={`r font-bold ${pr < 0 ? 'text-red' : ''}`}>{gbp(pr, { dp: false })}</td></tr>); })}
          </tbody></table></div>
        </Card>
        <Card title="Where the money goes">
          {tt.byCategory.length === 0 && !tt.labour ? <p className="text-ink2">No costs logged yet. Add them on <Link href="/expenses" className="underline">Expenses</Link>, or import your bank statement on <Link href="/bank" className="underline">Bank</Link>.</p> : (
            <table className="t"><tbody>
              {tt.labour > 0 && <tr><td>Coaches</td><td className="r">{gbp(tt.labour, { dp: false })}</td><td className="r text-taupe">{pct(tt.labour, costs)}</td></tr>}
              {tt.byCategory.map(c => <tr key={c.category}><td>{c.category}</td><td className="r">{gbp(c.total, { dp: false })}</td><td className="r text-taupe">{pct(c.total, costs)}</td></tr>)}
            </tbody></table>)}
        </Card>
      </div>
    </>
  );
}
