'use server';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function addKitItem(f: FormData) {
  await requireUser('owner');
  const g = (k: string, n = 200) => String(f.get(k) || '').trim().slice(0, n);
  const name = g('name', 120); if (!name) return;
  let url = g('url', 2000);
  if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  await db()`insert into kit_items (section, name, note, url, sort) values (${g('section', 80)}, ${name}, ${g('note', 400)}, ${url}, (select coalesce(max(sort), 0) + 1 from kit_items))`;
  revalidatePath('/kit');
}
export async function deleteKitItem(id: number) {
  await requireUser('owner');
  await db()`delete from kit_items where id = ${id}`;
  revalidatePath('/kit');
}
