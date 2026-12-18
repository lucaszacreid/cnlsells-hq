import { DEMO } from '@/lib/mode';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { requireUser, destroySession } from '@/lib/auth';
import { Nav } from '@/components/Nav';
import { Logo } from '@/components/Logo';

async function logout() { 'use server'; await destroySession(); redirect('/login'); }

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[250px_minmax(0,1fr)]">
      <div className="bg-ink lg:min-h-screen"><aside className="sticky top-0 z-40 bg-ink px-4 py-3 lg:h-screen lg:overflow-y-auto lg:py-6">
        <Link href={u.role === 'owner' ? '/' : '/me'} className="mb-0 flex items-center gap-3 lg:mb-6">
          <Logo size={44} />
          <span className="display text-2xl text-white">HQ</span>
        </Link>
        <div className="mt-3 lg:mt-0"><Nav role={u.role} name={u.name} logout={logout} /></div>
      </aside></div>
      <div className="min-w-0">{DEMO && <div className="bg-[#fbefcf] px-4 py-2 text-center text-[13px] font-semibold text-[#7a5600]">Demo: every figure here is made up. Click around, add things, try any section.</div>}
      <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main></div>
    </div>
  );
}
