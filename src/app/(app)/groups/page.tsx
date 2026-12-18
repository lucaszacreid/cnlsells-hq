import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { groups, WEEKDAYS } from '@/lib/academy';
import { gbp } from '@/lib/money';
import { PageHeader, Card, Field, Empty, Badge } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { saveGroup, deleteGroup } from '@/lib/academyActions';

export const dynamic = 'force-dynamic';

function GroupForm({ g }: { g?: any }) {
  return (
    <form action={saveGroup} className="grid gap-3 sm:grid-cols-4">
      {g && <input type="hidden" name="id" value={g.id} />}
      <Field label="Group name"><input name="name" required defaultValue={g?.name ?? ''} placeholder="e.g. U10s" /></Field>
      <Field label="Ages"><input name="age_band" defaultValue={g?.age_band ?? ''} placeholder="e.g. 8–10" /></Field>
      <Field label="Coach"><input name="coach" defaultValue={g?.coach ?? ''} /></Field>
      <Field label="Monthly fee £"><input name="fee" inputMode="decimal" defaultValue={g ? (Number(g.monthly_fee_pence) / 100).toFixed(2) : ''} /></Field>
      <Field label="Training day"><select name="weekday" defaultValue={g?.weekday ?? ''}><option value="">Varies</option>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Field>
      <Field label="Time"><input name="start_time" defaultValue={g?.start_time ?? ''} placeholder="e.g. 6–7pm" /></Field>
      <Field label="Venue"><input name="venue" defaultValue={g?.venue ?? ''} /></Field>
      <Field label="Status"><select name="active" defaultValue={g?.active === false ? 'off' : 'on'}><option value="on">Running</option><option value="off">Not running</option></select></Field>
      <div className="flex items-end justify-end gap-2 sm:col-span-4">{g && <ConfirmDelete label="Delete group" message="Delete this group? Players stay, but lose their group." action={deleteGroup.bind(null, g.id)} />}<Submit variant={g ? 'light' : 'dark'}>{g ? 'Save' : 'Add group'}</Submit></div>
    </form>
  );
}

export default async function Groups() {
  await requireUser('owner');
  const gs = await groups();
  return (
    <>
      <PageHeader title="Groups" sub="Your age groups or squads: who coaches them, when and where they train, and the monthly fee. Players' fees default to their group's fee." />
      <div className="space-y-4">
        {gs.length === 0 && <Empty>No groups yet. Add your first one below, e.g. U8s, U10s, U12s.</Empty>}
        {gs.map((g: any) => (
          <Card key={g.id} title={<span>{g.name} {!g.active && <Badge>not running</Badge>}</span>}
            actions={<span className="text-[14px] text-ink2"><Link href={`/players?g=${g.id}`} className="font-bold underline">{g.players} players</Link> · {gbp(Number(g.monthly_fee_pence))}/month{g.weekday != null ? ` · ${WEEKDAYS[g.weekday]}s ${g.start_time}` : ''}</span>}>
            <GroupForm g={g} />
          </Card>))}
        <Card title="Add a group"><GroupForm /></Card>
      </div>
    </>
  );
}
