import type { Metadata } from 'next';
import { Suspense } from 'react';
import BookingClient from './BookingClient';
import { SITE } from '@/lib/seo';
import Link from 'next/link';
import { breadcrumbSchema, faqSchema } from '@/lib/jsonld';
import { NEW_YEAR_OFFER, newYearOfferOn } from '@/lib/newYearOffer';
import { closedDaysText } from '@/lib/closedDates';
import SiteSnow from '@/components/christmas/SiteSnow'; // CHRISTMAS THEME
import { getBookingConfigOrFallback } from '@/lib/bookingConfigDb';
import {
  bookingTimesText,
  hasPriorityDiscount,
  priorityWindowsText,
  type BookingConfig,
} from '@/lib/bookingConfig';

const title = 'Priority Booking at TRESSA Pune | 10% Off Bill, ₹99 Reservation';
const description =
  'Reserve your Exclusive slot at TRESSA Soul, Sky or Unwind in Pune. Pick any 15-minute window between 3 PM and 11 PM, pay ₹99 (redeemed on your total billing at the venue) and get a QR + booking code. 10% OFF on the total bill (via Tressa Pay, better than Zomato or Swiggy) applies only for bookings in 3:00 PM to 7:00 PM or 10:00 PM to 11:00 PM (Exclusive).';

export const metadata: Metadata = {
  title,
  description,
  keywords: [
    'book a table Pune', 'restaurant reservation Pune', 'rooftop reservation Pune',
    'bar reservation Pune', 'book a suite Pune', 'luxury suite booking Pune',
    'online table booking', 'Tressa booking', 'interactive 3D booking',
    'private dining reservation Pune', 'rooftop lounge booking Pune',
    'family restaurant booking Pune', 'reservations Pimple Saudagar',
    'TRESSA World reservation', 'book rooftop online'
  ],
  alternates: {
    canonical: `${SITE.url}/booking`,
    languages: {
      'en-IN': `${SITE.url}/booking`,
      'en-US': `${SITE.url}/booking`,
      'x-default': `${SITE.url}/booking`
    }
  },
  openGraph: {
    type: 'website',
    url: `${SITE.url}/booking`,
    title: `Book at ${SITE.name} | Interactive 3D Reservation`,
    description,
    siteName: SITE.name,
    locale: SITE.defaultLocale
  },
  twitter: {
    card: 'summary_large_image',
    site: SITE.twitter,
    creator: SITE.twitter,
    title: `Book at ${SITE.name}`,
    description
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1
    }
  }
};

// Booking settings live in the booking_config table (editable from
// /admin/booking-config). The crawlable copy and the FAQ below are built from
// them, so what search engines read matches what the booking form does.
export const revalidate = 3600;

const SPACES: { venue: 'restaurant' | 'rooftop' | 'bar'; name: string; kind: string; href: string; cover: boolean }[] = [
  { venue: 'restaurant', name: 'Soul', kind: 'Family Restaurant', href: '/soul', cover: false },
  { venue: 'rooftop', name: 'The Sky', kind: 'Rooftop Lounge', href: '/sky', cover: true },
  { venue: 'bar', name: 'Unwind', kind: 'Bar', href: '/unwind', cover: false },
];

// The settings every open space shares, or null when they differ (then the
// FAQ points at the per-space table instead of quoting one number).
function shared(configs: BookingConfig[]) {
  const open = configs.filter((c) => c.enabled);
  if (!open.length) return null;
  // QR validity (code_grace_min) is answered separately, per space.
  const key = (c: BookingConfig) =>
    JSON.stringify([c.booking_fee_inr, c.discount_percent, c.start_hhmm.slice(0, 5), c.end_hhmm.slice(0, 5), c.step_min, priorityWindowsText(c)]);
  return open.every((c) => key(c) === key(open[0])) ? open[0] : null;
}

function buildFaqs(configs: BookingConfig[]) {
  const c = shared(configs);
  const free = newYearOfferOn();
  const seeTable = 'It varies by space; see the table above.';
  const faqs: { q: string; a: string }[] = [
    {
      q: 'What are the available booking times?',
      a: c ? `Pick ${bookingTimesText(c)}.` : `Each space has its own booking times. ${seeTable}`,
    },
  ];
  if (!c || hasPriorityDiscount(c)) {
    faqs.push({
      q: 'When does the Tressa Pay discount apply?',
      a: c
        ? `Only when your booking time falls inside an Exclusive window: ${priorityWindowsText(c)} (start and end times included). Then you get ${c.discount_percent}% off the total bill via Tressa Pay.`
        : `Only when your booking time falls inside that space's Exclusive window. ${seeTable}`,
    });
  }
  faqs.push(
    {
      q: 'How much is the booking charge?',
      a: free
        ? `Nothing right now. With the ${NEW_YEAR_OFFER.name}, table bookings made till ${NEW_YEAR_OFFER.lastDay} are ₹0. We only need your full name and phone number.`
        : c
        ? `₹${c.booking_fee_inr} per reservation, and it's the only thing you pay online to book. The full ₹${c.booking_fee_inr} is redeemed against your total bill at the venue, so you pay nothing extra to reserve.`
        : `A small booking charge per reservation, redeemed against your total bill at the venue. ${seeTable}`,
    },
    {
      q: 'Is there a cover charge?',
      a: 'Only at The Sky (rooftop). A per-guest cover charge applies there and is added to your menu bill at the venue; it is not collected when you book. Soul (restaurant) and Unwind (bar) have no cover charge.',
    },
    {
      q: 'What do I get when I book?',
      a: c && hasPriorityDiscount(c)
        ? `A unique QR and booking code by SMS. Show it at billing: for a booking in an Exclusive window you get ${c.discount_percent}% off the total bill via Tressa Pay, better than Zomato or Swiggy.${free ? '' : ' Your booking charge is also redeemed against your total bill.'}`
        : free
          ? 'A unique QR and booking code by SMS. Show it at billing at the venue.'
          : 'A unique QR and booking code by SMS. Show it at billing at the venue, where your booking charge is redeemed against your total bill.',
    },
    { q: 'When does my QR expire?', a: qrExpiryAnswer(configs) },
  );
  return faqs;
}

function qrExpiryAnswer(configs: BookingConfig[]): string {
  const open = SPACES.map((sp, i) => ({ sp, c: configs[i] })).filter((x) => x.c.enabled);
  const mins = Array.from(new Set(open.map((x) => x.c.code_grace_min)));
  const when = mins.length === 0
    ? 'until shortly after your booking time'
    : mins.length === 1
      ? `up to ${mins[0]} minutes after your booking time`
      : `a few minutes after your booking time (${open.map((x) => `${x.sp.name}: ${x.c.code_grace_min} minutes`).join(', ')})`;
  return `It is valid ${when}. Please arrive on time so the booking and any discount can be honoured.`;
}

export default async function Page() {
  const configs = await Promise.all(SPACES.map((sp) => getBookingConfigOrFallback(sp.venue)));
  const bookingFaqs = buildFaqs(configs);
  const common = shared(configs);
  const free = newYearOfferOn();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        ...breadcrumbSchema([
          { name: 'Home', url: SITE.url },
          { name: 'Book', url: `${SITE.url}/booking` }
        ]),
        '@id': `${SITE.url}/booking#breadcrumb`
      },
      faqSchema(bookingFaqs),
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        '@id': `${SITE.url}/booking#webpage`,
        url: `${SITE.url}/booking`,
        name: title,
        description,
        isPartOf: { '@id': `${SITE.url}/#website` },
        about: { '@id': `${SITE.url}/#localbusiness` },
        inLanguage: 'en-IN',
        breadcrumb: { '@id': `${SITE.url}/booking#breadcrumb` },
        potentialAction: [
          {
            '@type': 'ReserveAction',
            name: 'Reserve a table',
            target: `${SITE.url}/booking`,
            result: { '@type': 'FoodEstablishmentReservation' }
          },
          {
            '@type': 'ReserveAction',
            name: 'Book a suite',
            target: `${SITE.url}/suites`,
            result: { '@type': 'LodgingReservation' }
          }
        ]
      }
    ]
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <h1 className="sr-only">
        {free
          ? <>TRESSA Priority Booking Pune: book a table for ₹0 with the {NEW_YEAR_OFFER.name}, 10% OFF total bill at Soul, Sky and Unwind</>
          : <>TRESSA Priority Booking Pune: <span className="font-bold">₹99</span> reservation (redeemed on total booking) for 10% OFF total bill at Soul, Sky and Unwind</>}
      </h1>
      <Suspense fallback={null}>
        <BookingClient />
      </Suspense>
      {/* CHRISTMAS THEME: light snowfall over the booking page */}
      <SiteSnow />

      {/* Server-rendered guide below the booking form: crawlable, and the same
          FAQ as the structured data above. */}
      <section aria-labelledby="how-booking-works" className="bg-[#fdf8ea] text-ink border-t border-maroon/10 px-5 sm:px-6 md:px-[8%] py-16 md:py-20">
        <div className="max-w-5xl mx-auto">
          <p className="text-[10px] tracking-[0.4em] uppercase text-maroon">Priority Booking</p>
          <h2 id="how-booking-works" className="mt-3 font-serif text-3xl md:text-4xl font-light">How booking a table at TRESSA works</h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4 text-sm text-ink/75">
            <li><span className="block font-serif text-2xl text-gold">01</span>Choose a space: Soul (restaurant), The Sky (rooftop) or Unwind (bar).</li>
            <li><span className="block font-serif text-2xl text-gold">02</span>{common ? `Pick a date and ${bookingTimesText(common)}.` : 'Pick a date and a time from that space\'s booking window.'}</li>
            <li><span className="block font-serif text-2xl text-gold">03</span>{free ? `Enter your full name and phone number. Booking is free with the ${NEW_YEAR_OFFER.name}.` : common ? `Pay the ₹${common.booking_fee_inr} booking charge online; it is redeemed against your bill.` : 'Pay the booking charge online; it is redeemed against your bill.'}</li>
            <li><span className="block font-serif text-2xl text-gold">04</span>Get a QR and booking code by SMS and show it at billing.</li>
          </ol>

          <div className="mt-12 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">Booking details for each space at TRESSA World</caption>
              <thead>
                <tr className="text-[10px] tracking-[0.25em] uppercase text-maroon border-b border-maroon/15">
                  <th scope="col" className="py-3 pr-4 font-normal">Space</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Booking times</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Booking charge</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Exclusive windows</th>
                  <th scope="col" className="py-3 font-normal">Cover charge</th>
                </tr>
              </thead>
              <tbody>
                {SPACES.map((sp, i) => {
                  const c = configs[i];
                  const closedDays = closedDaysText(sp.venue);
                  return (
                    <tr key={sp.venue} className="border-b border-maroon/10 align-top">
                      <th scope="row" className="py-4 pr-4 font-normal">
                        <Link href={sp.href} className="font-serif text-lg text-ink hover:text-maroon underline decoration-gold/60 underline-offset-4">{sp.name}</Link>
                        <span className="block text-xs text-ink/55">{sp.kind}</span>
                      </th>
                      {c.enabled ? (
                        <>
                          <td className="py-4 pr-4 text-ink/75">{bookingTimesText(c).replace(/^any/, 'Any')}{closedDays && <span className="block text-xs text-maroon">Fully booked on {closedDays}</span>}</td>
                          <td className="py-4 pr-4 text-ink/75">{free ? <><s className="opacity-60">₹{NEW_YEAR_OFFER.crossedOutPrice}</s> ₹0 till {NEW_YEAR_OFFER.lastDay}</> : <>₹{c.booking_fee_inr}, redeemed on your bill</>}</td>
                          <td className="py-4 pr-4 text-ink/75">{hasPriorityDiscount(c) ? `${priorityWindowsText(c)}: ${c.discount_percent}% off the total bill` : 'None'}</td>
                        </>
                      ) : (
                        <td colSpan={3} className="py-4 pr-4 text-ink/75">Online booking paused{c.disabled_reason ? ` (${c.disabled_reason})` : ''}. Call {SITE.business.phoneDisplay}.</td>
                      )}
                      <td className="py-4 text-ink/75">{sp.cover ? 'Per guest, added to your bill' : 'None'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h2 className="mt-16 font-serif text-3xl md:text-4xl font-light">Booking questions</h2>
          <div className="mt-8 divide-y divide-maroon/10 border-y border-maroon/10">
            {bookingFaqs.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-6 text-[15px]">
                  <h3 className="font-medium">{f.q}</h3>
                  <span className="text-gold text-xl leading-none transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-ink/70">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-8 text-sm text-ink/60">
            Full details are in the <Link href="/terms" className="underline decoration-gold underline-offset-4 hover:text-maroon">booking terms and refund policy</Link>.
            Staying over? See <Link href="/suites" className="underline decoration-gold underline-offset-4 hover:text-maroon">Aura Suites</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
