// Fetches Google reviews through Apify and saves the 20 newest good ones, plus
// the listing's overall rating and review count, to lib/googleReviews.json. The
// site only ever reads that file, so visitors never trigger a fetch.
//
// Runs monthly from .github/workflows/google-reviews.yml, which opens a pull
// request with the result, or by hand: npm run reviews
//
// Needs APIFY_TOKEN (.env locally, a repository secret on GitHub). Apify's free
// plan charges $0.0006 a review: a run costs about 12 cents of the $5 a month.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ACTOR = 'compass~google-maps-reviews-scraper';
const OUT = new URL('../lib/googleReviews.json', import.meta.url);
const SHOW = 20;
const FETCH = 200; // extra, as some have few stars or no text
const MIN_KEEP = 8; // fewer than this looks like a failed fetch
const MAX_COST_USD = 0.5;

// The listing linked across the site (mapUrl in lib/seo.ts).
function listingUrl() {
  const seo = readFileSync(new URL('../lib/seo.ts', import.meta.url), 'utf8');
  const url = seo.match(/mapUrl:\s*'([^']+)'/)?.[1];
  if (!url) throw new Error('mapUrl not found in lib/seo.ts');
  return url;
}

// Cards hold about 130 characters; cut long reviews at a word.
function shorten(text, max = 135) {
  const clean = text.replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,.;:!?-]+$/, '') + '...';
}

const month = (iso) =>
  new Date(iso).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function pickReviews(items) {
  const seen = new Set();
  return items
    .filter((r) => {
      const ok =
        r?.reviewId && r.name && r.stars >= 4 && !Number.isNaN(Date.parse(r.publishedAtDate)) &&
        (r.textTranslated || r.text || '').trim().length >= 25 && !seen.has(r.reviewId);
      if (ok) seen.add(r.reviewId);
      return ok;
    })
    .sort((a, b) => Date.parse(b.publishedAtDate) - Date.parse(a.publishedAtDate))
    .slice(0, SHOW)
    .map((r) => ({
      id: r.reviewId,
      name: r.name.trim(),
      role: `Google review, ${month(r.publishedAtDate)}`,
      rating: r.stars,
      quote: shorten(r.textTranslated || r.text),
      ...(/^https:\/\/www\.google\.com\/maps\//.test(r.reviewUrl || '') && { url: r.reviewUrl }),
      ...(/^https:\/\/lh3\.googleusercontent\.com\//.test(r.reviewerPhotoUrl || '') && { avatar: r.reviewerPhotoUrl })
    }));
}

// The listing's own totals: every review on Google, not only the ones shown.
export function listingTotals(items) {
  const place = items.find((r) => r?.reviewsCount > 0 && r.totalScore > 0);
  if (!place) throw new Error('No rating or review count in the answer; file left as it was');
  return { rating: place.totalScore, total: place.reviewsCount };
}

async function main() {
  const token = process.env.APIFY_TOKEN?.trim();
  if (!token) throw new Error('APIFY_TOKEN is not set');

  const res = await fetch(
    `https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?timeout=280&maxTotalChargeUsd=${MAX_COST_USD}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startUrls: [{ url: listingUrl() }],
        maxReviews: FETCH,
        reviewsSort: 'newest',
        reviewsOrigin: 'google',
        language: 'en',
        personalData: true // reviewer name and photo, shown on the card
      })
    }
  );
  if (!res.ok) throw new Error(`Apify answered ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const items = await res.json();
  const reviews = pickReviews(items);
  // Keep last month's file rather than replace it with a broken fetch.
  if (reviews.length < MIN_KEEP) {
    throw new Error(`Only ${reviews.length} usable reviews out of ${items.length}; file left as it was`);
  }
  writeFileSync(OUT, JSON.stringify({ fetchedAt: new Date().toISOString(), ...listingTotals(items), reviews }, null, 2) + '\n');
  console.log(`Fetched ${items.length}, saved ${reviews.length} reviews.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
