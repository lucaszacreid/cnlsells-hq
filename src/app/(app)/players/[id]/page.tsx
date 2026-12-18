import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { groups, age, fullName, fees, kindLabel } from '@/lib/academy';
import { gbp } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { PageHeader, Card, Badge, Grid, Stat, Field, Btn } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { PlayerFields } from '@/components/PlayerFields';
import { updatePlayer, deletePlayer, addCharge, payFee, deleteFee, unpayFee } from '@/lib/academyActions';

export const dynamic = 'force-dynamic';

export default async function Player({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const sp = await searchParams;
  const [p] = await db()`select p.*, p.dob::text dob, p.joined::text joined, g.name group_name, g.monthly_fee_pence group_fee from players p left join academy_groups g on g.id = p.group_id where p.id = ${id}`;
  if (!p) notFound();
  const [gs, fs, att] = await Promise.all([groups(), fees(`f.player_id = ${id}`),
    db()`select s.id, s.date::text date, s.kind, g.name group_name, a.present from attendance a join academy_sessions s on s.id = a.session_id left join academy_groups g on g.id = s.group_id where a.player_id = ${id} order by s.date desc limit 40`]);
  const owed = fs.reduce((a, f) => a + f.owed, 0), paid = fs.reduce((a, f) => a + f.paid_pence, 0);
  const present = att.filter((a: any) => a.present).length;
  const fee = p.fee_pence != null ? Number(p.fee_pence) : Number(p.group_fee || 0);
  const back = `/players/${id}`;
  return (
    <>
      <PageHeader title={fullName(p)} sub={<>{p.group_name ?? 'No group'}{age(p.dob) != null ? ` · age ${age(p.dob)}` : ''}{p.position ? ` · ${p.position}` : ''} · joined {fmtDate(p.joined)}</>}
        actions={<Btn href="/players" variant="light">‹ All players</Btn>} />
      {sp.saved && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Saved.</p>}
      {p.medical && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-[15px] font-semibold text-red">Medical: {p.medical}</p>}
      <Grid>
        <Stat tone="dark" label="Monthly fee" value={gbp(fee)} sub={p.fee_pence != null ? 'their own rate' : 'group rate'} />
        <Stat label="Owes" value={gbp(owed)} tone={owed ? 'bad' : 'good'} sub={`${gbp(paid)} paid in total`} />
        <Stat label="Attendance" value={att.length ? `${Math.round(present / att.length * 100)}%` : '—'} sub={`${present} of last ${att.length} sessions`} />
        <Stat label="Parent" value={<span className="text-xl">{p.parent_name || '—'}</span>} sub={<>{p.parent_phone && <a className="underline" href={`tel:${p.parent_phone}`}>{p.parent_phone}</a>}{p.parent_email && <><br /><a className="underline" href={`mailto:${p.parent_email}`}>{p.parent_email}</a></>}</>} />
      </Grid>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Fees and payments">
          {fs.length === 0 ? <p className="text-ink2">No fees yet. Monthly fees are added from the <Link href="/fees" className="underline">Fees</Link> page.</p> : (
            <table className="t"><thead><tr><th>Date</th><th>What</th><th className="r">Amount</th><th className="r">Owes</th><th></th></tr></thead><tbody>
              {fs.map(f => <tr key={f.id}><td>{fmtDate(f.date)}</td><td>{f.description}{f.paid_date && <div className="text-[12px] text-taupe">paid {fmtDate(f.paid_date)} · {f.method}</div>}</td><td className="r">{gbp(f.amount_pence)}</td>
                <td className="r">{f.owed ? <b className="text-red">{gbp(f.owed)}</b> : <Badge tone="good">paid</Badge>}</td>
                <td className="r whitespace-nowrap">{f.owed ? <form action={payFee.bind(null, f.id)} className="inline"><input type="hidden" name="back" value={back} /><button className="rounded-lg bg-ink px-2.5 py-1 text-[12px] font-bold text-white">Mark paid</button></form>
                  : <form action={unpayFee.bind(null, f.id)} className="inline"><button className="text-[12px] text-taupe underline">undo</button></form>} <ConfirmDelete label="×" message="Delete this fee?" action={deleteFee.bind(null, f.id)} /></td></tr>)}
            </tbody></table>)}
          <form action={addCharge} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_110px_150px_auto] sm:items-end">
            <input type="hidden" name="player_id" value={id} /><input type="hidden" name="back" value={back} />
            <Field label="One-off charge"><input name="description" placeholder="e.g. Easter camp, new kit" required /></Field>
            <Field label="£"><input name="amount" inputMode="decimal" required /></Field>
            <Field label="Date"><input type="date" name="date" defaultValue={today()} /></Field>
            <Submit variant="light">Add</Submit>
          </form>
        </Card>
        <Card title="Recent sessions">
          {att.length === 0 ? <p className="text-ink2">No registers taken for this player yet.</p> : (
            <table className="t"><tbody>{att.map((a: any) => <tr key={a.id}><td><Link href={`/sessions/${a.id}`} className="underline-offset-2 hover:underline">{fmtDate(a.date)}</Link></td><td>{kindLabel(a.kind)}{a.group_name ? ` · ${a.group_name}` : ''}</td><td className="r">{a.present ? <Badge tone="good">present</Badge> : <Badge tone="bad">absent</Badge>}</td></tr>)}</tbody></table>)}
        </Card>
      </div>
      <div className="mt-6"><Card title="Details">
        <form action={updatePlayer.bind(null, id)}><PlayerFields p={p} groups={gs} /><div className="mt-4 flex justify-between"><ConfirmDelete label="Delete player" message={`Delete ${fullName(p)} and all their fees and attendance? To keep their history, set them to Left instead.`} action={deletePlayer.bind(null, id)} /><Submit>Save changes</Submit></div></form>
      </Card></div>
    </>
  );
}
