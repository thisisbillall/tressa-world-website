/** @type {import('next').NextConfig} */
const NOINDEX = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];

// Visitor analytics (lib/analytics.ts) posts to /ingest on our own domain,
// passed through to PostHog. US cloud by default; for an EU project set
// NEXT_PUBLIC_POSTHOG_HOST=https://eu.i.posthog.com.
const POSTHOG_HOST = (process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com').replace(/\/+$/, '');
const POSTHOG_ASSETS = POSTHOG_HOST.replace('.i.posthog.com', '-assets.i.posthog.com');

const nextConfig = {
  reactStrictMode: true,
  // PostHog's endpoints end in a slash (/e/, /flags/); without this Next
  // would redirect them. Other trailing-slash URLs still redirect, below.
  skipTrailingSlashRedirect: true,
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1440, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 512, 640, 750],
    minimumCacheTTL: 60 * 60 * 24 * 7,
    remotePatterns: [
      // Google reviewers' profile photos (lib/googleReviews.json)
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'plus.unsplash.com' }
    ]
  },
  // Staff pages, personal payment / QR links and the API never belong in
  // search results. Pages also set robots metadata; the header covers API
  // responses and anything rendered before the page's metadata.
  async headers() {
    return [
      { source: '/admin/:path*', headers: NOINDEX },
      { source: '/internal/:path*', headers: NOINDEX },
      { source: '/pay/:path*', headers: NOINDEX },
      { source: '/booking/qr/:path*', headers: NOINDEX },
      { source: '/api/:path*', headers: NOINDEX }
    ];
  },
  async redirects() {
    return [
      // Suites left the table booking page; old ?venue=suites links go to theirs.
      {
        source: '/booking',
        has: [{ type: 'query', key: 'venue', value: 'suites' }],
        destination: '/suites',
        permanent: false
      },
      // What Next does by default (/sky/ -> /sky), minus /ingest.
      { source: '/:path((?!ingest/).+)/', destination: '/:path', permanent: true },
      // Short booking links for SMS broadcasts. SMS apps send no referrer, so
      // without tags these visits show up in PostHog as direct traffic.
      // /s/xmas -> /booking tagged utm_source=sms, utm_campaign=xmas. Shorter
      // than /booking itself, so it never pushes an SMS into a second credit.
      {
        source: '/s/:campaign([A-Za-z0-9_-]{1,30})',
        destination: '/booking?utm_source=sms&utm_medium=sms&utm_campaign=:campaign',
        permanent: false
      },
      { source: '/s', destination: '/booking?utm_source=sms&utm_medium=sms', permanent: false }
    ];
  },
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: `${POSTHOG_ASSETS}/static/:path*` },
      { source: '/ingest/:path*', destination: `${POSTHOG_HOST}/:path*` },
      // Digital menu: a static app in public/menu with one page per space, for
      // the table QR codes (?table=12 marks the table). Each space reads its own
      // menu from public/menu/data/<space>.js; /menu and /menu/aura use the full menu.
      { source: '/menu', destination: '/menu/index.html' },
      { source: '/menu/:venue(soul|unwind|sky|aura)', destination: '/menu/:venue/index.html' }
    ];
  }
};
module.exports = nextConfig;
