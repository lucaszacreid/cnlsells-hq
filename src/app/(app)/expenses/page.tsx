import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { gbp } from '@/lib/money';
import { fmtDate, fmtMonth, monthStart, monthEnd, addMonths, today } from '@/lib/dates';
import { ACADEMY } from '@/lib/mode';
import { PageHeader, Card, Badge, Empty } from '@/components/ui';
import { ExpenseForm } from '@/components/ExpenseForm';
import { createExpense } from './actions';

export const dynamic = 'force-dynamic';

export default async function Expenses({ searchParams }: { searchParams: Promise<{ m?: string; added?: string }> }) {
  await requireUser('owner');
  const { m = today().slice(0, 7), added } = await searchParams;
  const from = monthStart(m + '-01'), to = monthEnd(from);
  const rows = await db()`select e.*, (select count(*) from attachments a where a.entity = 'expense' and a.entity_id = e.id)::int files
    from expenses e where date between ${from} and ${to} order by date desc, id desc`;
  const sup = (await db()`select distinct supplier from expenses where supplier <> '' order by 1`).map((r: any) => r.supplier);
  const total = rows.reduce((a: number, r: any) => a + Number(r.amount_pence), 0);
  const cats = Object.entries<number>(rows.reduce((a: Record<string, number>, r: any) => ({ ...a, [r.category]: (a[r.category] || 0) + Number(r.amount_pence) }), {})).sort((a, b) => b[1] - a[1]);
  const missing = rows.filter((r: any) => !r.files).length;
  const prev = addMonths(from, -1).slice(0, 7), next = addMonths(from, 1).slice(0, 7);
  return (
    <>
      <PageHeader title="Expenses" sub={ACADEMY ? "Everything the academy spends: pitches, kit, referees, insurance and the rest. Snap the receipt as you add it. Your accountant needs it." : "Everything the business spends that isn't stock. Snap the receipt as you add it. Your accountant needs it."} />
      <Card title="Add an expense" className="mb-6">
        {added && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Saved. Add the next one.</p>}
        <ExpenseForm action={createExpense} withFile suppliers={sup} />
      </Card>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href={`/expenses?m=${prev}`} className="rounded-xl border border-line bg-white px-3 py-2 font-bold">‹</Link>
        <h2 className="display text-3xl">{fmtMonth(from)}</h2>
        <Link href={`/expenses?m=${next}`} className="rounded-xl border border-line bg-white px-3 py-2 font-bold">›</Link>
        <span className="ml-auto text-lg">Total <b className="num">{gbp(total)}</b></span>
      </div>
      {cats.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{cats.map(([c, v]) => <span key={c} className="rounded-xl border border-line bg-white px-3 py-1.5 text-sm">{c} <b className="num">{gbp(v)}</b></span>)}</div>}
      {missing > 0 && <p className="mb-4 text-sm font-semibold text-[#8a6200]">{missing} expense{missing > 1 ? 's' : ''} this month with no receipt attached.</p>}
      <Card>
        {rows.length === 0 ? <Empty>No expenses in {fmtMonth(from)}.</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Date</th><th>Paid to</th><th>Category</th><th className="r">Amount</th><th>Receipt</th></tr></thead>
            <tbody>{rows.map((r: any) => (
              <tr key={r.id}><td className="whitespace-nowrap"><Link className="font-bold hover:underline" href={`/expenses/${r.id}`}>{fmtDate(r.date)}</Link></td>
                <td>{r.supplier || '—'}<div className="text-[12px] text-taupe">{r.description}</div></td><td>{r.category}</td>
                <td className="r font-bold">{gbp(r.amount_pence)}</td><td>{r.files ? <Badge tone="good">{r.files} file{r.files > 1 ? 's' : ''}</Badge> : <Badge tone="warn">missing</Badge>}</td></tr>))}</tbody>
          </table></div>)}
      </Card>
    </>
  );
}
