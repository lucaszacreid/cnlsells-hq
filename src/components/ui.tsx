import Link from 'next/link';
import type { ReactNode } from 'react';

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="display text-4xl leading-none text-ink sm:text-5xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-[15px] text-ink2">{sub}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, children, actions, className = '' }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`print-card rounded-2xl border border-line bg-white p-5 shadow-[0_1px_0_rgba(34,29,11,.04)] ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-extrabold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'warn' | 'dark' }) {
  const dark = tone === 'dark';
  const col = tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-red' : tone === 'warn' ? 'text-[#9a6f00]' : '';
  return (
    <div className={`rounded-2xl border p-3 sm:p-4 ${dark ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>
      <div className={`text-[13px] font-semibold ${dark ? 'text-taupe-l' : 'text-taupe'}`}>{label}</div>
      <div className={`num mt-1 text-[22px] font-extrabold leading-tight sm:text-[28px] ${col}`}>{value}</div>
      {sub && <div className={`mt-1 text-[13px] ${dark ? 'text-taupe-l' : 'text-ink2'}`}>{sub}</div>}
    </div>
  );
}

export function Btn({ children, href, variant = 'dark', type = 'submit', className = '', ...rest }:
  { children: ReactNode; href?: string; variant?: 'dark' | 'light' | 'danger'; type?: 'submit' | 'button'; className?: string } & Record<string, any>) {
  const cls = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-bold transition ${
    variant === 'dark' ? 'bg-ink text-white hover:bg-ink2' : variant === 'danger' ? 'border-2 border-red text-red hover:bg-red hover:text-white' : 'border-2 border-ink bg-white text-ink hover:bg-paper'} ${className}`;
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return <button type={type} className={cls} {...rest}>{children}</button>;
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <div className={className}><label className="f">{label}</label>{children}</div>;
}

export function Badge({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'good' | 'bad' | 'warn' | 'dark' }) {
  const c = { plain: 'bg-paper text-ink2', good: 'bg-[#e3f1e8] text-good', bad: 'bg-[#f9e2e0] text-red', warn: 'bg-[#fbefcf] text-[#8a6200]', dark: 'bg-ink text-white' }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-bold ${c}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border-2 border-dashed border-line p-6 text-center text-[15px] text-ink2">{children}</div>;
}

export function Grid({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  const c = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'grid-cols-2 xl:grid-cols-4' }[cols];
  return <div className={`grid grid-cols-1 gap-3 sm:gap-4 ${c}`}>{children}</div>;
}
