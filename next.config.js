/** @type {import('next').NextConfig} */
const NOINDEX = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];

const nextConfig = {
  reactStrictMode: true,
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1440, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 512, 640, 750],
    minimumCacheTTL: 60 * 60 * 24 * 7,
    remotePatterns: [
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
  // Digital menu: a static app in public/menu with one page per space, for the
  // table QR codes (?table=12 marks the table). Each space reads its own menu
  // from public/menu/data/<space>.js; /menu and /menu/aura use the full menu.
  async rewrites() {
    return [
      { source: '/menu', destination: '/menu/index.html' },
      { source: '/menu/:venue(soul|unwind|sky|aura)', destination: '/menu/:venue/index.html' }
    ];
  }
};
module.exports = nextConfig;
