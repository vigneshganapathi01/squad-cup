import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell';

export const metadata: Metadata = {
  title: { default: 'Justice Arena', template: '%s · Justice Arena' },
  description: 'Free Fire squad tournament by Don Justice Esports.',
  icons: { icon: '/art/justice-arena-favicon.png', apple: '/art/justice-arena-touch.png' },
};

export const viewport: Viewport = { themeColor: '#080b0f', width: 'device-width', initialScale: 1 };

// The look is the design team's V3 (ui-work branch, demo/): public/app.css + public/v3.css, and public/site.css for the parts only this site has.
// html.v2 and data-pal="arena" switch the V3 rules and its Justice Arena colours on.
// html.pre-start: the "before the start" layout; components/shell.tsx takes it off once a stage is published.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="v2 pre-start" data-pal="arena" data-mr="overview" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet" />
        <link rel="stylesheet" href="/app.css?v=20261217l" />
        <link rel="stylesheet" href="/v3.css?v=20261217l" />
        <link rel="stylesheet" href="/site.css?v=20261217l" />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
