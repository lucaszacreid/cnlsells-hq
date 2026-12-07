import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { gbp, pounds } from '@/lib/money';
import { fmtDate, fmtMonth, monthStart, monthEnd, addMonths, today } from '@/lib/dates';
import { PageHeader, Card, Field, Badge, Empty, Stat } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { savePerson, addShift, deleteShift, markPaid } from './actions';

export const dynamic = 'force-dynamic';

export default async function Team({ searchParams }: { searchParams: Promise<{ m?: string; edit?: string }> }) {
  const u = await requireUser();
  const owner = u.role === 'owner';
  const { m = today().slice(0, 7), edit } = await searchParams;
  const from = monthStart(m + '-01'), to = monthEnd(from);
  const sql = db();
  const people = await sql`select * from people order by active desc, name`;
  const me = owner ? null : people.find((p: any) => p.user_id === u.id);
  const shifts = await sql`select s.*, p.name from shifts s join people p on p.id = s.person_id
    where s.date between ${from} and ${to} ${owner ? sql`` : sql`and p.user_id = ${u.id}`} order by s.date desc, s.id desc`;
  const users = owner ? await sql`select id, name from users order by name` : [];
  const e = edit ? people.find((p: any) => p.id === Number(edit)) : null;
  const per = people.map((p: any) => {
    const ss = shifts.filter((s: any) => s.person_id === p.id);
    return { p, hours: ss.reduce((a: number, s: any) => a + Number(s.hours), 0), pay: ss.reduce((a: number, s: any) => a + Number(s.pay_pence), 0),
      unpaid: ss.filter((s: any) => !s.paid), unpaidTotal: ss.filter((s: any) => !s.paid).reduce((a: number, s: any) => a + Number(s.pay_pence), 0) };
  }).filter((x: any) => owner ? (x.p.active || x.hours) : x.p.user_id === u.id);
  const totalHours = per.reduce((a: number, x: any) => a + x.hours, 0), totalPay = per.reduce((a: number, x: any) => a + x.pay, 0), totalUnpaid = per.reduce((a: number, x: any) => a + x.unpaidTotal, 0);
  const prev = addMonths(from, -1).slice(0, 7), next = addMonths(from, 1).slice(0, 7);
  return (
    <>
      <PageHeader title={owner ? 'Team & hours' : 'My hours'} sub={owner ? 'Freelancers and casual staff: hours worked, what they earned and what you still owe them.' : 'Log the hours you work.'} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link href={`/team?m=${prev}`} className="rounded-xl border border-line bg-white px-3 py-2 font-bold">‹</Link>
        <h2 className="display text-3xl">{fmtMonth(from)}</h2>
        <Link href={`/team?m=${next}`} className="rounded-xl border border-line bg-white px-3 py-2 font-bold">›</Link>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat tone="dark" label="Hours" value={totalHours.toLocaleString('en-GB')} />
        <Stat label="Pay earned" value={gbp(totalPay)} />
        <Stat label="Still to pay" value={gbp(totalUnpaid)} tone={totalUnpaid ? 'warn' : 'good'} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          {(owner ? people.length > 0 : !!me) && <Card title="Log hours">
            <form action={addShift} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {owner && <Field label="Who"><select name="person_id">{people.filter((p: any) => p.active).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
              <Field label="Date"><input type="date" name="date" defaultValue={today()} required /></Field>
              <Field label="Hours"><input name="hours" inputMode="decimal" required /></Field>
              {owner && <Field label="Pay £ (blank = auto)"><input name="pay" inputMode="decimal" /></Field>}
              <Field label="Notes"><input name="notes" placeholder="e.g. packing Sunday stream" /></Field>
              <div className="flex items-end"><Submit className="w-full">Add</Submit></div>
            </form></Card>}
          {!owner && !me && <Card><Empty>Your login isn't linked to a team profile yet. Ask the owner to link it on the Team page.</Empty></Card>}
          <Card title="Shifts">
            {shifts.length === 0 ? <Empty>No hours logged in {fmtMonth(from)}.</Empty> : (
              <div className="overflow-x-auto"><table className="t">
                <thead><tr><th>Date</th>{owner && <th>Who</th>}<th className="r">Hours</th><th className="r">Pay</th><th>Status</th><th>Notes</th>{owner && <th></th>}</tr></thead>
                <tbody>{shifts.map((s: any) => (
                  <tr key={s.id}><td className="whitespace-nowrap">{fmtDate(s.date)}</td>{owner && <td className="font-bold">{s.name}</td>}<td className="r">{Number(s.hours)}</td><td className="r">{gbp(s.pay_pence)}</td>
                    <td>{s.paid ? <Badge tone="good">Paid {s.paid_date ? fmtDate(s.paid_date) : ''}</Badge> : <Badge tone="warn">Unpaid</Badge>}</td><td className="text-[13px]">{s.notes}</td>
                    {owner && <td><ConfirmDelete label="×" message="Delete this shift?" action={deleteShift.bind(null, s.id)} /></td>}</tr>))}</tbody>
              </table></div>)}
          </Card>
        </div>
        {owner && <div className="space-y-6">
          <Card title="This month by person">
            {per.length === 0 ? <Empty>Add your team below.</Empty> : <ul className="divide-y divide-line">{per.map((x: any) => (
              <li key={x.p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div><b>{x.p.name}</b> <span className="text-[13px] text-taupe">{x.p.role} · {gbp(x.p.rate_pence)}/{x.p.rate_type === 'shift' ? 'shift' : 'hr'}</span>
                  <div className="text-[13px]">{x.hours} hrs · {gbp(x.pay)} earned</div></div>
                <div className="flex items-center gap-2">{x.unpaidTotal > 0 ? <form action={markPaid.bind(null, x.unpaid.map((s: any) => s.id))}><button className="min-h-9 rounded-lg bg-ink px-3 text-[13px] font-bold text-white">Mark {gbp(x.unpaidTotal)} paid</button></form> : <Badge tone="good">All paid</Badge>}
                  <Link href={`/team?edit=${x.p.id}`} className="text-[13px] font-bold underline">Edit</Link></div>
              </li>))}</ul>}
          </Card>
          <Card title={e ? `Edit ${e.name}` : 'Add a person'} actions={e && <Link href="/team" className="text-sm font-bold underline">Cancel</Link>}>
            <form action={savePerson.bind(null, e?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
              <Field label="Name"><input name="name" defaultValue={e?.name ?? ''} required /></Field>
              <Field label="Role"><input name="role" defaultValue={e?.role ?? ''} placeholder="Packer, host, admin…" /></Field>
              <Field label="Paid"><select name="rate_type" defaultValue={e?.rate_type ?? 'hourly'}><option value="hourly">Per hour</option><option value="shift">Per shift</option></select></Field>
              <Field label="Rate £"><input name="rate" inputMode="decimal" defaultValue={e ? pounds(e.rate_pence) : ''} /></Field>
              <Field label="Their login (optional)"><select name="user_id" defaultValue={e?.user_id ?? ''}><option value="">None</option>{users.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
              <Field label="Status"><select name="active" defaultValue={e && !e.active ? 'off' : 'on'}><option value="on">Active</option><option value="off">Left</option></select></Field>
              <Field label="Notes" className="sm:col-span-2"><input name="notes" defaultValue={e?.notes ?? ''} /></Field>
              <div className="sm:col-span-2"><Submit>{e ? 'Save' : 'Add person'}</Submit></div>
            </form>
            <p className="mt-4 text-[13px] text-ink2">Paying people as freelancers only works if they're genuinely self-employed. If someone works regular set hours under your direction, HMRC may treat them as an employee. Check with Burgoyne Carey or HMRC's CEST tool.</p>
          </Card>
        </div>}
      </div>
    </>
  );
}
