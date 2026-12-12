'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';
import { today } from '@/lib/dates';
import { getSettings, referralAmount, creditBalances } from '@/lib/finance';

const d = (v: FormDataEntryValue | null) => String(v || '') || null;
const fields = (f: FormData) => ({
  date: String(f.get('date') || today()), invoice_no: String(f.get('invoice_no') || '').trim(), description: String(f.get('description') || ''),
  units: Number(f.get('units') || 0), total_pence: toPence(f.get('total')),
  cost_pence: String(f.get('cost') || '').trim() === '' ? null : toPence(f.get('cost')),
  due_date: d(f.get('due_date')), delivered_date: d(f.get('delivered_date')), status: String(f.get('status') || 'agreed'), notes: String(f.get('notes') || ''),
});

export async function createDeal(f: FormData) {
  await requireUser('owner');
  const sql = db();
  let customerId = Number(f.get('customer_id')) || 0;
  const newName = String(f.get('new_customer') || '').trim();
  if (!customerId && newName) {
    const [c] = await sql`insert into customers (name, phone, referred_by) values (${newName}, ${String(f.get('new_phone') || '')}, ${Number(f.get('new_referred_by')) || null}) returning id`;
    customerId = c.id;
  }
  if (!customerId) redirect('/wholesale/new?err=customer');
  const v = fields(f);
  const dealType = f.get('deal_type') === 'broker' ? 'broker' : 'stock';
  const [deal] = await sql`insert into wholesale_deals ${sql({ ...v, customer_id: customerId, deal_type: dealType })} returning id`;
  const bInv = Number(f.get('broker_invoice_id')), bUnits = Math.round(Number(f.get('broker_units')) || 0);
  if (dealType === 'broker' && bInv && bUnits > 0) await sql`insert into deal_stock (deal_id, invoice_id, units) values (${deal.id}, ${bInv}, ${bUnits})`;
  if (!v.invoice_no) await sql`update wholesale_deals set invoice_no = ${'BB-' + v.date.slice(0, 4) + '-' + String(deal.id).padStart(4, '0')} where id = ${deal.id}`;
  const paid = toPence(f.get('paid_now'));
  if (paid > 0) await sql`insert into deal_payments (deal_id, date, amount_pence, method, note) values (${deal.id}, ${v.date}, ${paid}, ${String(f.get('paid_method') || 'Bank')}, 'Paid on the day')`;

  // spend the customer's own referral credit on this deal
  const useCredit = toPence(f.get('use_credit'));
  if (useCredit > 0) {
    const bal = (await creditBalances()).get(customerId) ?? 0;
    const amt = Math.min(useCredit, bal, v.total_pence);
    if (amt > 0) {
      await sql`update wholesale_deals set credit_used_pence = ${amt} where id = ${deal.id}`;
      await sql`insert into referral_credits (customer_id, kind, amount_pence, date, deal_id, note) values (${customerId}, 'used', ${amt}, ${v.date}, ${deal.id}, 'Used against deal')`;
    }
  }
  // reward whoever referred this customer
  if (f.get('give_referral') === 'on') {
    const [c] = await sql`select referred_by from customers where id = ${customerId}`;
    if (c?.referred_by) {
      const s = await getSettings();
      const manual = String(f.get('referral_amount') || '').trim();
      const [{ n: before }] = await sql`select count(*)::int n from referral_credits where kind = 'earned' and referred_customer_id = ${customerId} and deal_id is not null`;
      const amt = manual ? toPence(manual) : s.referral_first_only && before > 0 ? 0 : referralAmount(s, v.total_pence - useCredit);
      if (amt > 0) await sql`insert into referral_credits (customer_id, kind, amount_pence, date, referred_customer_id, deal_id, note)
        values (${c.referred_by}, 'earned', ${amt}, ${v.date}, ${customerId}, ${deal.id}, 'Referral credit')`;
    }
  }
  revalidatePath('/', 'layout');
  redirect(`/wholesale/${deal.id}?saved=1`);
}
export async function updateDeal(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const v = fields(f);
  await sql`update wholesale_deals set ${sql(v)} where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect(`/wholesale/${id}?saved=1`);
}
export async function deleteDeal(id: number) {
  await requireUser('owner');
  const sql = db();
  await sql`delete from referral_credits where deal_id = ${id}`;
  await sql`delete from wholesale_deals where id = ${id}`;
  revalidatePath('/', 'layout');
  redirect('/wholesale');
}
export async function setDealStatus(id: number, status: string) {
  await requireUser('owner');
  const sql = db();
  if (status === 'delivered') await sql`update wholesale_deals set status = 'delivered', delivered_date = coalesce(delivered_date, current_date) where id = ${id}`;
  else await sql`update wholesale_deals set status = ${status} where id = ${id}`;
  revalidatePath('/', 'layout');
}
export async function addDealPayment(id: number, f: FormData) {
  await requireUser('owner');
  const amt = toPence(f.get('amount'));
  if (amt > 0) await db()`insert into deal_payments (deal_id, date, amount_pence, method, note) values (${id}, ${String(f.get('date') || today())}, ${amt}, ${String(f.get('method') || '')}, ${String(f.get('note') || '')})`;
  revalidatePath('/', 'layout');
}
export async function deleteDealPayment(pid: number) {
  await requireUser('owner');
  await db()`delete from deal_payments where id = ${pid}`;
  revalidatePath('/', 'layout');
}
export async function addDealStock(id: number, f: FormData) {
  await requireUser('owner');
  const inv = Number(f.get('invoice_id')), units = Number(f.get('units'));
  if (inv && units > 0) await db()`insert into deal_stock (deal_id, invoice_id, units) values (${id}, ${inv}, ${units})`;
  revalidatePath('/', 'layout');
}
export async function removeDealStock(sid: number) {
  await requireUser('owner');
  await db()`delete from deal_stock where id = ${sid}`;
  revalidatePath('/', 'layout');
}
/** Apply some of the customer's credit balance to this deal. */
export async function applyCredit(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const [deal] = await sql`select * from wholesale_deals where id = ${id}`;
  if (!deal) return;
  const bal = (await creditBalances()).get(deal.customer_id) ?? 0;
  const room = Number(deal.total_pence) - Number(deal.credit_used_pence);
  const amt = Math.min(toPence(f.get('amount')), bal, room);
  if (amt <= 0) return;
  await sql`update wholesale_deals set credit_used_pence = credit_used_pence + ${amt} where id = ${id}`;
  await sql`insert into referral_credits (customer_id, kind, amount_pence, date, deal_id, note) values (${deal.customer_id}, 'used', ${amt}, ${today()}, ${id}, 'Used against deal')`;
  revalidatePath('/', 'layout');
}
/** Give the referrer their credit for this deal (if it wasn't done when the deal was created). */
export async function rewardReferrer(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const [deal] = await sql`select d.*, c.referred_by from wholesale_deals d join customers c on c.id = d.customer_id where d.id = ${id}`;
  if (!deal?.referred_by) return;
  const amt = toPence(f.get('amount'));
  if (amt > 0) await sql`insert into referral_credits (customer_id, kind, amount_pence, date, referred_customer_id, deal_id, note)
    values (${deal.referred_by}, 'earned', ${amt}, ${today()}, ${deal.customer_id}, ${id}, 'Referral credit')`;
  revalidatePath('/', 'layout');
}

export async function setDealType(id: number, type: string) {
  await requireUser('owner');
  await db()`update wholesale_deals set deal_type = ${type === 'broker' ? 'broker' : 'stock'} where id = ${id}`;
  revalidatePath('/', 'layout');
}
