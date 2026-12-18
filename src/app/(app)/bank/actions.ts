'use server';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { addDays } from '@/lib/dates';
import { suggest, MISREAD, type Ctx, suggestAcademy } from '@/lib/bankRules';
import { ACADEMY } from '@/lib/mode';
import type { BankRow } from '@/lib/bankImport';

async function context(): Promise<Ctx> {
  const sql = db();
  const suppliers = await sql`select i.id, i.supplier, (i.total_pence - coalesce((select sum(amount_pence) from invoice_payments p where p.invoice_id = i.id),0))::bigint owed from stock_invoices i order by i.order_date desc`;
  const customers = await sql`select c.id, c.name, coalesce(c.business,'') business,
    coalesce((select sum(d.total_pence - d.credit_used_pence - coalesce((select sum(amount_pence) from deal_payments p where p.deal_id = d.id),0)) from wholesale_deals d where d.customer_id = c.id and d.status <> 'cancelled'),0)::bigint owed from customers c`;
  const people = await sql`select id, name from people`;
  const overheads = await sql`select id, name, amount_pence from overheads where active`;
  const directors = (await sql`select name from users where role = 'owner'`).map((u: any) => String(u.name));
  const players = ACADEMY ? await sql`select p.id, p.first_name, coalesce(p.last_name,'') last_name, coalesce(p.parent_name,'') parent_name,
    coalesce((select sum(amount_pence - paid_pence) from player_fees f where f.player_id = p.id),0)::bigint owed from players p` : [];
  return { suppliers, customers, people, overheads, directors, players: players.map((x: any) => ({ ...x, owed: Number(x.owed) })) } as any;
}

export async function importBank(rows: BankRow[]) {
  await requireUser('owner');
  const sql = db();
  const ctx = await context();
  let added = 0, skipped = 0;
  for (const r of rows) {
    const s = ACADEMY ? suggestAcademy(r, ctx) : suggest(r, ctx);
    const res = await sql`insert into bank_txns (date, description, amount_pence, balance_pence, ext_key, category, note)
      values (${r.date}, ${r.description}, ${r.amount_pence}, ${r.balance_pence}, ${r.ext_key}, ${s.value}, ${s.why}) on conflict (ext_key) do nothing returning id`;
    res.length ? added++ : skipped++;
  }
  // money you said was coming: tick it off when a matching amount lands (within £1, up to 3 days early or 10 days late)
  await sql`update expected_receipts e set status = 'received', bank_txn_id = b.id from bank_txns b
    where e.status = 'expected' and b.amount_pence > 0 and abs(b.amount_pence - e.amount_pence) <= 100 and b.date between e.date - 3 and e.date + 10
    and not exists (select 1 from expected_receipts x where x.bank_txn_id = b.id)`;
  // latest balance on the statement becomes the cash figure on the dashboard
  const [last] = await sql`select date, balance_pence from bank_txns where balance_pence is not null order by date desc, id desc limit 1`;
  if (last) await sql`update settings set cash_balance_pence = ${last.balance_pence}, cash_balance_date = ${last.date}`;
  revalidatePath('/', 'layout');
  return { added, skipped };
}

export async function setCategory(id: number, category: string) {
  await requireUser('owner');
  await db()`update bank_txns set category = ${category}, note = '' where id = ${id} and status = 'new'`;
  revalidatePath('/bank');
}

/** Turns one bank line into the right record. Links to an existing record instead when one already matches (no double counting). */
async function recordOne(id: number) {
  const sql = db();
  const [t] = await sql`select * from bank_txns where id = ${id} and status = 'new'`;
  if (!t || !t.category) return false;
  const amt = Math.abs(Number(t.amount_pence)), [kind, ref] = String(t.category).split(/:(.*)/s);
  const near = (d: string, n: number) => [addDays(d, -n), addDays(d, n)];
  const [from, to] = near(t.date, 4);
  let link_type = kind, link_id: number | null = null, status = 'recorded';
  const supplier = String(t.description).split(' · ')[0].slice(0, 80);

  if (kind === 'exp' || kind === 'oh') {
    let category = ref, overhead_id: number | null = null;
    if (kind === 'oh') { const [o] = await sql`select id, category from overheads where id = ${Number(ref)}`; category = o?.category || 'Overheads'; overhead_id = o?.id ?? null; }
    const [ex] = await sql`select id from expenses where amount_pence = ${amt} and date between ${from} and ${to} and id not in (select link_id from bank_txns where link_type in ('exp','oh') and link_id is not null) limit 1`;
    if (ex) link_id = ex.id;
    else { const [n] = await sql`insert into expenses (date, category, supplier, description, amount_pence, method, overhead_id) values (${t.date}, ${category}, ${supplier}, ${'From bank statement'}, ${amt}, ${'Bank'}, ${overhead_id}) returning id`; link_id = n.id; }
  } else if (kind === 'stock' || kind === 'stockpay') {
    // Supplier payments rarely line up 1:1 with invoices (deposits, lump sums), so reconcile per supplier:
    // first use up payments you already entered on that supplier's invoices, then pay off their unpaid invoices oldest first,
    // and anything left over is flagged as paid with no invoice in the HQ yet.
    let supplier = '';
    if (kind === 'stock') { const [inv] = await sql`select supplier from stock_invoices where id = ${Number(ref)}`; supplier = inv?.supplier || ''; }
    else supplier = (String(t.description).match(/^To\s+([^•]+)/i) || [])[1]?.trim() || '';
    const sameSup = sql`(lower(regexp_replace(i.supplier, '[^a-zA-Z0-9]', '', 'g')) = lower(regexp_replace(${supplier}, '[^a-zA-Z0-9]', '', 'g')))`;
    const [pu] = await sql`select coalesce(sum(p.amount_pence),0)::bigint t from invoice_payments p join stock_invoices i on i.id = p.invoice_id where ${sameSup} and p.note not like 'From bank statement%'`;
    const supKey = 'sup:' + supplier.toLowerCase().replace(/[^a-z0-9]/g, '') + ';';
    const prev = await sql`select note from bank_txns where status = 'recorded' and note like ${supKey + '%'}`;
    const bu = { t: prev.reduce((a: number, r: any) => a + (Number((String(r.note).match(/covered:(\d+)/) || [])[1]) || 0), 0) };
    const covered = Math.max(0, Number(pu.t) - Number(bu.t));
    if (supplier && amt <= covered + 100) { link_type = 'stockcov'; await sql`update bank_txns set note = ${supKey + 'covered:' + amt} where id = ${id}`; }
    else {
      const usedCover = Math.min(covered, amt);
      let left = amt - usedCover;
      const unpaid = supplier ? await sql`select i.id, (i.total_pence - coalesce((select sum(amount_pence) from invoice_payments p where p.invoice_id = i.id),0))::bigint owed
        from stock_invoices i where ${sameSup} order by i.order_date, i.id` : [];
      for (const u of unpaid) {
        if (left <= 0) break;
        const owed = Number(u.owed); if (owed <= 0) continue;
        const pay = Math.min(owed, left);
        const [n] = await sql`insert into invoice_payments (invoice_id, date, amount_pence, method, note) values (${u.id}, ${t.date}, ${pay}, 'Bank', ${'From bank statement #' + id}) returning id`;
        link_id ??= n.id; left -= pay;
      }
      link_type = 'stockpart';
      await sql`update bank_txns set note = ${supKey + 'covered:' + usedCover + (left > 0 ? ';noinvoice:' + left : '')} where id = ${id}`;
    }
  } else if (kind === 'cust') {
    const deals = await sql`select d.id, (d.total_pence - d.credit_used_pence - coalesce((select sum(amount_pence) from deal_payments p where p.deal_id = d.id),0))::bigint owed
      from wholesale_deals d where d.customer_id = ${Number(ref)} and d.status <> 'cancelled' order by d.date`;
    const already = await sql`select p.id from deal_payments p join wholesale_deals d on d.id = p.deal_id where d.customer_id = ${Number(ref)} and p.amount_pence = ${amt} and p.date between ${from} and ${to} limit 1`;
    if (already.length) link_id = already[0].id;
    else {
      const deal = deals.find((d: any) => Number(d.owed) === amt) || deals.find((d: any) => Number(d.owed) > 0) || deals.at(-1);
      if (!deal) return false;
      const [n] = await sql`insert into deal_payments (deal_id, date, amount_pence, method, note) values (${deal.id}, ${t.date}, ${amt}, ${'Bank'}, ${'From bank statement'}) returning id`; link_id = n.id;
    }
  } else if (kind === 'team') {
    // mark their unpaid shifts as paid; if there are none, log the payment as a paid shift so labour shows in the profit numbers
    const already = await sql`select id from shifts where person_id = ${Number(ref)} and paid and paid_date = ${t.date} limit 1`;
    if (already.length) { await sql`update bank_txns set status = 'recorded', link_type = 'team', link_id = null where id = ${id}`; return true; }
    const unpaid = await sql`select id, pay_pence from shifts where person_id = ${Number(ref)} and not paid and date <= ${t.date} order by date`;
    let left = amt; const ids: number[] = [];
    for (const s of unpaid) { if (Number(s.pay_pence) <= left) { ids.push(s.id); left -= Number(s.pay_pence); } }
    if (ids.length) await sql`update shifts set paid = true, paid_date = ${t.date} where id in ${sql(ids)}`;
    if (left > 0 && !ids.length) { const [n] = await sql`insert into shifts (person_id, date, hours, pay_pence, paid, paid_date, notes) values (${Number(ref)}, ${t.date}, 0, ${left}, true, ${t.date}, ${'Paid from bank (no shift logged)'}) returning id`; link_id = n.id; }
  } else if (kind === 'whatnot') {
    const [p] = await sql`select id from platform_payouts where platform = 'whatnot' and amount_pence = ${amt} and date between ${addDays(t.date, -6)} and ${addDays(t.date, 2)} limit 1`;
    if (p) link_id = p.id;
    else { const [n] = await sql`insert into platform_payouts (platform, amount_pence, date, status, ext_key, notes) values ('whatnot', ${amt}, ${t.date}, 'Completed', ${'bank:' + t.ext_key}, 'From bank statement') on conflict (ext_key) do nothing returning id`; link_id = n?.id ?? null; }
  } else if (kind === 'wnew') {
    // a wholesale sale from someone not in Customers yet: add them, the deal and the payment in one go
    const payer = (String(t.description).match(/money added from\s+([^•]+)/i) || String(t.description).match(/^(?:From)\s+([^•]+)/i) || [])[1]?.trim() || 'Wholesale customer';
    const ref = (String(t.description).split('•')[1] || '').replace(/sent from revolut/i, '').trim();
    let [cu] = await sql`select id from customers where lower(name) = lower(${payer}) or lower(business) = lower(${payer}) limit 1`;
    if (!cu) [cu] = await sql`insert into customers (name, business, notes) values (${payer}, ${/\b(ltd|limited)\b/i.test(payer) ? payer : ''}, 'Added from bank statement') returning id`;
    const units = Number((ref.match(/x\s?(\d+)|(\d+)\s?x/i) || []).slice(1).find(Boolean)) || 0;
    const [deal] = await sql`insert into wholesale_deals (customer_id, date, description, units, total_pence, status, notes) values (${cu.id}, ${t.date}, ${ref || 'Wholesale stock'}, ${units}, ${amt}, 'delivered', 'Added from bank statement') returning id`;
    await sql`update wholesale_deals set invoice_no = ${'BB-' + String(t.date).slice(0, 4) + '-' + String(deal.id).padStart(4, '0')} where id = ${deal.id}`;
    const [n] = await sql`insert into deal_payments (deal_id, date, amount_pence, method, note) values (${deal.id}, ${t.date}, ${amt}, 'Bank', 'From bank statement') returning id`;
    link_type = 'wnew'; link_id = deal.id; void n;
  } else if (kind === 'teamnew') {
    const name = (String(t.description).match(/^To\s+([^•]+)/i) || [])[1]?.trim() || 'Team member';
    let [pe] = await sql`select id from people where lower(name) = lower(${name}) limit 1`;
    if (!pe) [pe] = await sql`insert into people (name, role, rate_type, notes) values (${name}, 'Packing / helper', 'shift', 'Added from bank statement') returning id`;
    const [n] = await sql`insert into shifts (person_id, date, hours, pay_pence, paid, paid_date, notes) values (${pe.id}, ${t.date}, 0, ${amt}, true, ${t.date}, 'Paid from bank (no shift logged)') returning id`;
    link_type = 'team'; link_id = n.id;
  } else if (kind === 'fee') {
    // a parent paying: clear that player's oldest unpaid fees first
    const owed = await sql`select id, (amount_pence - paid_pence)::bigint owed from player_fees where player_id = ${Number(ref)} and paid_pence < amount_pence order by date, id`;
    let left = amt; const parts: string[] = [];
    for (const f of owed) { if (left <= 0) break; const x = Math.min(left, Number(f.owed)); await sql`update player_fees set paid_pence = paid_pence + ${x}, paid_date = ${t.date}, method = 'Bank' where id = ${f.id}`; parts.push(`${f.id}=${x}`); left -= x; }
    if (left > 0) { const [n] = await sql`insert into player_fees (player_id, date, description, amount_pence, paid_pence, paid_date, method) values (${Number(ref)}, ${t.date}, 'Payment from bank (no fee was charged)', ${left}, ${left}, ${t.date}, 'Bank') returning id`; parts.push(`new${n.id}=${left}`); }
    await sql`update bank_txns set note = ${'fees:' + parts.join(',')} where id = ${id}`;
  } else if (kind === 'ignore' || kind === 'transfer') status = 'ignored';
  // tiktok, tax, director, personal, cash, stockpay, refund, other: sorted for the cash picture only (sales come from your stream imports)
  await sql`update bank_txns set status = ${status}, link_type = ${link_type}, link_id = ${link_id} where id = ${id}`;
  return true;
}

export async function recordTxn(id: number) { await requireUser('owner'); await recordOne(id); revalidatePath('/', 'layout'); }
export async function recordAll() {
  await requireUser('owner');
  const rows = await db()`select id from bank_txns where status = 'new' and category <> '' order by date`;
  let n = 0; for (const r of rows) if (await recordOne(r.id)) n++;
  revalidatePath('/', 'layout');
  return n;
}
export async function undoTxn(id: number) { await requireUser('owner'); await undoOne(id); revalidatePath('/', 'layout'); }
async function undoOne(id: number) {
  const sql = db();
  const [t] = await sql`select * from bank_txns where id = ${id}`;
  if (!t) return;
  // only remove records this bank line created
  if (t.link_id) {
    if (t.link_type === 'exp' || t.link_type === 'oh') await sql`delete from expenses where id = ${t.link_id} and description = 'From bank statement'`;
    if (t.link_type === 'stock') await sql`delete from invoice_payments where id = ${t.link_id} and note = 'From bank statement'`;
    if (t.link_type === 'cust') await sql`delete from deal_payments where id = ${t.link_id} and note = 'From bank statement'`;
    if (t.link_type === 'whatnot') await sql`delete from platform_payouts where id = ${t.link_id} and notes = 'From bank statement'`;
    if (t.link_type === 'team') await sql`delete from shifts where id = ${t.link_id} and notes = 'Paid from bank (no shift logged)'`;
    if (t.link_type === 'wnew') await sql`delete from wholesale_deals where id = ${t.link_id} and notes = 'Added from bank statement'`;
  }
  await sql`delete from invoice_payments where note = ${'From bank statement #' + id}`;
  if (String(t.note).startsWith('fees:')) for (const part of String(t.note).slice(5).split(',').filter(Boolean)) {
    const [k, v] = part.split('=');
    if (k.startsWith('new')) await sql`delete from player_fees where id = ${Number(k.slice(3))}`;
    else await sql`update player_fees set paid_pence = greatest(0, paid_pence - ${Number(v)}), paid_date = case when paid_pence - ${Number(v)} <= 0 then null else paid_date end where id = ${Number(k)}`;
  }
  await sql`update bank_txns set status = 'new', link_type = '', link_id = null, note = case when note like 'sup:%' or note like 'fees:%' then '' else note end where id = ${id}`;
}

export async function fixMisread() {
  await requireUser('owner');
  const sql = db();
  const bad = await sql.unsafe(`select * from bank_txns where ${MISREAD} order by date, id`);
  const good = await sql.unsafe(`select * from bank_txns where not (${MISREAD}) order by date, id`);
  const used = new Set<number>();
  const IN_KINDS = ['tiktok', 'whatnot', 'wnew', 'cust', 'refund', 'other_in'];
  let kept = 0;
  for (const b of bad) {
    if (!String(b.description).startsWith('Fee:')) {
      const core = String(b.description).replace(/^(CAR|MOS|MOA|MOR|ATM|FEE|TRA)\s+/, '').replace(/\s*Completed Main.*$/, '').replace(/\s*•\s*$/, '').trim().toLowerCase();
      const digits = String(Math.abs(Number(b.amount_pence)));
      const cands = good.filter((g: any) => !used.has(g.id) && g.date === b.date && String(g.description).toLowerCase().startsWith(core.slice(0, 30)));
      const g = cands.find((g: any) => String(Math.abs(Number(g.amount_pence))).endsWith(digits)) || cands[0];
      if (g) {
        used.add(g.id);
        const cat = String(b.category || ''), kind = cat.split(':')[0];
        const signOk = (IN_KINDS.includes(kind)) === (Number(g.amount_pence) > 0);
        if (g.status === 'new' && signOk && (['team', 'oh', 'cust'].includes(kind) || cat === 'exp:Freelancers & casual staff')) {
          await sql`update bank_txns set category = ${cat}, note = 'from your earlier sorting' where id = ${g.id}`; kept++;
        }
      }
    }
    await undoOne(b.id);
    await sql`delete from bank_txns where id = ${b.id}`;
  }
  revalidatePath('/', 'layout');
  return { removed: bad.length, kept };
}
export async function deleteAllBank() {
  await requireUser('owner');
  const n = await db()`select count(*)::int c from bank_txns where status <> 'new'`;
  if (n[0].c > 0) throw new Error('Undo recorded lines first');
  await db()`delete from bank_txns`;
  revalidatePath('/bank');
}

// ---------- money expected in ----------
export async function addExpected(f: FormData) {
  await requireUser('owner');
  const amt = Math.round(Number(String(f.get('amount') || '').replace(/[£,\s]/g, '')) * 100) || 0;
  if (amt > 0) await db()`insert into expected_receipts (date, amount_pence, source, note) values (${String(f.get('date') || '')}, ${amt}, ${String(f.get('source') || '')}, ${String(f.get('note') || '')})`;
  revalidatePath('/', 'layout');
}
export async function removeExpected(id: number) {
  await requireUser('owner');
  await db()`delete from expected_receipts where id = ${id}`;
  revalidatePath('/', 'layout');
}
export async function markExpectedReceived(id: number) {
  await requireUser('owner');
  await db()`update expected_receipts set status = 'received' where id = ${id}`;
  revalidatePath('/', 'layout');
}
