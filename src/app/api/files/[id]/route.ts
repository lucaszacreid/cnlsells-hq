import { NextResponse } from 'next/server';
import { get } from '@vercel/blob';
import { getUser } from '@/lib/auth';
import { db } from '@/lib/db';

// Private files are only served to logged-in users, through this route.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u) return new NextResponse('Not logged in', { status: 401 });
  const [a] = await db()`select * from attachments where id = ${Number((await params).id)}`;
  if (!a) return new NextResponse('Not found', { status: 404 });
  const r = await get(a.url, { access: 'private' });
  if (!r) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(r.stream as any, {
    headers: {
      'content-type': (r as any).blob?.contentType || r.headers?.get?.('content-type') || 'application/octet-stream',
      'content-disposition': `inline; filename="${String(a.filename).replace(/[^\w.\- ]+/g, '_')}"`,
      'cache-control': 'private, max-age=300',
    },
  });
}
