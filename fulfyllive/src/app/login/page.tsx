import { redirect } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/lib/db';
import { login } from '@/lib/actions';
import { Logo } from '@/components/Logo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int n from users`;
  if (n === 0) redirect('/setup');
  const { e } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <form action={login} className="card w-full max-w-sm space-y-4 p-8">
        <Link href="/"><Logo size={26} /></Link>
        <div className="display text-3xl">Sign in</div>
        {e && <p className="rounded-lg bg-red/15 p-3 text-sm font-bold text-red">That email and password don’t match.</p>}
        <div><label className="f" htmlFor="email">Email</label><input id="email" name="email" type="email" required className="fld" /></div>
        <div><label className="f" htmlFor="password">Password</label><input id="password" name="password" type="password" required className="fld" /></div>
        <button className="btn btn-hivis w-full">Sign in</button>
      </form>
    </main>
  );
}
