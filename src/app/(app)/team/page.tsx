import { SITE } from '@/lib/brand';
import { ACCOUNTANT } from '@/lib/brand';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { gbp, pounds } from '@/lib/money';
import { fmtDate, fmtMonth, monthStart, monthEnd, addMonths, addDays, today } from '@/lib/dates';
import { ACADEMY } from '@/lib/mode';
import { PageHeader, Card, Field, Badge, Empty, Stat } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { savePerson, addShift, deleteShift, markPaid, addRota, deleteRota, markWorked, createLogin } from './actions';

export const dynamic = 'force-dynamic';
const day = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export default async function Team({ searchParams }: { searchParams: Promise<{ m?: string; edit?: string; login?: string; err?: string }> }) {
  await requireUser('owner');
  const { m = today().slice(0, 7), edit, login, err } = await searchParams;
  const from = monthStart(m + '-01'), to = monthEnd(from), t = today();
  const sql = db();
  const people = await sql`select p.*, u.email from people p left join users u on u.id = p.user_id order by p.active desc, p.name`;
  const shifts = await sql`select s.*, p.name from shifts s join people p on p.id = s.person_id where s.date between ${from} and ${to} order by s.date desc, s.id desc`;
  const rota = await sql`select r.*, p.name from rota r join people p on p.id = r.person_id
    where r.shift_id is null and r.date between ${addDays(t, -14)} and ${addDays(t, 42)} order by r.date, r.start_time, p.name`;
  const e = edit ? people.find((p: any) => p.id === Number(edit)) : null;
  const per = people.map((p: any) => {
    const ss = shifts.filter((s: any) => s.person_id === p.id), unpaid = ss.filter((s: any) => !s.paid);
    return { p, hours: ss.reduce((a: number, s: any) => a + Number(s.hours), 0), pay: ss.reduce((a: number, s: any) => a + Number(s.pay_pence), 0),
      unpaid, unpaidTotal: unpaid.reduce((a: number, s: any) => a + Number(s.pay_pence), 0) };
  }).filter((x: any) => x.p.active || x.hours);
  const totalHours = per.reduce((a: number, x: any) => a + x.hours, 0), totalPay = per.reduce((a: number, x: any) => a + x.pay, 0), totalUnpaid = per.reduce((a: number, x: any) => a + x.unpaidTotal, 0);
  const prev = addMonths(from, -1).slice(0, 7), next = addMonths(from, 1).slice(0, 7);
  const active = people.filter((p: any) => p.active);
  return (
    <>
      <PageHeader title={ACADEMY ? "Coaches & pay" : "Team & hours"} sub={ACADEMY ? "Coaches and helpers: log the sessions they run, what they have earned and what has been paid. Each coach can log in to see their own sessions and pay." : "Plan the rota, confirm hours worked, and keep track of what everyone has earned and been paid. Each person can log in to see their own shifts and pay."} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Rota: upcoming shifts">
          {active.length === 0 ? <Empty>Add your team first (right), then plan shifts here.</Empty> : (
            <form action={addRota} className="mb-5 space-y-3">
              <fieldset><legend className="f mb-2">Who</legend>
                <div className="flex flex-wrap gap-2">{active.map((p: any, i: number) => (
                  <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-line bg-white px-3 font-semibold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white">
                    <input type="checkbox" name="person_id" value={p.id} defaultChecked={active.length === 1 && i === 0} className="h-4 w-4" />{p.name}</label>))}</div>
              </fieldset>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:items-end">
                <Field label="Date" className="col-span-2 sm:col-span-1"><input type="date" name="date" defaultValue={t} required /></Field>
                <Field label="Start"><input type="time" name="start" defaultValue="18:00" /></Field>
                <Field label="Finish"><input type="time" name="end" defaultValue="23:00" /></Field>
                <Submit className="col-span-2 sm:col-span-1">Add shift</Submit>
              </div>
              <Field label="Notes (optional)"><input name="notes" placeholder="e.g. Sunday stream: packing" /></Field>
            </form>)}
          {rota.length === 0 ? <p className="text-sm text-ink2">No shifts planned.</p> : (
            <ul className="divide-y divide-line rounded-xl border border-line">{rota.map((r: any) => {
              const past = r.date < t;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div><b>{day(r.date)}</b> · {r.start_time}{r.end_time && `–${r.end_time}`} · <b>{r.name}</b> {r.notes && <span className="text-[13px] text-taupe">{r.notes}</span>}</div>
                  <div className="flex items-center gap-2">
                    {past && <Badge tone="warn">confirm hours</Badge>}
                    <form action={markWorked.bind(null, r.id)}><button className="min-h-9 rounded-lg bg-ink px-3 text-[13px] font-bold text-white">Worked ✓</button></form>
                    <ConfirmDelete label="×" message="Remove this shift from the rota?" action={deleteRota.bind(null, r.id)} />
                  </div>
                </li>);
            })}</ul>)}
          <p className="mt-3 text-[13px] text-taupe">"Worked" turns the shift into hours and pay at the person's rate. You can adjust it in the log below.</p>
        </Card>

        <Card title={e ? `Edit ${e.name}` : 'Add a person'} actions={e && <Link href="/team" className="text-sm font-bold underline">Done</Link>}>
          <form action={savePerson.bind(null, e?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input name="name" defaultValue={e?.name ?? ''} required /></Field>
            <Field label="Role"><input name="role" defaultValue={e?.role ?? ''} placeholder="Packer, host, admin…" /></Field>
            <Field label="Paid"><select name="rate_type" defaultValue={e?.rate_type ?? 'hourly'}><option value="hourly">Per hour</option><option value="shift">Per shift</option></select></Field>
            <Field label="Rate £"><input name="rate" inputMode="decimal" defaultValue={e ? pounds(e.rate_pence) : ''} /></Field>
            <Field label="Status"><select name="active" defaultValue={e && !e.active ? 'off' : 'on'}><option value="on">Active</option><option value="off">Left</option></select></Field>
            <input type="hidden" name="user_id" value={e?.user_id ?? ''} />
            <Field label="Notes"><input name="notes" defaultValue={e?.notes ?? ''} /></Field>
            <div className="sm:col-span-2"><Submit>{e ? 'Save' : 'Add person'}</Submit></div>
          </form>
          {e && (
            <div className="mt-6 rounded-xl bg-paper p-4">
              <h3 className="font-extrabold">Their login</h3>
              {login && <p className="mt-2 rounded-lg bg-[#e3f1e8] p-2 text-sm font-semibold text-good">Login saved. Send them the link below with their email and password.</p>}
              {err && <p className="mt-2 rounded-lg bg-[#f9e2e0] p-2 text-sm font-semibold text-red">Enter an email and a password of at least 8 characters.</p>}
              <p className="mt-1 text-[13px] text-ink2">{e.email ? <>Logs in as <b>{e.email}</b>. Set a new password below to reset it.</> : 'Give them a login so they can see their shifts, hours and pay.'}</p>
              <form action={createLogin.bind(null, e.id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Email"><input type="email" name="email" defaultValue={e.email ?? ''} required /></Field>
                <Field label="Password (8+)"><input type="text" name="password" minLength={8} required autoComplete="off" /></Field>
                <div className="sm:col-span-2"><Submit variant="light">{e.email ? 'Reset password' : 'Create login'}</Submit></div>
              </form>
              <p className="mt-3 text-[13px]">Login link: <b>{SITE}/login</b></p>
            </div>)}
          <p className="mt-4 text-[13px] text-ink2">Paying people as freelancers only works if they're genuinely self-employed. If someone works regular set hours under your direction, HMRC may treat them as an employee. Check with ' + ACCOUNTANT + ' or HMRC's CEST tool.</p>
        </Card>
      </div>

      <div className="mb-5 mt-8 flex flex-wrap items-center gap-3">
        <Link href={`/team?m=${prev}`} className="rounded-xl border border-line bg-white px-3 py-2 font-bold">‹</Link>
        <h2 className="display text-3xl">{fmtMonth(from)}</h2>
        <Link href={`/team?m=${next}`} className="rounded-xl border border-line bg-white px-3 py-2 font-bold">›</Link>
      </div>
      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        <Stat tone="dark" label="Hours" value={totalHours.toLocaleString('en-GB')} />
        <Stat label="Pay earned" value={gbp(totalPay)} />
        <Stat label="Still to pay" value={gbp(totalUnpaid)} tone={totalUnpaid ? 'warn' : 'good'} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          {active.length > 0 && <Card title="Log hours directly">
            <form action={addShift} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Field label="Who"><select name="person_id">{active.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <Field label="Date"><input type="date" name="date" defaultValue={t} required /></Field>
              <Field label="Hours"><input name="hours" inputMode="decimal" required /></Field>
              <Field label="Pay £ (blank = auto)"><input name="pay" inputMode="decimal" /></Field>
              <div className="flex items-end"><Submit className="w-full">Add</Submit></div>
            </form></Card>}
          <Card title="Hours worked">
            {shifts.length === 0 ? <Empty>No hours logged in {fmtMonth(from)}.</Empty> : (
              <div className="overflow-x-auto"><table className="t">
                <thead><tr><th>Date</th><th>Who</th><th className="r">Hours</th><th className="r">Pay</th><th>Status</th><th>Notes</th><th></th></tr></thead>
                <tbody>{shifts.map((s: any) => (
                  <tr key={s.id}><td className="whitespace-nowrap">{fmtDate(s.date)}</td><td className="font-bold">{s.name}</td><td className="r">{Number(s.hours)}</td><td className="r">{gbp(s.pay_pence)}</td>
                    <td>{s.paid ? <Badge tone="good">Paid {s.paid_date ? fmtDate(s.paid_date) : ''}</Badge> : <Badge tone="warn">Unpaid</Badge>}</td><td className="text-[13px]">{s.notes}</td>
                    <td><ConfirmDelete label="×" message="Delete this shift?" action={deleteShift.bind(null, s.id)} /></td></tr>))}</tbody>
              </table></div>)}
          </Card>
        </div>
        <Card title="This month by person">
          {per.length === 0 ? <Empty>Add your team above.</Empty> : <ul className="divide-y divide-line">{per.map((x: any) => (
            <li key={x.p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div><b>{x.p.name}</b> <span className="text-[13px] text-taupe">{x.p.role} · {gbp(x.p.rate_pence)}/{x.p.rate_type === 'shift' ? 'shift' : 'hr'}</span>
                <div className="text-[13px]">{x.hours} hrs · {gbp(x.pay)} earned {x.p.email ? <Badge tone="good">has login</Badge> : <Badge>no login</Badge>}</div></div>
              <div className="flex items-center gap-2">{x.unpaidTotal > 0 ? <form action={markPaid.bind(null, x.unpaid.map((s: any) => s.id))}><button className="min-h-9 rounded-lg bg-ink px-3 text-[13px] font-bold text-white">Mark {gbp(x.unpaidTotal)} paid</button></form> : <Badge tone="good">All paid</Badge>}
                <Link href={`/team?edit=${x.p.id}`} className="text-[13px] font-bold underline">Edit / login</Link></div>
            </li>))}</ul>}
        </Card>
      </div>
    </>
  );
}
