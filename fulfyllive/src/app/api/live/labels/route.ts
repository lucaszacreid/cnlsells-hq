import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { labelCheck } from '@/lib/labels';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  await requireUser('owner');
  const day = new URL(req.url).searchParams.get('day');
  const data = await labelCheck(day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined);
  // label links stay on this screen only
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store, private' } });
}
