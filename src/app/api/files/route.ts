import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getUser } from '@/lib/auth';
import { storeFile, filesEnabled } from '@/lib/blob';

const ENTITIES = new Set(['expense', 'stock', 'stream', 'deal', 'customer']);

export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return NextResponse.json({ error: 'Not logged in' }, { status: 401 });
  if (!filesEnabled()) return NextResponse.json({ error: 'File storage is not connected' }, { status: 503 });
  const f = await req.formData();
  const entity = String(f.get('entity')), id = Number(f.get('id')), file = f.get('file');
  if (!ENTITIES.has(entity) || !id || !(file instanceof File)) return NextResponse.json({ error: 'Bad upload' }, { status: 400 });
  await storeFile(file, entity, id);
  revalidatePath('/', 'layout');
  return NextResponse.json({ ok: true });
}
