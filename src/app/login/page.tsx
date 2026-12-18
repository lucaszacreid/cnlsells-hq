import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { DEMO } from '@/lib/mode';
import { db } from '@/lib/db';
import { createSession, getUser, type User } from '@/lib/auth';
import { Logo } from '@/components/Logo';
import { Submit } from '@/components/client';

export const dynamic = 'force-dynamic';

async function login(formData: FormData) {
  'use server';
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const pw = String(formData.get('password') || '');
  const [u] = await db()<(User & { password_hash: string })[]>`select * from users where email = ${email}`;
  if (!u || !(await bcrypt.compare(pw, u.password_hash))) redirect('/login?e=1');
  await createSession(u);
  redirect(u.role === 'owner' ? '/' : '/me');
}

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from users`;
  if (n === 0) redirect('/setup');
  if (await getUser()) redirect('/');
  const { e } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center bg-taupe p-4">
      <form action={login} className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-4"><Logo size={64} /><div><div className="display text-3xl">HQ</div><div className="text-sm text-taupe">Sign in to continue</div></div></div>
        {e && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">That email and password don't match.</p>}
        <div className="space-y-4">
          {DEMO && <p className="rounded-lg bg-[#fbefcf] p-3 text-sm text-[#7a5600]"><b>Demo with made-up data.</b> Sign in with the details already filled in and click around everything.</p>}
          <div><label className="f" htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required defaultValue={DEMO ? 'demo@butterflybrands.demo' : undefined} /></div>
          <div><label className="f" htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required defaultValue={DEMO ? 'demo1234' : undefined} /></div>
          <Submit className="w-full">Sign in</Submit>
        </div>
      </form>
    </main>
  );
}
