import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { PageHeader, Card, Badge } from '@/components/ui';
import { ExpenseForm } from '@/components/ExpenseForm';
import { ConfirmDelete } from '@/components/client';
import { Files } from '@/components/Files';
import { updateExpense, deleteExpense } from '../actions';
import { gbp } from '@/lib/money';

export default async function ExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [e] = await db()`select * from expenses where id = ${id}`;
  if (!e) notFound();
  const { saved } = await searchParams;
  return (<>
    <PageHeader title={`${gbp(e.amount_pence)} · ${e.supplier || e.category}`} sub={saved ? <Badge tone="good">Saved</Badge> : e.description} actions={<ConfirmDelete action={deleteExpense.bind(null, id)} label="Delete expense" />} />
    <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card title="Details"><ExpenseForm action={updateExpense.bind(null, id)} e={e} /></Card>
      <Card title="Receipts"><Files entity="expense" id={id} /></Card>
    </div></>);
}
