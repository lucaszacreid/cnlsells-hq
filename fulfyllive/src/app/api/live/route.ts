import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { liveState } from '@/lib/state';

export const dynamic = 'force-dynamic';

export async function GET() {
  await requireUser('owner');
  return NextResponse.json(await liveState(), { headers: { 'cache-control': 'no-store, private' } });
}
