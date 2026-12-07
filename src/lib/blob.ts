import 'server-only';
import { put } from '@vercel/blob';
import { db } from './db';

/** Save files from a form field (e.g. a receipt photo) and attach them to a record. */
export async function saveFormFiles(f: FormData, field: string, entity: string, id: number) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  for (const v of f.getAll(field)) {
    if (!(v instanceof File) || v.size === 0) continue;
    const b = await put(`${entity}/${id}/${v.name.replace(/[^\w.\-]+/g, '_')}`, v, { access: 'public', addRandomSuffix: true });
    await db()`insert into attachments (entity, entity_id, url, filename, size) values (${entity}, ${id}, ${b.url}, ${v.name}, ${v.size})`;
  }
}
