import { NextResponse, type NextRequest } from 'next/server';
const APP = ['/live', '/streams', '/settings', '/mini', '/api/live'];
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!APP.some(p => pathname === p || pathname.startsWith(p + '/'))) return NextResponse.next();
  if (!req.cookies.get('fl_session')) return NextResponse.redirect(new URL('/login', req.url));
  return NextResponse.next();
}
export const config = { matcher: ['/((?!_next|favicon|icon|.*\\.(?:png|svg|jpg|ico|js|css|woff2?)).*)'] };
