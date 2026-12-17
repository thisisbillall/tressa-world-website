// Single source of truth for SEO values. Update the business details here
// and they will flow into metadata, JSON-LD and sitemap.

// The site is served from www.tressaworld.com; the bare domain redirects
// there. Canonical URLs, the sitemap and structured data must name the address
// that answers, not a redirect, so the bare domain is upgraded to www here
// (NEXT_PUBLIC_SITE_URL may still say https://tressaworld.com).
function canonicalOrigin(raw: string): string {
  return raw.replace(/\/+$/, '').replace(/^https?:\/\/tressaworld\.com$/, 'https://www.tressaworld.com');
}

export const SITE = {
  url: canonicalOrigin(process.env.NEXT_PUBLIC_SITE_URL || 'https://www.tressaworld.com'),
  name: 'TRESSA World',
  shortName: 'TRESSA',
  tagline: 'Rooftop · Restaurant · Bar · Suites',
  description:
    'TRESSA World | Pune\'s luxury hospitality destination. A rooftop lounge, fine-dining family restaurant, signature bar and curated suites under one address. Reserve a table or book a suite online with instant confirmation and real-time availability.',
  shortDescription:
    'Rooftop lounge, family restaurant, signature bar and luxury suites in Pune. Book online with instant confirmation.',
  locale: 'en_IN',
  defaultLocale: 'en_IN',
  alternateLocales: ['en_US', 'en_GB'],
  themeColor: '#5E141E',
  // X (Twitter) handle for link cards. None confirmed yet; add it here once
  // there is a real account.
  twitter: undefined as string | undefined,
  // Rendered by app/opengraph-image.tsx (there is no static /og.jpg).
  ogImage: '/opengraph-image',

  business: {
    legalName: 'TRESSA Hospitality Pvt. Ltd.',
    foundingDate: '2026-02-01',
    phone: '+91 8600627270',
    phoneDisplay: '+91 8600627270',
    whatsapp: '+91 8600627270',
    email: 'operationstressa@gmail.com',
    reservationsEmail: 'reservations@tressaworld.com',
    priceRange: '₹₹₹',
    currency: 'INR',
    paymentAccepted: ['Cash', 'Credit Card', 'Debit Card', 'UPI', 'Net Banking'],
    // One address for every space (The Sky, Soul, Unwind, Aura). Keep it
    // word-for-word the same as the Google Business Profile and the contact
    // block in lib/siteContent.ts: search engines match these exactly.
    placeName: 'Tressa Restaurant and Suites',
    street: 'Jarvari Rd',
    neighborhood: 'Pimple Saudagar',
    locality: 'Pimpri-Chinchwad', // postal locality, used in the address
    city: 'Pune', // the metro area guests search for, used in copy
    region: 'MH',
    regionName: 'Maharashtra',
    postal: '411027',
    country: 'IN',
    countryName: 'India',
    // Map pin of the Google Business Profile listing "Tressa Restaurant and
    // Suites" (the place's own coordinates, not where the map was centred).
    // Set to null to stop publishing coordinates.
    latitude: 18.5975019 as number | null,
    longitude: 73.7978544 as number | null,
    // That listing on Google Maps: reviews, photos and a Directions button.
    // Built from the place's CID (0x377712b7e9c140d8), which never changes.
    mapUrl: 'https://www.google.com/maps?cid=3996683775424676056',
    servesCuisine: ['Indian', 'North Indian', 'Continental', 'Pan-Asian', 'Mediterranean', 'Fusion'],
    services: [
      'Rooftop Lounge Reservations',
      'Fine-Dining Family Restaurant',
      'Signature Bar & Cocktails',
      'Luxury Suite Bookings',
      'Private Dining & Banquet Halls',
      'Corporate Events',
      'Weddings & Celebrations'
    ],
    openingHours: [
      { days: ['Mo', 'Tu', 'We', 'Th', 'Su'], opens: '11:00', closes: '23:30', name: 'Restaurant' },
      { days: ['Fr', 'Sa'], opens: '11:00', closes: '00:30', name: 'Restaurant' },
      { days: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'], opens: '11:00', closes: '00:00', name: 'Rooftop' },
      { days: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'], opens: '11:00', closes: '00:00', name: 'Bar' }
    ],
    // Profiles that are ours, sent to Google and AI tools as "same business".
    // Only add a page here once it's confirmed to be ours: a wrong one ties
    // TRESSA to someone else's account.
    social: [
      'https://www.instagram.com/tressa.experience'
    ]
  }
};

// "Tressa Restaurant and Suites, Jarvari Rd, Pimple Saudagar,
//  Pimpri-Chinchwad, Maharashtra 411027"
export function fullAddress() {
  const b = SITE.business;
  return `${b.placeName}, ${b.street}, ${b.neighborhood}, ${b.locality}, ${b.regionName} ${b.postal}`;
}

// schema.org PostalAddress for every place at TRESSA (all share one address).
export function postalAddressSchema() {
  const b = SITE.business;
  return {
    '@type': 'PostalAddress',
    streetAddress: `${b.street}, ${b.neighborhood}`,
    addressLocality: b.locality,
    addressRegion: b.regionName,
    postalCode: b.postal,
    addressCountry: b.country,
  };
}

// schema.org GeoCoordinates, or undefined (left out of the JSON) until the
// real map pin is filled in above.
export function geoSchema() {
  const { latitude, longitude } = SITE.business;
  return latitude != null && longitude != null
    ? { '@type': 'GeoCoordinates', latitude, longitude }
    : undefined;
}

export const VERIFICATION = {
  google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
};

export const keywords = [
  // brand
  'Tressa', 'Tressa World', 'Tressa Pune', 'Tressa World Pune',
  'Tressa Restaurant', 'Tressa Rooftop', 'Tressa Bar', 'Tressa Suites', 'Tressa Sky',
  // high-intent (bookings)
  'book a table online Pune', 'restaurant reservation Pune', 'rooftop booking Pune',
  'luxury suite booking Pune', 'private dining booking Pune', 'bar reservation Pune',
  'banquet hall booking Pune', 'family restaurant booking Pune', 'online table booking',
  'rooftop reservation Pimple Saudagar', 'best rooftop to book in Pune',
  // services
  'fine dining restaurant Pune', 'family restaurant Pune', 'rooftop lounge Pune',
  'signature bar Pune', 'boutique suites Pune', 'luxury hotel suites Pune',
  'romantic dinner Pune', 'corporate dining Pune', 'wedding venue Pune',
  'private dining Pune', 'birthday party venue Pune', 'anniversary dinner Pune',
  'date night restaurant Pune', 'cocktail bar Pune', 'craft cocktails Pune',
  // location + discovery
  'restaurants near me Pune', 'best rooftop Pune', 'luxury hotel Pune',
  'Pimple Saudagar restaurant', 'rooftop Pimple Saudagar', 'restaurant Pimpri-Chinchwad',
  'rooftop bar PCMC', 'Pune fine dining', 'Pune hospitality',
  'best rooftop lounge', 'best rooftop in Maharashtra',
  // experience
  'romantic rooftop Pune', 'sunset dinner Pune', 'rooftop cocktails Pune',
  'live music bar Pune', 'luxury dining experience Pune'
];
