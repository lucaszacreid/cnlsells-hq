import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { deals, creditBalances } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Field, Badge, Empty, Btn } from '@/components/ui';
import { Submit } from '@/components/client';
import { CustomerFields } from '@/components/CustomerFields';
import { createCustomer } from './actions';

export const dynamic = 'force-dynamic';

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; new?: string; err?: string }> }) {
  await requireUser('owner');
  const { q = '', new: showNew, err } = await searchParams;
  const sql = db();
  const all = await sql`select c.*, r.name referrer, (select count(*) from customers x where x.referred_by = c.id)::int referred from customers c left join customers r on r.id = c.referred_by order by c.name`;
  const [ds, bal] = await Promise.all([deals(`d.status <> 'cancelled'`), creditBalances()]);
  const needle = q.trim().toLowerCase();
  const rows = all.filter((c: any) => !needle || [c.name, c.business, c.email, c.phone].some((v: string) => (v || '').toLowerCase().includes(needle)));
  const stat = (id: number) => { const my = ds.filter(d => d.customer_id === id); return { n: my.length, spent: my.reduce((a, d) => a + d.net, 0), owed: my.reduce((a, d) => a + d.owed, 0), last: my[0]?.date }; };
  return (
    <>
      <PageHeader title="Customers" sub="Everyone you sell to outside the auctions: their deals, what they owe, who referred them and the credit they've earned."
        actions={<><Btn href="/customers?new=1" variant="light">+ Customer</Btn><Btn href="/wholesale/new">+ New deal</Btn></>} />
      {(showNew || all.length === 0) && <Card title="New customer" className="mb-6">
        {err && <p className="mb-3 text-sm font-semibold text-red">Add a name.</p>}
        <form action={createCustomer} className="space-y-4">
          <CustomerFields />
          <Field label="Referred by" className="max-w-sm"><select name="referred_by"><option value="">Nobody</option>{all.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Submit>Save customer</Submit>
        </form></Card>}
      <form className="mb-4 flex max-w-md gap-2"><input name="q" defaultValue={q} placeholder="Search name, business, phone or email" /><button className="min-h-11 rounded-xl border-2 border-ink px-4 font-bold">Search</button></form>
      <Card>
        {rows.length === 0 ? <Empty>No customers {q ? 'match that search' : 'yet'}.</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Customer</th><th className="r">Deals</th><th className="r">Total spent</th><th className="r">Owes you</th><th className="r">Credit</th><th>Referred by</th><th className="r">Referred</th><th>Last deal</th></tr></thead>
            <tbody>{rows.map((c: any) => { const st = stat(c.id), cr = bal.get(c.id) ?? 0; return (
              <tr key={c.id}>
                <td><Link href={`/customers/${c.id}`} className="font-bold hover:underline">{c.name}</Link>{(c.business || c.phone) && <div className="text-[12px] text-taupe">{[c.business, c.phone].filter(Boolean).join(' · ')}</div>}</td>
                <td className="r">{st.n}</td><td className="r">{gbp(st.spent)}</td>
                <td className="r">{st.owed ? <b className="text-red">{gbp(st.owed)}</b> : '—'}</td>
                <td className="r">{cr > 0 ? <Badge tone="good">{gbp(cr)}</Badge> : '—'}</td>
                <td>{c.referrer ? <Link href={`/customers/${c.referred_by}`} className="underline">{c.referrer}</Link> : '—'}</td>
                <td className="r">{c.referred || '—'}</td><td className="whitespace-nowrap">{st.last ? fmtDate(st.last) : '—'}</td>
              </tr>); })}</tbody>
          </table></div>)}
      </Card>
    </>
  );
}
