import type { Metadata } from 'next';
import { Suspense } from 'react';
import SuitesClient from './SuitesClient';
import { SITE } from '@/lib/seo';
import { breadcrumbSchema } from '@/lib/jsonld';
import SiteSnow from '@/components/christmas/SiteSnow'; // CHRISTMAS THEME
import { aggregateSuiteTypes, getRoomsWithAvailability, type SuiteType } from '@/lib/suiteRooms';

// Room types, prices and offers come from the database; refresh every 10 min.
// Live availability for the guest's dates is still fetched in the browser.
export const revalidate = 600;

async function loadSuiteTypes(): Promise<SuiteType[] | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    return aggregateSuiteTypes(await getRoomsWithAvailability());
  } catch (err) {
    console.error('[suites page]', (err as Error)?.message || err);
    return null;
  }
}

const title = 'Book a Premium Suite at TRESSA Pune | Luxury Rooms from ₹4,000/night';
const description =
  'Reserve one of TRESSA\'s 10 premium rooms in Pune. Instant online booking with secure payment, live availability and seasonal offers. King & twin rooms with AC, Wi-Fi, room service and skyline views.';

export const metadata: Metadata = {
  title,
  description,
  keywords: [
    'luxury suite booking Pune', 'premium rooms Pune', 'hotel room booking Pune',
    'book a suite Pune', 'TRESSA suites', 'premium hotel Pimple Saudagar',
    'online room booking Pune', 'boutique hotel Pune',
  ],
  alternates: { canonical: `${SITE.url}/suites` },
  openGraph: {
    type: 'website',
    url: `${SITE.url}/suites`,
    title: `Premium Suites at ${SITE.name}`,
    description,
    siteName: SITE.name,
    locale: SITE.defaultLocale,
  },
  twitter: {
    card: 'summary_large_image',
    site: SITE.twitter,
    creator: SITE.twitter,
    title: `Premium Suites at ${SITE.name}`,
    description,
  },
  robots: { index: true, follow: true },
};

export default async function Page() {
  const types = await loadSuiteTypes();
  const rooms = (types ?? []).filter((t) => t.booking_enabled);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      breadcrumbSchema([
        { name: 'Home', url: SITE.url },
        { name: 'Suites', url: `${SITE.url}/suites` },
      ]),
      {
        '@type': 'WebPage',
        '@id': `${SITE.url}/suites#webpage`,
        url: `${SITE.url}/suites`,
        name: title,
        description,
        isPartOf: { '@id': `${SITE.url}/#website` },
        inLanguage: 'en-IN',
        potentialAction: {
          '@type': 'ReserveAction',
          name: 'Book a suite',
          target: `${SITE.url}/suites`,
          result: { '@type': 'LodgingReservation' },
        },
      },
      // One entry per bookable room type, with the current nightly rate.
      ...rooms.map((t) => {
        const perNight = Math.round(t.base_price * (1 - (t.offer_active ? t.offer_percent : 0) / 100));
        return {
          '@type': 'HotelRoom',
          name: `${t.name} · Aura Suites at ${SITE.name}`,
          ...(t.subtitle || t.description ? { description: [t.subtitle, t.description].filter(Boolean).join('. ') } : {}),
          containedInPlace: { '@id': `${SITE.url}/#hotel` },
          occupancy: { '@type': 'QuantitativeValue', maxValue: t.max_guests },
          ...(t.amenities.length
            ? { amenityFeature: t.amenities.map((a) => ({ '@type': 'LocationFeatureSpecification', name: a, value: true })) }
            : {}),
          offers: {
            '@type': 'Offer',
            url: `${SITE.url}/suites`,
            priceCurrency: 'INR',
            price: String(perNight),
            priceSpecification: {
              '@type': 'UnitPriceSpecification',
              price: String(perNight),
              priceCurrency: 'INR',
              unitText: 'per night',
              valueAddedTaxIncluded: false,
            },
          },
        };
      }),
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <h1 className="sr-only">TRESSA Premium Suites Pune: book luxury rooms online from ₹4,000 per night</h1>
      <Suspense fallback={null}>
        <SuitesClient initialTypes={types} />
      </Suspense>
      {/* CHRISTMAS THEME: light snowfall over the suites page */}
      <SiteSnow />
    </>
  );
}
