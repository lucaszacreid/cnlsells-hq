'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { toPence } from '@/lib/money';

export async function saveSupplier(id: number | null, f: FormData) {
  await requireUser('owner');
  const sql = db();
  const v = { name: String(f.get('name') || '').trim(), contact: String(f.get('contact') || ''), email: String(f.get('email') || ''), phone: String(f.get('phone') || ''),
    terms_days: String(f.get('terms_days') || '').trim() === '' ? null : Math.round(Number(f.get('terms_days')) || 0),
    target_cpu_pence: String(f.get('target_cpu') || '').trim() === '' ? null : toPence(f.get('target_cpu')), notes: String(f.get('notes') || '') };
  if (!v.name) return;
  if (id) {
    const [old] = await sql`select name from suppliers where id = ${id}`;
    await sql`update suppliers set ${sql(v)} where id = ${id}`;
    // renaming a supplier renames it on their invoices too
    if (old && old.name !== v.name) await sql`update stock_invoices set supplier = ${v.name} where supplier = ${old.name}`;
    revalidatePath('/', 'layout'); redirect(`/suppliers/${id}?saved=1`);
  }
  const [r] = await sql`insert into suppliers ${sql(v)} on conflict (name) do update set contact = excluded.contact returning id`;
  revalidatePath('/', 'layout'); redirect(`/suppliers/${r.id}`);
}
