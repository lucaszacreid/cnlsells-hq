'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { ACADEMY } from '@/lib/mode';

const RESELLER = [
  { href: '/', label: 'Dashboard' },
  { href: '/live', label: 'Live profit' },
  { href: '/costs', label: 'Item costs' },
  { href: '/numbers', label: 'The numbers' },
  { href: '/insights', label: 'Profit & insights' },
  { href: '/pick-pack', label: 'Pick & Pack' },
  { href: '/sales', label: 'Sales & streams' },
  { href: '/wholesale', label: 'Wholesale' },
  { href: '/customers', label: 'Customers' },
  { href: '/stock', label: 'Stock & invoices' },
  { href: '/suppliers', label: 'Suppliers' },
  { href: '/bank', label: 'Bank' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/overheads', label: 'Overheads' },
  { href: '/team', label: 'Team & hours' },
  { href: '/kit', label: 'Setup kit' },
  { href: '/forecast', label: 'Forecast' },
  { href: '/reports', label: 'Reports & statements' },
  { href: '/deadlines', label: 'Deadlines' },
  { href: '/settings', label: 'Settings' },
];
const ACADEMY_NAV = [
  { href: '/', label: 'Dashboard' },
  { href: '/players', label: 'Players' },
  { href: '/groups', label: 'Groups' },
  { href: '/sessions', label: 'Sessions & registers' },
  { href: '/fees', label: 'Fees' },
  { href: '/money', label: 'Money in & out' },
  { href: '/bank', label: 'Bank' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/overheads', label: 'Regular costs' },
  { href: '/team', label: 'Coaches & pay' },
  { href: '/reports', label: 'Reports & statements' },
  { href: '/deadlines', label: 'Deadlines' },
  { href: '/settings', label: 'Settings' },
];
const OWNER = ACADEMY ? ACADEMY_NAV : RESELLER;
const STAFF = ACADEMY ? [{ href: '/me', label: 'My sessions & pay' }] : [{ href: '/me', label: 'My shifts & pay' }, { href: '/pick-pack', label: 'Pick & Pack' }, { href: '/kit', label: 'Setup kit' }];

export function Nav({ role, name, logout }: { role: string; name: string; logout: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const items = role === 'owner' ? OWNER : STAFF;
  const active = (h: string) => (h === '/' ? path === '/' : path.startsWith(h));
  return (
    <>
      <button onClick={() => setOpen(!open)} className="no-print fixed right-4 top-3 z-50 rounded-xl bg-white/10 px-3 py-2 text-sm font-bold text-white lg:hidden" aria-expanded={open}>
        {open ? 'Close' : 'Menu'}
      </button>
      <nav className={`${open ? 'block' : 'hidden'} lg:block`}>
        <ul className="space-y-1">
          {items.map(i => (
            <li key={i.href}>
              <Link href={i.href} onClick={() => setOpen(false)}
                className={`block rounded-xl px-3 py-2.5 text-[15px] font-semibold ${active(i.href) ? 'bg-taupe text-white' : 'text-[#d9d3c3] hover:bg-ink2 hover:text-white'}`}>
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-6 border-t border-ink2 pt-4 text-[13px] text-taupe-l">
          Signed in as <b className="text-white">{name}</b>
          <form action={logout}><button className="mt-2 font-bold text-white underline underline-offset-2">Sign out</button></form>
        </div>
      </nav>
    </>
  );
}
