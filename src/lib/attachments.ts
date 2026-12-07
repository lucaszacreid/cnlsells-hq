'use server';
import { db } from './db';
import { requireUser } from './auth';
import { revalidatePath } from 'next/cache';

export async function deleteAttachment(id: number) {
  await requireUser('owner');
  await db()`delete from attachments where id = ${id}`;
  revalidatePath('/', 'layout');
}
