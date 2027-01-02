import type { Metadata, Viewport } from 'next';
import '@fontsource/anton/400.css';
import '@fontsource/archivo/400.css';
import '@fontsource/archivo/700.css';
import '@fontsource/archivo/800.css';
import '@fontsource/archivo/900.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'FulfylLive: every live sale, straight into the right bin', template: '%s · FulfylLive' },
  description: 'For TikTok Shop live sellers: sort every sale into a buyer bin as it happens, pack out in minutes, print labels in bin order and see your real profit per stream.',
  icons: { icon: '/icon.svg' },
};
export const viewport: Viewport = { themeColor: '#0d0e10', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-GB"><body>{children}</body></html>;
}
