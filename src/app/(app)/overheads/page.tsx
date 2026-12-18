import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { gbp, pounds } from '@/lib/money';
import { fmtDate, today, addDays } from '@/lib/dates';
import { EXPENSE_CATEGORIES } from '@/lib/categories';
import { ACADEMY } from '@/lib/mode';
import { PageHeader, Card, Field, Badge, Empty, Stat } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { saveOverhead, deleteOverhead, logOverhead } from './actions';

export const dynamic = 'force-dynamic';
const PER_MONTH: Record<string, number> = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

export default async function Overheads({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireUser('owner');
  const { edit } = await searchParams;
  const rows = await db()`select * from overheads order by active desc, next_due nulls last, name`;
  const e = edit ? rows.find((r: any) => r.id === Number(edit)) : null;
  const monthlyTotal = rows.filter((r: any) => r.active).reduce((a: number, r: any) => a + Number(r.amount_pence) * (PER_MONTH[r.frequency] ?? 1), 0);
  const t = today();
  return (
    <>
      <PageHeader title={ACADEMY ? "Regular costs" : "Overheads"} sub={ACADEMY ? "Costs that come round every month or year: pitch block bookings, insurance, league fees, software. One tap logs a payment as an expense." : "Regular running costs: software, phone, rent, insurance, accountant. They feed the forecast, and one tap logs a payment as an expense."} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat tone="dark" label="Overheads per month" value={gbp(Math.round(monthlyTotal), { dp: false })} />
        <Stat label="Per year" value={gbp(Math.round(monthlyTotal * 12), { dp: false })} />
        <Stat label="Due in next 7 days" value={rows.filter((r: any) => r.active && r.next_due && r.next_due <= addDays(t, 7)).length} />
      </div>
      <Card title={e ? `Edit ${e.name}` : 'Add a regular cost'} className="mb-6" actions={e && <Link href="/overheads" className="text-sm font-bold underline">Cancel</Link>}>
        <form action={saveOverhead.bind(null, e?.id ?? null)} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Name" className="lg:col-span-2"><input name="name" defaultValue={e?.name ?? ''} placeholder="e.g. Shopify / phone contract" required /></Field>
          <Field label="Amount £"><input name="amount" inputMode="decimal" defaultValue={e ? pounds(e.amount_pence) : ''} required /></Field>
          <Field label="How often"><select name="frequency" defaultValue={e?.frequency ?? 'monthly'}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option></select></Field>
          <Field label="Next due"><input type="date" name="next_due" defaultValue={e?.next_due ?? ''} /></Field>
          <Field label="Category"><select name="category" defaultValue={e?.category ?? 'Software & subscriptions'}>{EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
          <div className="lg:col-span-6"><Submit>{e ? 'Save changes' : 'Add overhead'}</Submit></div>
        </form>
      </Card>
      <Card>
        {rows.length === 0 ? <Empty>No regular costs yet.</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Cost</th><th>How often</th><th className="r">Amount</th><th className="r">Per month</th><th>Next due</th><th></th></tr></thead>
            <tbody>{rows.map((r: any) => (
              <tr key={r.id}><td><b>{r.name}</b><div className="text-[12px] text-taupe">{r.category}</div></td><td className="capitalize">{r.frequency}</td>
                <td className="r">{gbp(r.amount_pence)}</td><td className="r">{gbp(Math.round(Number(r.amount_pence) * (PER_MONTH[r.frequency] ?? 1)))}</td>
                <td>{r.next_due ? <Badge tone={r.next_due < t ? 'bad' : 'plain'}>{fmtDate(r.next_due)}</Badge> : '—'}</td>
                <td className="whitespace-nowrap text-right"><span className="inline-flex flex-wrap justify-end gap-2">
                  <form action={logOverhead.bind(null, r.id)}><button className="min-h-9 rounded-lg bg-ink px-3 text-[13px] font-bold text-white">Log paid</button></form>
                  <Link href={`/overheads?edit=${r.id}`} className="inline-flex min-h-9 items-center rounded-lg border-2 border-ink px-3 text-[13px] font-bold">Edit</Link>
                  <ConfirmDelete action={deleteOverhead.bind(null, r.id)} label="Delete" /></span></td></tr>))}</tbody>
          </table></div>)}
      </Card>
    </>
  );
}
