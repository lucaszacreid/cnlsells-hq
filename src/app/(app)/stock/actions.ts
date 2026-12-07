'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';

const d = (v: FormDataEntryValue | null) => String(v || '') || null;
const fields = (f: FormData) => {
  const status = String(f.get('status') || 'preorder');
  return {
    supplier: String(f.get('supplier') || '').trim() || 'Unknown supplier', invoice_no: String(f.get('invoice_no') || ''),
    description: String(f.get('description') || ''), order_date: String(f.get('order_date') || new Date().toISOString().slice(0, 10)),
    expected_date: d(f.get('expected_date')), received_date: status === 'received' ? (d(f.get('received_date')) ?? new Date().toISOString().slice(0, 10)) : d(f.get('received_date')),
    due_date: d(f.get('due_date')), status, units: Number(f.get('units') || 0), total_pence: toPence(f.get('total')), notes: String(f.get('notes') || ''),
  };
};

export async function createInvoice(f: FormData) {
  await requireUser('owner');
  const sql = db();
  const [r] = await sql`insert into stock_invoices ${sql(fields(f))} returning id`;
  const paid = toPence(f.get('paid_now'));
  if (paid > 0) await sql`insert into invoice_payments (invoice_id, date, amount_pence, method, note) values (${r.id}, ${String(f.get('order_date') || new Date().toISOString().slice(0, 10))}, ${paid}, 'Bank', 'Paid when ordered')`;
  revalidatePath('/', 'layout');
  redirect(`/stock/${r.id}?saved=1`);
}
export async function updateInvoice(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  await sql`update stock_invoices set ${sql(fields(f))} where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect(`/stock/${id}?saved=1`);
}
export async function markReceived(id: number) {
  await requireUser('owner');
  await db()`update stock_invoices set status = 'received', received_date = coalesce(received_date, current_date) where id = ${id}`;
  revalidatePath('/', 'layout');
}
export async function deleteInvoice(id: number) {
  await requireUser('owner');
  await db()`delete from stock_invoices where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect('/stock');
}
export async function addPayment(id: number, f: FormData) {
  await requireUser('owner');
  const amt = toPence(f.get('amount'));
  if (amt > 0) await db()`insert into invoice_payments (invoice_id, date, amount_pence, method, note) values (${id}, ${String(f.get('date'))}, ${amt}, ${String(f.get('method') || '')}, ${String(f.get('note') || '')})`;
  revalidatePath('/', 'layout');
}
export async function deletePayment(pid: number) {
  await requireUser('owner');
  await db()`delete from invoice_payments where id = ${pid}`;
  revalidatePath('/', 'layout');
}
