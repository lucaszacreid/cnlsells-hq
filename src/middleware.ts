import { NextResponse, type NextRequest } from 'next/server';
const PUBLIC = ['/login', '/setup', '/invite/', '/packing', '/track/', '/api/tiktok/webhook', '/overlay/', '/api/overlay/'];
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some(p => pathname.startsWith(p))) return NextResponse.next();
  if (!req.cookies.get('cnl_session')) return NextResponse.redirect(new URL('/login', req.url));
  return NextResponse.next();
}
export const config = { matcher: ['/((?!_next|favicon|logo|pickpack|.*\\.(?:png|svg|jpg|ico|js|css)).*)'] };
