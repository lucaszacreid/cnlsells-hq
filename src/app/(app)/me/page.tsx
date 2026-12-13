import { BRAND } from '@/lib/brand';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { gbp } from '@/lib/money';
import { addDays, daysBetween, fmtDate, fmtMonth, monthEnd, monthStart, today } from '@/lib/dates';
import { Card, Badge, Empty, Stat } from '@/components/ui';

export const dynamic = 'force-dynamic';
const longDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export default async function Me() {
  const u = await requireUser();
  const sql = db();
  const t = today();
  const [p] = await sql`select * from people where user_id = ${u.id}`;
  const first = u.name.split(' ')[0];
  if (!p) return (
    <div className="mx-auto max-w-xl"><h1 className="display text-5xl">Hi {first}</h1>
      <Card className="mt-6"><Empty>Your login isn't linked to the rota yet. Ask the team to link it for you.</Empty></Card></div>);

  const upcoming = await sql`select * from rota where person_id = ${p.id} and shift_id is null and date >= ${t} order by date, start_time limit 20`;
  const worked = await sql`select * from shifts where person_id = ${p.id} order by date desc, id desc limit 40`;
  const ms = monthStart(t), me = monthEnd(t);
  const [mo] = await sql`select coalesce(sum(hours),0)::float hours, coalesce(sum(pay_pence),0)::bigint pay from shifts where person_id = ${p.id} and date between ${ms} and ${me}`;
  const [owed] = await sql`select coalesce(sum(pay_pence),0)::bigint t, count(*)::int n from shifts where person_id = ${p.id} and not paid`;
  const taxStart = t.slice(5) >= '04-06' ? `${t.slice(0, 4)}-04-06` : `${Number(t.slice(0, 4)) - 1}-04-06`;
  const [yr] = await sql`select coalesce(sum(hours),0)::float hours, coalesce(sum(pay_pence),0)::bigint pay from shifts where person_id = ${p.id} and date >= ${taxStart}`;
  const next = upcoming[0];
  const n = next ? daysBetween(t, next.date) : 0;

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="display text-5xl leading-none sm:text-6xl">Hi {first}</h1>
      <p className="mt-2 text-[15px] text-ink2">Your shifts, hours and pay at {BRAND.name}.</p>

      <section className="mt-6 overflow-hidden rounded-3xl bg-ink text-white">
        <div className="p-6 sm:p-8">
          <div className="text-sm font-semibold text-taupe-l">Your next shift</div>
          {next ? <>
            <div className="display mt-2 text-4xl leading-none sm:text-5xl">{n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : longDay(next.date)}</div>
            <div className="num mt-3 text-2xl font-extrabold">{next.start_time}{next.end_time && ` – ${next.end_time}`}</div>
            {n > 1 ? null : <div className="mt-1 text-taupe-l">{longDay(next.date)}</div>}
            {next.notes && <div className="mt-3 inline-block rounded-full bg-white/10 px-3 py-1 text-sm">{next.notes}</div>}
          </> : <div className="mt-2 text-2xl font-bold">Nothing booked yet</div>}
        </div>
      </section>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Stat label={`Hours in ${fmtMonth(t).split(' ')[0]}`} value={Number(mo.hours).toLocaleString('en-GB')} />
        <Stat label={`Earned in ${fmtMonth(t).split(' ')[0]}`} value={gbp(Number(mo.pay))} />
        <Stat label="Waiting to be paid" value={gbp(Number(owed.t))} tone={Number(owed.t) ? 'warn' : 'good'} sub={Number(owed.n) ? `${owed.n} shift${owed.n > 1 ? 's' : ''}` : 'all paid'} />
        <Stat label="Earned since 6 April" value={gbp(Number(yr.pay))} sub={`${Number(yr.hours).toLocaleString('en-GB')} hours this tax year`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Coming up">
          {upcoming.length === 0 ? <p className="text-sm text-ink2">No shifts booked.</p> : (
            <ul className="divide-y divide-line">{upcoming.map((r: any) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                <div><b>{shortDay(r.date)}</b>{r.notes && <div className="text-[13px] text-taupe">{r.notes}</div>}</div>
                <span className="num font-bold">{r.start_time}{r.end_time && `–${r.end_time}`}</span>
              </li>))}</ul>)}
        </Card>
        <Card title="Shifts worked">
          {worked.length === 0 ? <p className="text-sm text-ink2">No hours recorded yet.</p> : (
            <ul className="divide-y divide-line">{worked.map((s: any) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                <div><b>{fmtDate(s.date)}</b> <span className="text-[13px] text-taupe">{Number(s.hours)} hrs{s.notes && ` · ${s.notes}`}</span></div>
                <span className="flex items-center gap-2"><b className="num">{gbp(Number(s.pay_pence))}</b>{s.paid ? <Badge tone="good">Paid</Badge> : <Badge tone="warn">Due</Badge>}</span>
              </li>))}</ul>)}
        </Card>
      </div>
      <p className="mt-6 text-[13px] text-taupe">Something not right? Speak to the team and they'll update it. As a freelancer, you're responsible for your own tax on what you earn. Keep a note of these totals for your Self Assessment.</p>
    </div>
  );
}
