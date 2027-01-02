import postgres from 'postgres';

declare global { var __sql: ReturnType<typeof postgres> | undefined }

function make() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Connect a Neon database in Vercel > Storage.');
  const local = /localhost|127\.0\.0\.1/.test(url);
  return postgres(url, {
    ssl: local ? false : 'require', max: 3, prepare: false, idle_timeout: 20,
    // keep DATE columns as plain 'YYYY-MM-DD' strings and numerics as numbers
    types: {
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
      bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      numeric: { to: 1700, from: [1700], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  });
}

// tagged-template call helper (Proxy on an object isn't callable, so export a function)
export function db() { return (globalThis.__sql ??= make()); }
