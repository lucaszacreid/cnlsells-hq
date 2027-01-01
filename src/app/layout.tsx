import { BRAND, THEME } from '@/lib/brand';
import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = { title: `${BRAND.name} HQ`, description: `Stock, sales, accounts and pick & pack for ${BRAND.name}` };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#221d0b' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" style={Object.keys(THEME).length ? (THEME as any) : undefined}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
