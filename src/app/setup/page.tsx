import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { createSession, type User } from '@/lib/auth';
import { Logo } from '@/components/Logo';
import { Submit } from '@/components/client';

export const dynamic = 'force-dynamic';

async function setup(formData: FormData) {
  'use server';
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from users`;
  if (n > 0) redirect('/login');
  const name = String(formData.get('name') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const pw = String(formData.get('password') || '');
  if (!name || !email || pw.length < 8) redirect('/setup?e=1');
  const hash = await bcrypt.hash(pw, 10);
  const [u] = await db()<User[]>`insert into users (email, name, password_hash, role) values (${email}, ${name}, ${hash}, 'owner') returning id, email, name, role`;
  await createSession(u);
  redirect('/settings?welcome=1');
}

export default async function Setup({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from users`;
  if (n > 0) redirect('/login');
  const { e } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center bg-taupe p-4">
      <form action={setup} className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-4"><Logo size={64} /><div><div className="display text-3xl">Welcome</div><div className="text-sm text-taupe">Create the owner account</div></div></div>
        {e && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">Fill in every field. Passwords need at least 8 characters.</p>}
        <div className="space-y-4">
          <div><label className="f" htmlFor="name">Your name</label><input id="name" name="name" required /></div>
          <div><label className="f" htmlFor="email">Email</label><input id="email" name="email" type="email" required /></div>
          <div><label className="f" htmlFor="password">Password (8+ characters)</label><input id="password" name="password" type="password" minLength={8} required /></div>
          <Submit className="w-full">Create account</Submit>
        </div>
      </form>
    </main>
  );
}
