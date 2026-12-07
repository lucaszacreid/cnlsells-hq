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

/** Save a stock invoice read from a supplier PDF (after the user has checked it). Returns the new id. */
export async function createInvoiceFromDraft(d: {
  supplier: string; invoice_no: string; description: string; order_date: string; due_date: string; expected_date: string; status: string;
  billed_to: string; paid_now: number; lines: { sku: string; description: string; qty: number; unit_pence: number; net_pence: number; vat_pence: number; is_charge: boolean }[];
}) {
  await requireUser('owner');
  const sql = db();
  const lines = (d.lines || []).slice(0, 500).map((l, i) => ({
    sku: String(l.sku || '').slice(0, 60), description: String(l.description || '').slice(0, 300), qty: Number(l.qty) || 0,
    unit_pence: Math.round(Number(l.unit_pence) || 0), net_pence: Math.round(Number(l.net_pence) || 0), vat_pence: Math.round(Number(l.vat_pence) || 0), is_charge: !!l.is_charge, position: i,
  }));
  const net = lines.reduce((a, l) => a + l.net_pence, 0), vat = lines.reduce((a, l) => a + l.vat_pence, 0);
  const units = Math.round(lines.filter(l => !l.is_charge).reduce((a, l) => a + l.qty, 0));
  const status = ['preorder', 'in_transit', 'received'].includes(d.status) ? d.status : 'received';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d.order_date) ? d.order_date : new Date().toISOString().slice(0, 10);
  const ok = (x: string) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
  const [r] = await sql`insert into stock_invoices ${sql({
    supplier: String(d.supplier || 'Unknown supplier').slice(0, 120), invoice_no: String(d.invoice_no || '').slice(0, 60), description: String(d.description || '').slice(0, 300),
    order_date: date, due_date: ok(d.due_date), expected_date: ok(d.expected_date), received_date: status === 'received' ? date : null, status,
    units, total_pence: net + vat, net_pence: net, vat_pence: vat, billed_to: String(d.billed_to || '').slice(0, 120), notes: '',
  })} returning id`;
  for (const l of lines) await sql`insert into stock_invoice_lines ${sql({ ...l, invoice_id: r.id })}`;
  const paid = Math.round(Number(d.paid_now) || 0);
  if (paid > 0) await sql`insert into invoice_payments (invoice_id, date, amount_pence, method, note) values (${r.id}, ${date}, ${Math.min(paid, net + vat)}, 'Bank', 'Paid')`;
  revalidatePath('/', 'layout');
  return r.id as number;
}
