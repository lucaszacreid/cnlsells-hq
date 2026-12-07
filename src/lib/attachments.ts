'use server';
import { db } from './db';
import { requireUser } from './auth';
import { revalidatePath } from 'next/cache';

export async function saveAttachment(a: { entity: string; entityId: number; url: string; filename: string; size: number }) {
  await requireUser();
  if (!/^https:\/\//.test(a.url)) throw new Error('Bad file URL');
  await db()`insert into attachments (entity, entity_id, url, filename, size) values (${a.entity}, ${a.entityId}, ${a.url}, ${a.filename}, ${a.size})`;
  revalidatePath('/', 'layout');
}
export async function deleteAttachment(id: number) {
  await requireUser('owner');
  await db()`delete from attachments where id = ${id}`;
  revalidatePath('/', 'layout');
}
