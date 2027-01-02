import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { Logo } from '@/components/Logo';
import { logout } from '@/lib/actions';
import { settings } from '@/lib/live';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  const s = await settings();
  return (
    <div className="min-h-screen">
      <header className="flex items-center gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
        <Link href="/live"><Logo size={22} /></Link>
        {s?.shop_name && <span className="hidden text-sm text-white/50 sm:inline">· {s.shop_name}</span>}
        <nav className="ml-auto flex items-center gap-1 text-[15px] font-bold">
          <Link href="/live" className="rounded-full px-3 py-1.5 hover:bg-white/10">Live</Link>
          <Link href="/streams" className="rounded-full px-3 py-1.5 hover:bg-white/10">Streams</Link>
          <Link href="/settings" className="rounded-full px-3 py-1.5 hover:bg-white/10">Settings</Link>
          <form action={logout}><button className="rounded-full px-3 py-1.5 text-white/50 hover:bg-white/10">Sign out</button></form>
        </nav>
      </header>
      {children}
    </div>
  );
}
