import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { fullName, kindLabel } from '@/lib/academy';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Btn, Badge, Empty, Field } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { saveRegister, deleteSession } from '@/lib/academyActions';

export const dynamic = 'force-dynamic';

export default async function Session({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const sp = await searchParams;
  const [s] = await db()`select s.*, s.date::text date, g.name group_name from academy_sessions s left join academy_groups g on g.id = s.group_id where s.id = ${id}`;
  if (!s) notFound();
  // the group's active and trial players, plus anyone already on this register
  const ps = await db()`select p.id, p.first_name, p.last_name, p.medical, p.photo_consent, a.present, g.name group_name from players p left join academy_groups g on g.id = p.group_id
    left join attendance a on a.player_id = p.id and a.session_id = ${id}
    where a.player_id is not null or (p.status in ('active','trial') and (${s.group_id}::int is null or p.group_id = ${s.group_id}))
    order by p.first_name, p.last_name`;
  const taken = ps.some((p: any) => p.present != null);
  return (
    <>
      <PageHeader title={`${kindLabel(s.kind)}${s.group_name ? ` · ${s.group_name}` : ''}`} sub={<>{fmtDate(s.date)}{s.start_time ? ` · ${s.start_time}` : ''}{s.venue ? ` · ${s.venue}` : ''}{s.coach ? ` · coach ${s.coach}` : ''}</>}
        actions={<Btn href="/sessions" variant="light">‹ Sessions</Btn>} />
      {sp.saved && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Register saved.</p>}
      <Card title={taken ? 'Register' : 'Take the register'}>
        {ps.length === 0 ? <Empty>No players in this group yet.</Empty> : (
          <form action={saveRegister.bind(null, id)}>
            <input type="hidden" name="ids" value={ps.map((p: any) => p.id).join(',')} />
            <p className="mb-3 text-sm text-ink2">Tick everyone who's here. {taken ? '' : 'Everyone starts ticked, so just untick anyone missing.'}</p>
            <ul className="divide-y divide-line">{ps.map((p: any) => (
              <li key={p.id}><label className="flex cursor-pointer items-center gap-3 py-3">
                <input type="checkbox" name={`p_${p.id}`} defaultChecked={p.present ?? true} className="h-6 w-6" />
                <span className="flex-1 text-[16px] font-semibold">{fullName(p)}{!s.group_id && p.group_name && <span className="ml-2 text-[13px] font-normal text-taupe">{p.group_name}</span>}</span>
                {p.medical && <Badge tone="bad">{p.medical}</Badge>}{!p.photo_consent && <Badge tone="warn">no photos</Badge>}
              </label></li>))}</ul>
            <Field label="Session notes" className="mt-4"><input name="notes" defaultValue={s.notes} placeholder="e.g. score, injuries, player of the session" /></Field>
            <div className="mt-4 flex justify-between"><ConfirmDelete label="Delete session" message="Delete this session and its register?" action={deleteSession.bind(null, id)} /><Submit>Save register</Submit></div>
          </form>)}
      </Card>
    </>
  );
}
