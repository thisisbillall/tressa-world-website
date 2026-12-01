import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/seo';

// Only canonical, indexable routes. The /booking?venue=... variants all
// canonicalise to /booking, and the table-QR menus (/menu/*) are left out.
//
// lastModified is left out on purpose: stamping every URL with the build time
// tells search engines nothing, and Google ignores a lastmod it can't trust.
// changeFrequency / priority are ignored by Google but read by some engines.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE.url;
  return [
    { url: base,               changeFrequency: 'weekly',  priority: 1.0 },
    { url: `${base}/booking`,  changeFrequency: 'weekly',  priority: 0.9 },
    { url: `${base}/suites`,   changeFrequency: 'weekly',  priority: 0.9 },
    { url: `${base}/sky`,      changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${base}/soul`,     changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${base}/unwind`,   changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${base}/terms`,    changeFrequency: 'yearly',  priority: 0.3 },
  ];
}
