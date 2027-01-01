import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { binBoard } from '@/lib/bins';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  await requireUser('owner');
  const day = new URL(req.url).searchParams.get('day');
  const data = await binBoard(day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined);
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}
