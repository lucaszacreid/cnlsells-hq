import { BRAND } from '@/lib/brand';
import { DEFAULT_TERMS } from '@/lib/terms';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import bcrypt from 'bcryptjs';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/finance';
import { ACADEMY, DEMO } from '@/lib/mode';
import { PageHeader, Card, Field, Badge } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';

export const dynamic = 'force-dynamic';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

async function saveBusiness(f: FormData) {
  'use server';
  await requireUser('owner');
  const g = (k: string) => String(f.get(k) || '').trim();
  await db()`update settings set business_name = ${g('business_name')}, legal_name = ${g('legal_name')}, address = ${g('address')},
    accountant = ${g('accountant')}, accountant_email = ${g('accountant_email')}, company_number = ${g('company_number')}, utr = ${g('utr')},
    incorporation_date = ${g('incorporation_date') || null}, confirmation_date = ${g('confirmation_date') || null},
    year_end_month = ${Number(g('year_end_month')) || 3}, year_end_day = ${Number(g('year_end_day')) || 31}, vat_registered = ${g('vat') === 'yes'},
    tiktok_account = ${g('tiktok_account')}, pay_account_name = ${g('pay_account_name')}, pay_sort_code = ${g('pay_sort_code')}, pay_account_no = ${g('pay_account_no')},
    invoice_email = ${g('invoice_email')}, invoice_terms_days = ${Number(g('invoice_terms_days')) || 14} where id = 1`;
  revalidatePath('/', 'layout');
  redirect('/settings?saved=1');
}
async function saveTerms(f: FormData) {
  'use server';
  await requireUser('owner');
  const t = String(f.get('reset') ? '' : f.get('sale_terms') || '').trim();
  await db()`update settings set sale_terms = ${t === DEFAULT_TERMS.trim() ? '' : t} where id = 1`;
  revalidatePath('/', 'layout');
  redirect('/settings?saved=1');
}
async function saveReferral(f: FormData) {
  'use server';
  await requireUser('owner');
  const mode = String(f.get('mode')) === 'percent' ? 'percent' : 'fixed';
  await db()`update settings set referral_mode = ${mode}, referral_value = ${Number(String(f.get('value') || '0').replace(/[£%,\s]/g, '')) || 0}, referral_first_only = ${f.get('first') === 'on'} where id = 1`;
  revalidatePath('/', 'layout');
  redirect('/settings?saved=1');
}
async function addUser(f: FormData) {
  'use server';
  if (DEMO) redirect('/settings?err=demo');
  await requireUser('owner');
  const email = String(f.get('email') || '').trim().toLowerCase(), name = String(f.get('name') || '').trim(), pw = String(f.get('password') || '');
  if (!email || !name || pw.length < 8) redirect('/settings?err=user');
  await db()`insert into users (email, name, password_hash, role) values (${email}, ${name}, ${await bcrypt.hash(pw, 10)}, ${String(f.get('role')) === 'owner' ? 'owner' : 'staff'})
    on conflict (email) do update set name = excluded.name, password_hash = excluded.password_hash, role = excluded.role`;
  revalidatePath('/settings');
  redirect('/settings?saved=1');
}
async function makeInvite(f: FormData) {
  'use server';
  if (DEMO) redirect('/settings?err=demo');
  await requireUser('owner');
  const name = String(f.get('name') || '').trim();
  if (!name) redirect('/settings?err=user');
  await db()`insert into invites (name, role) values (${name}, ${String(f.get('role')) === 'owner' ? 'owner' : 'staff'})`;
  revalidatePath('/settings');
  redirect('/settings?saved=1#invites');
}
async function cancelInvite(token: string) {
  'use server';
  if (DEMO) redirect('/settings?err=demo');
  await requireUser('owner');
  await db()`delete from invites where token = ${token} and used_at is null`;
  revalidatePath('/settings');
}
async function removeUser(id: number) {
  'use server';
  if (DEMO) redirect('/settings?err=demo');
  const me = await requireUser('owner');
  if (id === me.id) return;
  await db()`delete from users where id = ${id}`;
  revalidatePath('/settings');
}
async function changePw(f: FormData) {
  'use server';
  if (DEMO) redirect('/settings?err=demo');
  const me = await requireUser();
  const pw = String(f.get('password') || '');
  if (pw.length < 8) redirect('/settings?err=pw');
  await db()`update users set password_hash = ${await bcrypt.hash(pw, 10)} where id = ${me.id}`;
  redirect('/settings?saved=1');
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; err?: string; welcome?: string }> }) {
  const me = await requireUser('owner');
  const s = await getSettings();
  const users = await db()`select id, name, email, role from users order by role, name`;
  const invites = await db()`select token, name, role, expires_at from invites where used_at is null and expires_at > now() order by created_at desc`;
  const q = await searchParams;
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') || 'https'}://${h.get('host')}`;
  return (
    <>
      <PageHeader title="Settings" sub={q.welcome ? 'Welcome! Start by checking your company details. They drive every deadline and the month-end statements.' : 'Company details, logins and passwords.'} />
      {q.saved && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Saved.</p>}
      {q.err && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">Fill in every field. Passwords need at least 8 characters.</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Company details">
          <form action={saveBusiness} className="grid gap-4 sm:grid-cols-2">
            <Field label="Registered company name (on invoices)"><input name="legal_name" defaultValue={s.legal_name} /></Field>
            <Field label="Trading name"><input name="business_name" defaultValue={s.business_name} /></Field>
            {ACADEMY ? <input type="hidden" name="tiktok_account" value={(s as any).tiktok_account ?? ''} /> : <Field label="TikTok Shop account"><input name="tiktok_account" defaultValue={(s as any).tiktok_account ?? ''} /></Field>}
            <Field label="Registered address" className="sm:col-span-2"><input name="address" defaultValue={s.address} /></Field>
            <Field label="Company number"><input name="company_number" defaultValue={s.company_number} /></Field>
            <Field label="Corporation Tax UTR"><input name="utr" defaultValue={s.utr} /></Field>
            <Field label="Incorporation date"><input type="date" name="incorporation_date" defaultValue={s.incorporation_date ?? ''} /></Field>
            <Field label="Confirmation statement review date"><input type="date" name="confirmation_date" defaultValue={s.confirmation_date ?? ''} /></Field>
            <Field label="Financial year ends: day"><input name="year_end_day" inputMode="numeric" defaultValue={s.year_end_day} /></Field>
            <Field label="Financial year ends: month"><select name="year_end_month" defaultValue={s.year_end_month}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
            <Field label="Accountant"><input name="accountant" defaultValue={s.accountant} /></Field>
            <Field label="Accountant email"><input type="email" name="accountant_email" defaultValue={s.accountant_email} /></Field>
            <Field label="VAT registered?"><select name="vat" defaultValue={s.vat_registered ? 'yes' : 'no'}><option value="no">No</option><option value="yes">Yes</option></select></Field>
            <div className="sm:col-span-2 mt-2 border-t border-line pt-4 text-[14px] font-bold">On your wholesale invoices</div>
            <Field label="Invoice email"><input type="email" name="invoice_email" defaultValue={(s as any).invoice_email ?? ''} /></Field>
            <Field label="Payment terms (days)"><input name="invoice_terms_days" inputMode="numeric" defaultValue={(s as any).invoice_terms_days ?? 14} /></Field>
            <Field label="Pay to: account name"><input name="pay_account_name" defaultValue={(s as any).pay_account_name ?? ''} /></Field>
            <Field label="Sort code"><input name="pay_sort_code" inputMode="numeric" defaultValue={(s as any).pay_sort_code ?? ''} /></Field>
            <Field label="Account number"><input name="pay_account_no" inputMode="numeric" defaultValue={(s as any).pay_account_no ?? ''} /></Field>
            <div className="flex items-end"><Submit className="w-full">Save details</Submit></div>
          </form>
          {!ACADEMY && <form action={saveTerms} className="mt-6 border-t border-line pt-4">
            <div className="text-[14px] font-bold">Conditions of Sale</div>
            <p className="mb-2 text-[13px] text-taupe">Printed on page 2 of every wholesale invoice and shown on the buyer's tracker link. A line starting "1.", "2." etc. is a heading. {'{company}'} becomes your registered name.</p>
            <textarea name="sale_terms" rows={14} className="w-full font-mono text-[12px]" defaultValue={(s as any).sale_terms?.trim() || DEFAULT_TERMS} />
            <div className="mt-2 flex flex-wrap gap-2"><Submit variant="light">Save conditions</Submit>{(s as any).sale_terms?.trim() && <button name="reset" value="1" className="rounded-lg px-3 py-2 text-[13px] font-bold underline">Reset to the standard wording</button>}</div>
          </form>}
          <p className="mt-4 text-[13px] text-taupe">Your incorporation date, accounting reference date (year end) and confirmation statement date are on the Companies House register. Search "{BRAND.name}" at find-and-update.company-information.service.gov.uk.</p>
        </Card>
        <div className="space-y-6">
          <Card title="Logins">
            <ul className="mb-4 divide-y divide-line">{users.map((u: any) => (
              <li key={u.id} className="flex items-center justify-between gap-2 py-2"><span><b>{u.name}</b> <span className="text-[13px] text-taupe">{u.email}</span></span>
                <span className="flex items-center gap-2"><Badge tone={u.role === 'owner' ? 'dark' : 'plain'}>{u.role === 'owner' ? 'Owner' : 'Team member'}</Badge>{u.id !== me.id && <ConfirmDelete label="×" message={`Remove ${u.name}'s login?`} action={removeUser.bind(null, u.id)} />}</span></li>))}</ul>
            <form action={addUser} className="grid gap-3 sm:grid-cols-2">
              <Field label="Name"><input name="name" required /></Field>
              <Field label="Email"><input type="email" name="email" required /></Field>
              <Field label="Password (8+)"><input type="password" name="password" minLength={8} required /></Field>
              <Field label="Access"><select name="role"><option value="staff">{ACADEMY ? 'Coach: own sessions & pay' : 'Team member: own shifts, hours & pay, plus Pick & Pack'}</option><option value="owner">Owner: everything</option></select></Field>
              <div className="sm:col-span-2"><Submit>Add login</Submit></div>
            </form>
            <div id="invites" className="mt-6 border-t border-line pt-4">
              <div className="text-[14px] font-bold">Invite link</div>
              <p className="mb-2 text-[13px] text-taupe">Send someone a one-time link. They pick their own email and password. Links expire after 14 days.</p>
              {invites.length > 0 && <ul className="mb-3 space-y-2">{invites.map((i: any) => (
                <li key={i.token} className="rounded-lg bg-paper p-2 text-[13px]"><div className="flex items-center justify-between gap-2"><b>{i.name}</b><span className="flex items-center gap-2"><Badge tone={i.role === 'owner' ? 'dark' : 'plain'}>{i.role === 'owner' ? 'Owner' : 'Team member'}</Badge><ConfirmDelete label="×" message={`Cancel ${i.name}'s invite?`} action={cancelInvite.bind(null, i.token)} /></span></div>
                  <input readOnly className="mt-1 w-full font-mono text-[12px]" value={`${origin}/invite/${i.token}`} /></li>))}</ul>}
              <form action={makeInvite} className="grid gap-3 sm:grid-cols-2">
                <Field label="Their name"><input name="name" required /></Field>
                <Field label="Access"><select name="role"><option value="staff">Team member</option><option value="owner">Owner: everything</option></select></Field>
                <div className="sm:col-span-2"><Submit variant="light">Make invite link</Submit></div>
              </form>
            </div>
            <p className="mt-3 text-[13px] text-taupe">Adding an email that already exists resets its password. Tip: create team logins from the Team page so they're linked to their shifts automatically.</p>
          </Card>
          {!ACADEMY && <Card title="Referral credit">
            <form action={saveReferral} className="space-y-3">
              <p className="text-[13px] text-ink2">What a customer earns when someone they referred makes a wholesale deal. You can always change the amount on each deal.</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type"><select name="mode" defaultValue={s.referral_mode}><option value="fixed">Fixed £ amount</option><option value="percent">% of the deal</option></select></Field>
                <Field label="Amount (£ or %)"><input name="value" inputMode="decimal" defaultValue={Number(s.referral_value)} /></Field>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="first" defaultChecked={s.referral_first_only} className="h-5 w-5" /> Only on the referred customer's first deal</label>
              <Submit variant="light">Save referral settings</Submit>
            </form>
          </Card>}
          <Card title="Change my password">
            <form action={changePw} className="flex flex-wrap items-end gap-3"><Field label="New password" className="min-w-48 flex-1"><input type="password" name="password" minLength={8} required /></Field><Submit>Change</Submit></form>
          </Card>
        </div>
      </div>
    </>
  );
}
