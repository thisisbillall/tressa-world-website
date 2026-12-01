import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/seo';

// Every crawler gets the same rules. Crawlers obey only the most specific
// User-agent group that names them, so a bot listed on its own with just
// "Allow: /" would skip these Disallow lines; listing the bots inside one
// group keeps the rules identical for all of them.
//
// Private pages (/admin, /internal, /pay, /booking/qr) are deliberately NOT
// disallowed here: they send `noindex` (page metadata + X-Robots-Tag in
// next.config.js), and Google can only see a noindex on a page it may crawl.
// /_next/ is not blocked either: it serves the CSS, JS and /_next/image
// files crawlers need to render pages and index images.
const DISALLOW = ['/api/', '/*?*_rsc='];

// Search engines and AI answer engines we want to read the site. Training-only
// crawlers (e.g. GPTBot, Google-Extended, CCBot) are covered by '*' as well;
// give them their own Disallow group if that should change.
const NAMED_CRAWLERS = [
  'Googlebot',
  'Googlebot-Image',
  'Bingbot',
  'DuckDuckBot',
  'Applebot',
  'YandexBot',
  // AI search and assistants
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'Google-Extended',
  'PerplexityBot',
  'Perplexity-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'Applebot-Extended',
  'Amazonbot',
  'meta-externalagent',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: DISALLOW },
      { userAgent: NAMED_CRAWLERS, allow: '/', disallow: DISALLOW },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
