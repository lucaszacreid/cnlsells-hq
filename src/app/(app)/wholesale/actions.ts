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
  const st = ['offered', 'agreed', 'buyer_paid', 'supplier_paid', 'stock_in', 'delivered', 'closed'].includes(String(f.get('stage'))) ? String(f.get('stage')) : v.status === 'delivered' ? 'delivered' : 'agreed';
  const [deal] = await sql`insert into wholesale_deals ${sql({ ...v, customer_id: customerId, deal_type: dealType, stage: st, status: st === 'delivered' || st === 'closed' ? 'delivered' : v.status, stage_dates: sql.json({ [st]: v.date }) as any })} returning id`;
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

// ---------- deal tracker ----------
import { STAGES as _ST, statusFor, stageIndex } from '@/lib/dealStages';
import { randomBytes } from 'crypto';

async function syncCost(id: number) {
  const sql = db();
  const [c] = await sql`select count(*)::int n, coalesce(sum(amount_pence),0)::bigint t from deal_costs where deal_id = ${id}`;
  if (c.n > 0) await sql`update wholesale_deals set cost_pence = ${Number(c.t)} where id = ${id}`;
}
export async function setStage(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const stage = String(f.get('stage') || '');
  if (stage !== 'cancelled' && stageIndex(stage) < 0) return;
  const date = String(f.get('date') || today());
  const note = String(f.get('note') || '').trim();
  const pub = f.get('private') !== 'on';
  // every stage up to this one gets a date if it doesn't have one
  const [d] = await sql`select stage_dates from wholesale_deals where id = ${id}`;
  const dates: Record<string, string> = { ...(d?.stage_dates || {}) };
  if (stage !== 'cancelled') for (const s of _ST.slice(0, stageIndex(stage) + 1)) dates[s.key] ??= date;
  dates[stage] = date;
  await sql`update wholesale_deals set stage = ${stage}, status = ${statusFor(stage)}, stage_dates = ${sql.json(dates)},
    delivered_date = case when ${stageIndex(stage) >= stageIndex('delivered')} then coalesce(delivered_date, ${date}::date) else delivered_date end where id = ${id}`;
  await sql`insert into deal_events (deal_id, stage, note, public) values (${id}, ${stage}, ${note}, ${pub})`;
  revalidatePath('/', 'layout');
}
export async function addDealNote(id: number, f: FormData) {
  await requireUser('owner');
  const note = String(f.get('note') || '').trim();
  if (note) await db()`insert into deal_events (deal_id, stage, note, public) values (${id}, '', ${note}, ${f.get('private') !== 'on'})`;
  revalidatePath(`/wholesale/${id}`);
}
export async function deleteDealEvent(eid: number) {
  await requireUser('owner');
  await db()`delete from deal_events where id = ${eid}`;
  revalidatePath('/', 'layout');
}
export async function saveSourcing(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const supplier = String(f.get('supplier') || '').trim();
  const units = Math.round(Number(f.get('units')) || 0);
  const cpu = String(f.get('supplier_cpu') || '').trim() === '' ? null : toPence(f.get('supplier_cpu'));
  const sell = String(f.get('sell_cpu') || '').trim();
  const upd: Record<string, unknown> = { supplier, supplier_cpu_pence: cpu, expected_date: String(f.get('expected_date') || '') || null };
  if (units > 0) upd.units = units;
  if (sell !== '' && units > 0) upd.total_pence = Math.round(toPence(sell) * units);
  await sql`update wholesale_deals set ${sql(upd)} where id = ${id}`;
  if (supplier) await sql`insert into suppliers (name) values (${supplier}) on conflict (name) do nothing`;
  // keep the supplier cost line in step with units × supplier price, if it hasn't been entered by hand
  if (cpu != null) {
    const [d] = await sql`select units from wholesale_deals where id = ${id}`;
    const amt = Math.round(cpu * Number(d.units || 0));
    const [ex] = await sql`select id from deal_costs where deal_id = ${id} and kind = 'supplier' and description = 'Stock from supplier' limit 1`;
    if (ex) await sql`update deal_costs set amount_pence = ${amt} where id = ${ex.id}`;
    else if (amt > 0) await sql`insert into deal_costs (deal_id, kind, description, amount_pence) values (${id}, 'supplier', 'Stock from supplier', ${amt})`;
    await syncCost(id);
  }
  revalidatePath('/', 'layout');
}
export async function addDealCost(id: number, f: FormData) {
  await requireUser('owner');
  const amt = toPence(f.get('amount'));
  if (amt > 0) await db()`insert into deal_costs (deal_id, kind, description, amount_pence, paid_date) values (${id}, ${String(f.get('kind') || 'other')}, ${String(f.get('description') || '')}, ${amt}, ${String(f.get('paid_date') || '') || null})`;
  await syncCost(id);
  revalidatePath('/', 'layout');
}
export async function markCostPaid(cid: number, dealId: number) {
  await requireUser('owner');
  await db()`update deal_costs set paid_date = coalesce(paid_date, current_date) where id = ${cid}`;
  revalidatePath(`/wholesale/${dealId}`);
}
export async function deleteDealCost(cid: number, dealId: number) {
  await requireUser('owner');
  const sql = db();
  await sql`delete from deal_costs where id = ${cid}`;
  const [c] = await sql`select count(*)::int n from deal_costs where deal_id = ${dealId}`;
  if (c.n === 0) await sql`update wholesale_deals set cost_pence = null where id = ${dealId}`; else await syncCost(dealId);
  revalidatePath('/', 'layout');
}
export async function shareTracker(id: number) {
  await requireUser('owner');
  await db()`update wholesale_deals set track_token = coalesce(track_token, ${randomBytes(9).toString('base64url')}) where id = ${id}`;
  revalidatePath(`/wholesale/${id}`);
}

async function syncLines(id: number) {
  const sql = db();
  const [t] = await sql`select count(*)::int n, coalesce(sum(qty),0)::int units, coalesce(sum(qty * unit_pence),0)::bigint total from deal_lines where deal_id = ${id}`;
  if (t.n > 0) await sql`update wholesale_deals set units = ${t.units}, total_pence = ${Number(t.total)} where id = ${id}`;
}
export async function addDealLine(id: number, f: FormData) {
  await requireUser('owner');
  const description = String(f.get('description') || '').trim();
  const qty = Math.round(Number(f.get('qty')) || 0);
  const unit = toPence(f.get('unit'));
  if (description && qty > 0) await db()`insert into deal_lines (deal_id, description, qty, unit_pence) values (${id}, ${description}, ${qty}, ${unit})`;
  await syncLines(id);
  revalidatePath('/', 'layout');
}
export async function deleteDealLine(lid: number, id: number) {
  await requireUser('owner');
  await db()`delete from deal_lines where id = ${lid} and deal_id = ${id}`;
  await syncLines(id);
  revalidatePath('/', 'layout');
}

// Quick invoice: customer + line items in one form. Creates the deal, its lines and a buyer link, then opens the invoice.
export async function createInvoice(f: FormData) {
  await requireUser('owner');
  const sql = db();
  const g = (k: string) => String(f.get(k) || '').trim();
  let customerId = Number(f.get('customer_id')) || 0;
  if (!customerId && g('new_name')) {
    const [c] = await sql`insert into customers (name, business, address, email, phone) values (${g('new_name')}, ${g('new_business')}, ${g('new_address')}, ${g('new_email')}, ${g('new_phone')}) returning id`;
    customerId = c.id;
  }
  if (!customerId) redirect('/wholesale/invoice/new?err=customer');
  const lines: { description: string; qty: number; unit: number }[] = [];
  for (let i = 0; i < 30; i++) {
    const desc = g(`desc_${i}`), qty = Math.round(Number(f.get(`qty_${i}`)) || 0);
    if (desc && qty > 0) lines.push({ description: desc, qty, unit: toPence(f.get(`unit_${i}`)) });
  }
  if (!lines.length) redirect('/wholesale/invoice/new?err=lines');
  const date = g('date') || today();
  const units = lines.reduce((a, l) => a + l.qty, 0), total = lines.reduce((a, l) => a + l.qty * l.unit, 0);
  const description = lines.length === 1 ? lines[0].description : `${lines[0].description} + ${lines.length - 1} more`;
  const token = randomBytes(9).toString('base64url');
  const depPct = Number(f.get('deposit_pct')) || 0, depAmt = toPence(f.get('deposit_amount'));
  const deposit = Math.max(0, Math.min(total, depAmt || Math.round(total * Math.min(100, depPct) / 100)));
  const [deal] = await sql`insert into wholesale_deals ${sql({ customer_id: customerId, date, invoice_no: g('invoice_no'), description, units, total_pence: total,
    deposit_pence: deposit, deposit_due: deposit ? (g('deposit_due') || date) : null, expected_date: g('expected_date') || null,
    due_date: g('due_date') || null, notes: g('notes'), status: 'agreed', stage: 'agreed', deal_type: f.get('deal_type') === 'broker' ? 'broker' : 'stock',
    supplier: g('supplier'), stage_dates: sql.json({ agreed: date }) as any, track_token: token })} returning id`;
  if (!g('invoice_no')) await sql`update wholesale_deals set invoice_no = ${'BB-' + date.slice(0, 4) + '-' + String(deal.id).padStart(4, '0')} where id = ${deal.id}`;
  for (const l of lines) await sql`insert into deal_lines (deal_id, description, qty, unit_pence) values (${deal.id}, ${l.description}, ${l.qty}, ${l.unit})`;
  if (g('supplier')) await sql`insert into suppliers (name) values (${g('supplier')}) on conflict (name) do nothing`;
  revalidatePath('/', 'layout');
  redirect(`/wholesale/${deal.id}/invoice?new=1`);
}

export async function setDeposit(id: number, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const [d] = await sql`select total_pence, credit_used_pence from wholesale_deals where id = ${id}`;
  if (!d) return;
  const net = Number(d.total_pence) - Number(d.credit_used_pence);
  const pct = Number(f.get('deposit_pct')) || 0, amt = toPence(f.get('deposit_amount'));
  const deposit = f.get('clear') ? 0 : Math.max(0, Math.min(net, amt || Math.round(net * Math.min(100, pct) / 100)));
  const g = (k: string) => String(f.get(k) || '').trim();
  await sql`update wholesale_deals set deposit_pence = ${deposit}, deposit_due = ${deposit ? g('deposit_due') || null : null},
    due_date = ${g('due_date') || null}, expected_date = coalesce(${g('expected_date') || null}::date, expected_date) where id = ${id}`;
  revalidatePath('/', 'layout');
}
