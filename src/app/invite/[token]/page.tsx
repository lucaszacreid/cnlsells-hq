import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { createSession, type User } from '@/lib/auth';
import { Logo } from '@/components/Logo';
import { Submit } from '@/components/client';

export const dynamic = 'force-dynamic';

type Invite = { token: string; name: string; role: string };
async function findInvite(token: string) {
  const [i] = await db()<Invite[]>`select token, name, role from invites where token = ${token} and used_at is null and expires_at > now()`;
  return i ?? null;
}

async function accept(formData: FormData) {
  'use server';
  const token = String(formData.get('token') || '');
  const name = String(formData.get('name') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const pw = String(formData.get('password') || '');
  if (!name || !email || pw.length < 8) redirect(`/invite/${token}?e=1`);
  const hash = await bcrypt.hash(pw, 10);
  const u = await db().begin(async sql => {
    const [i] = await sql<Invite[]>`update invites set used_at = now() where token = ${token} and used_at is null and expires_at > now() returning token, name, role`;
    if (!i) return null;
    const [taken] = await sql`select 1 from users where email = ${email}`;
    if (taken) throw new Error('taken');
    const [row] = await sql<User[]>`insert into users (email, name, password_hash, role) values (${email}, ${name}, ${hash}, ${i.role === 'owner' ? 'owner' : 'staff'}) returning id, email, name, role`;
    return row;
  }).catch(e => (e instanceof Error && e.message === 'taken' ? 'taken' as const : Promise.reject(e)));
  if (u === 'taken') redirect(`/invite/${token}?e=taken`);
  if (!u) redirect(`/invite/${token}`);
  await createSession(u);
  redirect('/');
}

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ e?: string }> }) {
  const { token } = await params;
  const { e } = await searchParams;
  const i = await findInvite(token);
  return (
    <main className="grid min-h-screen place-items-center bg-taupe p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-4"><Logo size={64} /><div><div className="display text-3xl">Welcome</div><div className="text-sm text-taupe">{i ? 'Set up your login' : 'Invite link'}</div></div></div>
        {!i ? (
          <p className="text-sm">This invite link has already been used or has expired. Ask the owner for a new one, or <a className="underline" href="/login">sign in</a>.</p>
        ) : (
          <form action={accept} className="space-y-4">
            <input type="hidden" name="token" value={token} />
            {e === '1' && <p className="rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">Fill in every field. Passwords need at least 8 characters.</p>}
            {e === 'taken' && <p className="rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">That email already has a login. Use a different email, or sign in instead.</p>}
            <div><label className="f" htmlFor="name">Your name</label><input id="name" name="name" defaultValue={i.name} required /></div>
            <div><label className="f" htmlFor="email">Email</label><input id="email" name="email" type="email" required /></div>
            <div><label className="f" htmlFor="password">Choose a password (8+ characters)</label><input id="password" name="password" type="password" minLength={8} required /></div>
            <p className="text-xs text-taupe">You&apos;ll have {i.role === 'owner' ? 'owner' : 'team'} access. This link works once.</p>
            <Submit className="w-full">Create login</Submit>
          </form>
        )}
      </div>
    </main>
  );
}
