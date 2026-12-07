import 'server-only';
import { put } from '@vercel/blob';
import { db } from './db';

export const filesEnabled = () => !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

/** Store one file privately in Vercel Blob and attach it to a record. */
export async function storeFile(file: File, entity: string, id: number) {
  const b = await put(`${entity}/${id}/${file.name.replace(/[^\w.\-]+/g, '_')}`, file, { access: 'private', addRandomSuffix: true, contentType: file.type || undefined });
  await db()`insert into attachments (entity, entity_id, url, filename, size) values (${entity}, ${id}, ${b.url}, ${file.name}, ${file.size})`;
}

/** Save files from a form field (e.g. a receipt photo) and attach them to a record. */
export async function saveFormFiles(f: FormData, field: string, entity: string, id: number) {
  if (!filesEnabled()) return;
  for (const v of f.getAll(field)) if (v instanceof File && v.size > 0) await storeFile(v, entity, id);
}
