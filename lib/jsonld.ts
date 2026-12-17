import { SITE, geoSchema, postalAddressSchema } from './seo';
import { HOME_FAQS } from './faqs';

const base = SITE.url;
const ogImageAbs = `${base}${SITE.ogImage}`;
const logoAbs = `${base}/brand/tressa-logo-horizontal.png`;

const postalAddress = postalAddressSchema();

// undefined until lib/seo.ts has the real map pin; JSON.stringify drops it.
const geo = geoSchema();

const hoursSpec = SITE.business.openingHours.map((h) => ({
  '@type': 'OpeningHoursSpecification',
  dayOfWeek: h.days,
  opens: h.opens,
  closes: h.closes,
  name: h.name
}));

const contactPoints = [
  {
    '@type': 'ContactPoint',
    contactType: 'reservations',
    telephone: SITE.business.phone,
    email: SITE.business.reservationsEmail,
    areaServed: SITE.business.country,
    availableLanguage: ['English', 'Hindi', 'Marathi']
  },
  {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    telephone: SITE.business.phone,
    email: SITE.business.email,
    areaServed: SITE.business.country,
    availableLanguage: ['English', 'Hindi', 'Marathi']
  }
];

export function organizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${base}/#organization`,
    name: SITE.name,
    alternateName: SITE.business.placeName,
    legalName: SITE.business.legalName,
    url: base,
    logo: {
      '@type': 'ImageObject',
      url: logoAbs,
      width: 512,
      height: 512
    },
    image: [ogImageAbs, logoAbs],
    email: SITE.business.email,
    telephone: SITE.business.phone,
    foundingDate: SITE.business.foundingDate,
    address: postalAddress,
    contactPoint: contactPoints,
    sameAs: SITE.business.social,
    slogan: SITE.tagline,
    description: SITE.description
  };
}

export function websiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${base}/#website`,
    url: base,
    name: SITE.name,
    alternateName: SITE.shortName,
    description: SITE.description,
    publisher: { '@id': `${base}/#organization` },
    inLanguage: 'en-IN'
  };
}

export function localBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${base}/#localbusiness`,
    name: SITE.name,
    alternateName: SITE.business.placeName,
    description: SITE.description,
    url: base,
    image: [ogImageAbs],
    logo: logoAbs,
    telephone: SITE.business.phone,
    email: SITE.business.email,
    priceRange: SITE.business.priceRange,
    currenciesAccepted: SITE.business.currency,
    paymentAccepted: SITE.business.paymentAccepted.join(', '),
    address: postalAddress,
    geo,
    hasMap: SITE.business.mapUrl,
    openingHoursSpecification: hoursSpec,
    // The Google Business Profile is this same place.
    sameAs: [...SITE.business.social, SITE.business.mapUrl],
    areaServed: [
      { '@type': 'City', name: SITE.business.city },
      { '@type': 'AdministrativeArea', name: SITE.business.regionName }
    ]
    // No aggregateRating: ratings come from real reviews (Google and review
    // sites), never from numbers the business writes about itself.
  };
}

export function restaurantSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    '@id': `${base}/#restaurant`,
    name: `${SITE.name} Restaurant`,
    url: base,
    image: [ogImageAbs],
    telephone: SITE.business.phone,
    email: SITE.business.reservationsEmail,
    priceRange: SITE.business.priceRange,
    currenciesAccepted: SITE.business.currency,
    paymentAccepted: SITE.business.paymentAccepted.join(', '),
    servesCuisine: SITE.business.servesCuisine,
    acceptsReservations: 'https://schema.org/True',
    address: postalAddress,
    geo,
    hasMap: SITE.business.mapUrl,
    openingHoursSpecification: hoursSpec,
    sameAs: [...SITE.business.social, SITE.business.mapUrl],
    publicAccess: true,
    // Only features the site itself states. Add parking, accessibility and
    // the like once they are confirmed: AI answers repeat these to guests.
    amenityFeature: [
      { '@type': 'LocationFeatureSpecification', name: 'Rooftop Lounge', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Bar', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Family Dining', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Luxury Suites', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Private Dining', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Live Music', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Outdoor Seating', value: true }
    ],
    potentialAction: {
      '@type': 'ReserveAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${base}/booking`,
        inLanguage: 'en-IN',
        actionPlatform: [
          'https://schema.org/DesktopWebPlatform',
          'https://schema.org/MobileWebPlatform'
        ]
      },
      result: { '@type': 'FoodEstablishmentReservation', name: 'Table reservation' }
    }
  };
}

export function hotelSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Hotel',
    '@id': `${base}/#hotel`,
    name: `${SITE.name} Suites`,
    alternateName: 'Aura Suites',
    url: `${base}/suites`,
    image: [ogImageAbs],
    telephone: SITE.business.phone,
    email: SITE.business.reservationsEmail,
    priceRange: SITE.business.priceRange,
    address: postalAddress,
    geo,
    // No starRating: a star rating is awarded by a classification body, not
    // self-declared. Amenities and check-in/out times only once confirmed.
    amenityFeature: [
      { '@type': 'LocationFeatureSpecification', name: 'Air conditioning', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Wi-Fi', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Room Service', value: true }
    ],
    potentialAction: {
      '@type': 'ReserveAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${base}/suites`,
        actionPlatform: [
          'https://schema.org/DesktopWebPlatform',
          'https://schema.org/MobileWebPlatform'
        ]
      },
      result: { '@type': 'LodgingReservation', name: 'Suite booking' }
    }
  };
}

export function servicesSchema() {
  return SITE.business.services.map((name, i) => ({
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${base}/#service-${i}`,
    name,
    provider: { '@id': `${base}/#organization` },
    areaServed: { '@type': 'City', name: SITE.business.city },
    serviceType: 'Hospitality',
    availableChannel: {
      '@type': 'ServiceChannel',
      serviceUrl: `${base}/booking`,
      servicePhone: SITE.business.phone
    }
  }));
}

export function breadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: it.url
    }))
  };
}

export function faqSchema(faqs: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a }
    }))
  };
}

// The home page FAQ, the same list the visible FAQ section shows (lib/faqs.ts).
export const DEFAULT_FAQS = HOME_FAQS.map(({ q, a }) => ({ q, a }));
