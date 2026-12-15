import type { NextConfig } from 'next';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const dev = process.env.NODE_ENV !== 'production';
// Production: the browser calls /api on this site, and Vercel forwards it to the API (Cloud Run). Same site, so the
// login cookie works and the API address never has to be allowed in the browser.
const proxyTarget = process.env.API_PROXY_TARGET?.replace(/\/$/, '');
if (proxyTarget && !proxyTarget.startsWith('https://')) throw new Error('API_PROXY_TARGET must start with https://');
const connectApi = api.startsWith('/') ? '' : ` ${api}`;

// Security headers. Scripts: Next.js needs inline bootstrap scripts; a nonce-based CSP comes with the proxy phase.
const csp = [
  "default-src 'self'",
  `connect-src 'self'${connectApi}`,
  // Older ads may use an https image or video link.
  // Uploaded files come from the API; the admin sees a preview (blob:) before uploading.
  `img-src 'self' data: blob: https:${connectApi}`,
  `media-src 'self' blob: https:${connectApi}`,
  // Inter + Poppins come from Google Fonts, like the demo site.
  "font-src 'self' https://fonts.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const config: NextConfig = {
  // NEXT_DIST_DIR lets a second local copy (a test site on another port) run beside the usual one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return proxyTarget ? [{ source: '/api/:path*', destination: `${proxyTarget}/:path*` }] : [];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default config;
