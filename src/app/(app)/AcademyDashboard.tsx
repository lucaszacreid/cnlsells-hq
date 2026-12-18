import Link from 'next/link';
import { BRAND } from '@/lib/brand';
import { db } from '@/lib/db';
import { getSettings, totals, financialYear } from '@/lib/finance';
import { deadlines } from '@/lib/deadlines';
import { fees, kindLabel } from '@/lib/academy';
import { gbp } from '@/lib/money';
import { today, fmtDate, monthStart, monthEnd, addDays } from '@/lib/dates';
import { PageHeader, Card, Stat, Btn, Badge, Grid, Empty } from '@/components/ui';

export async function AcademyDashboard() {
  const s = await getSettings();
  const t = today(), ms = monthStart(t), me = monthEnd(t), fy = financialYear(s, t);
  const [month, year, owed, dl, [pc], sess, [bk], [nr]] = await Promise.all([
    totals(ms, me), totals(fy.start, fy.end), fees('f.paid_pence < f.amount_pence'), deadlines(s),
    db()`select count(*) filter (where status = 'active')::int active, count(*) filter (where status = 'trial')::int trial, count(*) filter (where status = 'active' and joined >= ${ms})::int new from players`,
    db()`select s.id, s.date::text date, s.kind, s.start_time, s.venue, g.name group_name from academy_sessions s left join academy_groups g on g.id = s.group_id where s.date between ${t} and ${addDays(t, 7)} order by s.date, s.start_time limit 10`,
    db()`select (select balance_pence from bank_txns where balance_pence is not null order by date desc, id desc limit 1) bal, (select coalesce(sum(amount_pence),0) from bank_txns)::bigint net, (select max(date)::text from bank_txns) last, (select count(*) from bank_txns)::int n`,
    db()`select count(*)::int n from academy_sessions s where s.date < ${t} and s.date >= ${addDays(t, -30)} and not exists (select 1 from attendance a where a.session_id = s.id)`,
  ]);
  const arrears = owed.reduce((a, f) => a + f.owed, 0), overdue = owed.filter(f => f.due_date && f.due_date < t);
  const bankBal = bk.n ? Number(bk.bal ?? bk.net) : null;
  const upcoming = dl.filter(d => !d.done && d.date >= addDays(t, -14)).slice(0, 5);
  return (
    <>
      <PageHeader title="Dashboard" sub={<>How {BRAND.name} is doing this month.</>}
        actions={<><Btn href="/sessions">Take a register</Btn><Btn href="/players#add" variant="light">+ Player</Btn><Btn href="/fees" variant="light">Fees</Btn><Btn href="/expenses" variant="light">+ Expense</Btn></>} />
      <Grid>
        <Stat tone="dark" label="Active players" value={pc.active} sub={`${pc.new} joined this month · ${pc.trial} on trial`} />
        <Stat label="Fees this month" value={gbp(month.academyFees, { dp: false })} sub={`${gbp(month.academyFeesPaid, { dp: false })} collected so far`} />
        <Stat label="Owed to you" value={gbp(arrears, { dp: false })} tone={overdue.length ? 'bad' : arrears ? 'warn' : 'good'} sub={overdue.length ? <Link href="/fees?f=owed" className="font-bold text-red underline">{overdue.length} overdue</Link> : 'nothing overdue'} />
        {bankBal != null ? <Stat label="Bank" value={gbp(bankBal, { dp: false })} tone={bankBal >= 0 ? 'good' : 'bad'} sub={`at ${fmtDate(bk.last)}`} />
          : <Stat label="Profit this year" value={gbp(year.netProfit, { dp: false })} tone={year.netProfit >= 0 ? 'good' : 'bad'} sub="fees minus costs and coaches" />}
      </Grid>
      <div className="mt-4"><Grid cols={3}>
        <Stat label="Costs this month" value={gbp(month.expenses + month.labour, { dp: false })} sub={`expenses ${gbp(month.expenses, { dp: false })} · coaches ${gbp(month.labour, { dp: false })}`} />
        <Stat label="Profit this month" value={gbp(month.netProfit, { dp: false })} tone={month.netProfit >= 0 ? 'good' : 'bad'} sub={<Link href="/money" className="underline">money in & out</Link>} />
        <Stat label="Registers missing" value={nr.n} tone={nr.n ? 'warn' : 'good'} sub="past sessions in the last 30 days" />
      </Grid></div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Next 7 days" actions={<Btn href="/sessions" variant="light">All sessions</Btn>}>
          {sess.length === 0 ? <Empty>Nothing scheduled. On <Link href="/sessions" className="underline">Sessions</Link>, press “+ This week's training”.</Empty> : (
            <table className="t"><tbody>{sess.map((x: any) => <tr key={x.id}><td><Link href={`/sessions/${x.id}`} className="font-bold underline-offset-2 hover:underline">{fmtDate(x.date)}</Link></td><td>{kindLabel(x.kind)}{x.group_name ? ` · ${x.group_name}` : ''}</td><td className="text-ink2">{x.start_time}{x.venue ? ` · ${x.venue}` : ''}</td></tr>)}</tbody></table>)}
        </Card>
        <Card title="Deadlines" actions={<Btn href="/deadlines" variant="light">All</Btn>}>
          {upcoming.length === 0 ? <p className="text-ink2">Nothing coming up.</p> : <ul className="divide-y divide-line">{upcoming.map((d, i) => <li key={i} className="flex justify-between gap-3 py-2"><span>{d.title}</span><Badge tone={d.date < t ? 'bad' : 'plain'}>{fmtDate(d.date)}</Badge></li>)}</ul>}
        </Card>
      </div>
    </>
  );
}
