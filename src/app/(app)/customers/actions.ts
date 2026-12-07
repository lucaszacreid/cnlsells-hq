'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';
import { today } from '@/lib/dates';

const fields = (f: FormData) => ({
  name: String(f.get('name') || '').trim(), business: String(f.get('business') || '').trim(), email: String(f.get('email') || '').trim(),
  phone: String(f.get('phone') || '').trim(), address: String(f.get('address') || '').trim(), notes: String(f.get('notes') || '').trim(),
});

/** True if making `referrerId` the referrer of `customerId` would create a loop. */
async function wouldLoop(customerId: number, referrerId: number) {
  if (customerId === referrerId) return true;
  let cur: number | null = referrerId;
  for (let i = 0; cur && i < 100; i++) {
    if (cur === customerId) return true;
    const [r]: any[] = await db()`select referred_by from customers where id = ${cur}`;
    cur = r?.referred_by ?? null;
  }
  return false;
}

export async function createCustomer(f: FormData) {
  await requireUser('owner');
  const sql = db();
  const v = fields(f);
  if (!v.name) redirect('/customers?err=name');
  const ref = Number(f.get('referred_by')) || null;
  const [c] = await sql`insert into customers ${sql({ ...v, referred_by: ref })} returning id`;
  revalidatePath('/', 'layout');
  const back = String(f.get('return') || '');
  redirect(back === 'deal' ? `/wholesale/new?customer=${c.id}` : `/customers/${c.id}?saved=1`);
}
export async function updateCustomer(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const v = fields(f);
  if (!v.name) return;
  await sql`update customers set ${sql(v)} where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect(`/customers/${id}?saved=1`);
}
export async function deleteCustomer(id: number) {
  await requireUser('owner');
  const [{ n }] = await db()`select count(*)::int n from wholesale_deals where customer_id = ${id}`;
  if (n > 0) redirect(`/customers/${id}?err=deals`);
  await db()`delete from customers where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect('/customers');
}
export async function setReferredBy(id: number, f: FormData) {
  await requireUser('owner');
  const ref = Number(f.get('referred_by')) || null;
  if (ref && (await wouldLoop(id, ref))) redirect(`/customers/${id}?err=loop`);
  await db()`update customers set referred_by = ${ref} where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect(`/customers/${id}?saved=1`);
}
/** Link a customer (existing or brand new) as referred by this customer, optionally awarding credit now. */
export async function addReferral(referrerId: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  let referred = Number(f.get('referred_id')) || 0;
  const newName = String(f.get('new_name') || '').trim();
  if (!referred && newName) {
    const [c] = await sql`insert into customers (name, phone, referred_by) values (${newName}, ${String(f.get('new_phone') || '')}, ${referrerId}) returning id`;
    referred = c.id;
  } else if (referred) {
    if (await wouldLoop(referred, referrerId)) redirect(`/customers/${referrerId}?err=loop`);
    await sql`update customers set referred_by = ${referrerId} where id = ${referred}`;
  } else redirect(`/customers/${referrerId}?err=ref`);
  const credit = toPence(f.get('credit'));
  if (credit > 0) await sql`insert into referral_credits (customer_id, kind, amount_pence, date, referred_customer_id, note)
    values (${referrerId}, 'earned', ${credit}, ${today()}, ${referred}, 'Referral credit')`;
  revalidatePath('/', 'layout');
  redirect(`/customers/${referrerId}?saved=1`);
}
export async function unlinkReferral(referrerId: number, referredId: number) {
  await requireUser('owner');
  await db()`update customers set referred_by = null where id = ${referredId} and referred_by = ${referrerId}`;
  revalidatePath('/', 'layout');
}
export async function addCredit(customerId: number, f: FormData) {
  await requireUser('owner');
  const amt = toPence(f.get('amount'));
  const kind = String(f.get('kind')) === 'used' ? 'used' : 'earned';
  if (amt > 0) await db()`insert into referral_credits (customer_id, kind, amount_pence, date, referred_customer_id, note)
    values (${customerId}, ${kind}, ${amt}, ${String(f.get('date') || today())}, ${Number(f.get('referred_customer_id')) || null}, ${String(f.get('note') || '')})`;
  revalidatePath('/', 'layout');
}
/** Pay credit out in cash/bank: records it against the credit balance and as a business expense. */
export async function payOutCredit(customerId: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const amt = toPence(f.get('amount'));
  if (amt <= 0) return;
  const [c] = await sql`select name from customers where id = ${customerId}`;
  const date = String(f.get('date') || today());
  const [e] = await sql`insert into expenses (date, category, supplier, description, amount_pence, method)
    values (${date}, 'Referral rewards', ${c.name}, 'Referral credit paid out', ${amt}, ${String(f.get('method') || 'Bank')}) returning id`;
  await sql`insert into referral_credits (customer_id, kind, amount_pence, date, expense_id, note) values (${customerId}, 'paid', ${amt}, ${date}, ${e.id}, 'Paid out')`;
  revalidatePath('/', 'layout');
}
export async function deleteCredit(id: number) {
  await requireUser('owner');
  const sql = db();
  const [r] = await sql`select * from referral_credits where id = ${id}`;
  if (!r) return;
  if (r.kind === 'used' && r.deal_id) await sql`update wholesale_deals set credit_used_pence = greatest(0, credit_used_pence - ${r.amount_pence}) where id = ${r.deal_id}`;
  await sql`delete from referral_credits where id = ${id}`;
  if (r.expense_id) await sql`delete from expenses where id = ${r.expense_id}`;
  revalidatePath('/', 'layout');
}
