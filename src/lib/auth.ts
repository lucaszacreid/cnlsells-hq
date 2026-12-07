import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import { db } from './db';

const COOKIE = 'cnl_session';
const key = () => new TextEncoder().encode(process.env.SESSION_SECRET || 'dev-only-secret-change-me-dev-only-secret');

export type User = { id: number; email: string; name: string; role: 'owner' | 'staff' };

export async function createSession(u: User) {
  const token = await new SignJWT({ id: u.id, role: u.role }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('30d').sign(key());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 30 });
}
export async function destroySession() { (await cookies()).delete(COOKIE); }

export async function getUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, key());
    const [u] = await db()<User[]>`select id, email, name, role from users where id = ${Number(payload.id)}`;
    return u ?? null;
  } catch { return null; }
}
export async function requireUser(role?: 'owner'): Promise<User> {
  const u = await getUser();
  if (!u) redirect('/login');
  if (role === 'owner' && u.role !== 'owner') redirect('/pick-pack');
  return u;
}
