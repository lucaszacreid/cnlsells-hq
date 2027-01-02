import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { setup } from '@/lib/actions';
import { Logo } from '@/components/Logo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Set up' };

export default async function Setup({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int n from users`;
  if (n > 0) redirect('/login');
  const { e } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <form action={setup} className="card w-full max-w-sm space-y-4 p-8">
        <Logo size={26} />
        <div><div className="display text-3xl">Welcome</div><div className="text-sm text-white/60">Create the owner login</div></div>
        {e && <p className="rounded-lg bg-red/15 p-3 text-sm font-bold text-red">Fill in every field. Passwords need 8+ characters.</p>}
        <div><label className="f" htmlFor="shop">Shop name</label><input id="shop" name="shop" className="fld" /></div>
        <div><label className="f" htmlFor="name">Your name</label><input id="name" name="name" required className="fld" /></div>
        <div><label className="f" htmlFor="email">Email</label><input id="email" name="email" type="email" required className="fld" /></div>
        <div><label className="f" htmlFor="password">Password (8+ characters)</label><input id="password" name="password" type="password" minLength={8} required className="fld" /></div>
        <button className="btn btn-hivis w-full">Create account</button>
      </form>
    </main>
  );
}
