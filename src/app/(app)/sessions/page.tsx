import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { groups, KINDS, kindLabel } from '@/lib/academy';
import { fmtDate, today, addDays } from '@/lib/dates';
import { PageHeader, Card, Field, Empty, Badge } from '@/components/ui';
import { Submit } from '@/components/client';
import { createSession, addWeekSessions } from '@/lib/academyActions';

export const dynamic = 'force-dynamic';

export default async function Sessions({ searchParams }: { searchParams: Promise<{ added?: string }> }) {
  await requireUser('owner');
  const sp = await searchParams;
  const t = today();
  const [gs, rows] = await Promise.all([groups(), db()`select s.*, s.date::text date, g.name group_name,
      (select count(*) from attendance a where a.session_id = s.id)::int taken, (select count(*) from attendance a where a.session_id = s.id and a.present)::int present
    from academy_sessions s left join academy_groups g on g.id = s.group_id where s.date >= ${addDays(t, -60)} order by s.date desc, s.start_time`]);
  const upcoming = rows.filter((r: any) => r.date >= t).reverse(), past = rows.filter((r: any) => r.date < t);
  const noReg = past.filter((r: any) => !r.taken).length;
  const table = (list: any[]) => (
    <div className="overflow-x-auto"><table className="t"><thead><tr><th>Date</th><th>Session</th><th>Group</th><th>Coach</th><th>Venue</th><th className="r">Register</th></tr></thead><tbody>
      {list.map((s: any) => <tr key={s.id}><td><Link href={`/sessions/${s.id}`} className="font-bold underline-offset-2 hover:underline">{fmtDate(s.date)}</Link>{s.start_time && <div className="text-[12px] text-taupe">{s.start_time}</div>}</td>
        <td>{kindLabel(s.kind)}</td><td>{s.group_name ?? 'All'}</td><td>{s.coach || '—'}</td><td>{s.venue || '—'}</td>
        <td className="r">{s.taken ? `${s.present} of ${s.taken}` : s.date <= t ? <Link href={`/sessions/${s.id}`}><Badge tone="warn">take register</Badge></Link> : '—'}</td></tr>)}
    </tbody></table></div>);
  return (
    <>
      <PageHeader title="Sessions & registers" sub="Training, matches and camps. Open a session to tick off who turned up." actions={<form action={addWeekSessions}><Submit variant="light">+ This week's training</Submit></form>} />
      {sp.added && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Added the next 7 days of training for every group with a regular day.</p>}
      {noReg > 0 && <p className="mb-4 rounded-lg bg-[#fbefcf] p-3 text-sm font-semibold text-[#8a6200]">{noReg} past session{noReg === 1 ? '' : 's'} with no register taken.</p>}
      <div className="space-y-6">
        <Card title="Coming up">{upcoming.length ? table(upcoming) : <Empty>Nothing scheduled. Use “+ This week's training” or add one below.</Empty>}</Card>
        <Card title="Add a session">
          <form action={createSession} className="grid gap-3 sm:grid-cols-4">
            <Field label="Date"><input type="date" name="date" defaultValue={t} /></Field>
            <Field label="Type"><select name="kind">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Group"><select name="group_id"><option value="">All groups</option>{gs.filter((g: any) => g.active).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
            <Field label="Time"><input name="start_time" placeholder="blank = group's time" /></Field>
            <Field label="Venue"><input name="venue" placeholder="blank = group's venue" /></Field>
            <Field label="Coach"><input name="coach" placeholder="blank = group's coach" /></Field>
            <Field label="Notes" className="sm:col-span-2"><input name="notes" placeholder="e.g. vs Rangers BC U10, kick-off 10am" /></Field>
            <div className="flex justify-end sm:col-span-4"><Submit>Add session</Submit></div>
          </form>
        </Card>
        <Card title="Last 60 days">{past.length ? table(past) : <Empty>No past sessions yet.</Empty>}</Card>
      </div>
    </>
  );
}
