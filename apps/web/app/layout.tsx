import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell';

export const metadata: Metadata = {
  title: { default: 'Justice Cup Season 2', template: '%s · Justice Cup Season 2' },
  description: 'Free Fire squad tournament by Don Justice Esports.',
  icons: { icon: '/art/justice-arena-favicon.png', apple: '/art/justice-arena-touch.png' },
};

export const viewport: Viewport = { themeColor: '#111417', width: 'device-width', initialScale: 1 };

// The look is the demo site's own CSS (public/app.css + public/elite.css), unchanged, so the pages match it exactly.
// html.pre-start: the "before the start" layout; components/shell.tsx takes it off once a stage is published.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="pre-start" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet" />
        <link rel="stylesheet" href="/app.css?v=20261205" />
        <link rel="stylesheet" href="/elite.css?v=20261219" />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
