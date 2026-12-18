import { Field } from './ui';

export function PlayerFields({ p, groups }: { p?: any; groups: any[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-4">
      <Field label="First name"><input name="first_name" required defaultValue={p?.first_name ?? ''} /></Field>
      <Field label="Surname"><input name="last_name" defaultValue={p?.last_name ?? ''} /></Field>
      <Field label="Date of birth"><input type="date" name="dob" defaultValue={p?.dob ?? ''} /></Field>
      <Field label="Group"><select name="group_id" defaultValue={p?.group_id ?? ''}><option value="">No group yet</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
      <Field label="Parent / guardian"><input name="parent_name" defaultValue={p?.parent_name ?? ''} /></Field>
      <Field label="Parent phone"><input name="parent_phone" type="tel" defaultValue={p?.parent_phone ?? ''} /></Field>
      <Field label="Parent email"><input name="parent_email" type="email" defaultValue={p?.parent_email ?? ''} /></Field>
      <Field label="Emergency contact"><input name="emergency_contact" placeholder="Name and number" defaultValue={p?.emergency_contact ?? ''} /></Field>
      <Field label="Medical / allergies" className="sm:col-span-2"><input name="medical" placeholder="e.g. asthma, inhaler in bag" defaultValue={p?.medical ?? ''} /></Field>
      <Field label="Position"><input name="position" defaultValue={p?.position ?? ''} /></Field>
      <Field label="Monthly fee (blank = group fee)"><input name="fee" inputMode="decimal" defaultValue={p?.fee_pence != null ? (Number(p.fee_pence) / 100).toFixed(2) : ''} /></Field>
      <Field label="Joined"><input type="date" name="joined" defaultValue={p?.joined ?? ''} /></Field>
      <Field label="Status"><select name="status" defaultValue={p?.status ?? 'active'}><option value="active">Active</option><option value="trial">On trial</option><option value="paused">Paused</option><option value="left">Left</option></select></Field>
      <Field label="Notes" className="sm:col-span-2"><input name="notes" defaultValue={p?.notes ?? ''} /></Field>
      <label className="flex items-center gap-2 text-[14px] font-semibold sm:col-span-4"><input type="checkbox" name="photo_consent" defaultChecked={!!p?.photo_consent} className="h-5 w-5" /> Parent has given photo and video consent</label>
    </div>
  );
}
