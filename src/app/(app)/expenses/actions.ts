'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';
import { saveFormFiles } from '@/lib/blob';

const fields = (f: FormData) => ({
  date: String(f.get('date') || new Date().toISOString().slice(0, 10)), category: String(f.get('category') || 'Other'),
  supplier: String(f.get('supplier') || ''), description: String(f.get('description') || ''),
  amount_pence: toPence(f.get('amount')), vat_pence: toPence(f.get('vat')), method: String(f.get('method') || ''),
});
export async function createExpense(f: FormData) {
  await requireUser('owner');
  const sql = db();
  const [r] = await sql`insert into expenses ${sql(fields(f))} returning id`;
  await saveFormFiles(f, 'receipt', 'expense', r.id);
  revalidatePath('/', 'layout');
  redirect(`/expenses?added=${r.id}`);
}
export async function updateExpense(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  await sql`update expenses set ${sql(fields(f))} where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect(`/expenses/${id}?saved=1`);
}
export async function deleteExpense(id: number) {
  await requireUser('owner');
  await db()`delete from expenses where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect('/expenses');
}
