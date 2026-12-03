// Server component: the indexable page for one space (/sky, /soul, /unwind).
// Everything a guest or a crawler needs is in the HTML: what the space is,
// address, hours, how booking works, an FAQ and structured data. Booking
// numbers are read live (lib/bookingConfigDb.ts), so the page can't drift
// from what's served.

import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { SITE, fullAddress, geoSchema, postalAddressSchema } from '@/lib/seo';
import { breadcrumbSchema, faqSchema } from '@/lib/jsonld';
import { getBookingConfigOrFallback } from '@/lib/bookingConfigDb';
import {
  bookingTimesText,
  hasPriorityDiscount,
  priorityWindowsText,
  type BookingConfig,
} from '@/lib/bookingConfig';
import {
  VENUES,
  VENUE_ORDER,
  hoursFor,
  hoursLines,
  hoursSentence,
  venueImages,
  type VenueDef,
  type VenueKey,
} from '@/lib/venuePages';

export function venueMetadata(key: VenueKey): Metadata {
  const def = VENUES[key];
  const url = `${SITE.url}${def.path}`;
  const hero = venueImages(key)[0];
  const images = hero ? [{ url: hero.src, alt: hero.alt }] : undefined;
  return {
    title: def.metaTitle,
    description: def.metaDescription,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      title: `${def.name} · ${def.kind} at ${SITE.name}`,
      description: def.metaDescription,
      siteName: SITE.name,
      locale: SITE.defaultLocale,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${def.name} · ${def.kind} at ${SITE.name}`,
      description: def.metaDescription,
      images: hero ? [hero.src] : undefined,
    },
    robots: { index: true, follow: true },
  };
}

/* -------------------------------------------------------------- copy bits */

function bookingLine(def: VenueDef, cfg: BookingConfig): string {
  if (!cfg.enabled) {
    return `Online booking for ${def.name} is paused at the moment${cfg.disabled_reason ? ` (${cfg.disabled_reason})` : ''}. Call ${SITE.business.phoneDisplay} to reserve.`;
  }
  return `Book online for ${bookingTimesText(cfg)}. You pay a ₹${cfg.booking_fee_inr} booking charge, redeemed against your bill, and get a QR and booking code by SMS.`;
}

function buildFaqs(def: VenueDef, cfg: BookingConfig) {
  const faqs: { q: string; a: string }[] = [
    { q: `What time is ${def.name} open?`, a: `${def.name} is ${hoursSentence(def)}.` },
    {
      q: `Is there a cover charge at ${def.name}?`,
      a: def.coverCharge
        ? `Yes. A per-guest cover charge applies at ${def.name}. It is added to your bill at the venue and isn't collected when you book.`
        : `No. There is no cover charge at ${def.name}.`,
    },
    {
      q: `How do I book a table at ${def.name}?`,
      a: cfg.enabled
        ? `Book on tressaworld.com/booking: choose ${def.name}, a date and ${bookingTimesText(cfg)}. You pay a ₹${cfg.booking_fee_inr} booking charge online, which is redeemed against your total bill, and receive a QR and booking code by SMS.`
        : bookingLine(def, cfg),
    },
  ];
  if (cfg.enabled && hasPriorityDiscount(cfg)) {
    faqs.push({
      q: `Is there a discount for booking ${def.name} ahead?`,
      a: `Yes. A table booked for a time inside an Exclusive window (${priorityWindowsText(cfg)}) gets ${cfg.discount_percent}% off the total bill via Tressa Pay. Other times book at the same ₹${cfg.booking_fee_inr} charge without the discount.`,
    });
  }
  return faqs;
}

/* ---------------------------------------------------------- structured data */

/* ------------------------------------------------------------ suites card */

type CardImage = { src: string; alt: string; blurDataURL?: string; position?: string };

// Real Celebration Suite photo (the first one on /suites). It's portrait, so
// the landscape card is framed on the bed rather than the ceiling.
const SUITES_PHOTO: CardImage = {
  src: '/suites/celebration/5.jpg',
  alt: 'Aura Celebration Suite bedroom at TRESSA World, Pimple Saudagar',
  position: '50% 68%',
};

/* ------------------------------------------------------------------- page */

export default async function VenuePage({ venue }: { venue: VenueKey }) {
  const def = VENUES[venue];
  const url = `${SITE.url}${def.path}`;
  const cfg = await getBookingConfigOrFallback(def.bookingVenue);

  const images = venueImages(venue);
  const hero = images[0];
  const gallery = images.slice(1, 5);
  const faqs = buildFaqs(def, cfg);
  const bookHref = `/booking?venue=${def.bookingVenue}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { ...breadcrumbSchema([{ name: 'Home', url: SITE.url }, { name: def.name, url }]), '@id': `${url}#breadcrumb` },
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: def.metaTitle,
        description: def.metaDescription,
        isPartOf: { '@id': `${SITE.url}/#website` },
        about: { '@id': `${url}#venue` },
        breadcrumb: { '@id': `${url}#breadcrumb` },
        ...(hero ? { primaryImageOfPage: `${SITE.url}${hero.src}` } : {}),
        inLanguage: 'en-IN',
      },
      {
        '@type': def.schemaType,
        '@id': `${url}#venue`,
        name: `${def.name} · ${def.kind} at ${SITE.name}`,
        alternateName: `TRESSA ${def.name.replace(/^The /, '')}`,
        description: `${def.intro} ${def.about}`,
        url,
        image: images.slice(0, 5).map((i) => `${SITE.url}${i.src}`),
        telephone: SITE.business.phone,
        priceRange: SITE.business.priceRange,
        currenciesAccepted: SITE.business.currency,
        paymentAccepted: SITE.business.paymentAccepted.join(', '),
        ...(def.key !== 'unwind' ? { servesCuisine: SITE.business.servesCuisine } : {}),
        // Every space shares TRESSA's one address (lib/seo.ts).
        address: postalAddressSchema(),
        geo: geoSchema(),
        hasMap: SITE.business.mapUrl,
        containedInPlace: { '@id': `${SITE.url}/#localbusiness` },
        parentOrganization: { '@id': `${SITE.url}/#organization` },
        openingHoursSpecification: hoursFor(def).map((h) => ({
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: h.days,
          opens: h.opens,
          closes: h.closes,
        })),
        acceptsReservations: cfg.enabled ? `${SITE.url}${bookHref}` : false,
        ...(cfg.enabled
          ? {
              potentialAction: {
                '@type': 'ReserveAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${SITE.url}${bookHref}`,
                  inLanguage: 'en-IN',
                  actionPlatform: ['https://schema.org/DesktopWebPlatform', 'https://schema.org/MobileWebPlatform'],
                },
                result: { '@type': 'FoodEstablishmentReservation', name: `Table at ${def.name}` },
              },
            }
          : {}),
      },
      { ...faqSchema(faqs), '@id': `${url}#faq` },
    ],
  };

  const facts: { label: string; lines: string[]; wide?: boolean; link?: { href: string; text: string } }[] = [
    {
      label: 'Address',
      lines: [fullAddress()],
      wide: true,
      link: { href: SITE.business.mapUrl, text: 'Get directions' },
    },
    { label: 'Hours', lines: hoursLines(def) },
    {
      label: 'Booking',
      lines: cfg.enabled
        ? [`₹${cfg.booking_fee_inr} online, redeemed on your bill`, `Any ${cfg.step_min} min slot, ${bookingTimesText(cfg).replace(/^any \d+-minute time /, '')}`]
        : ['Online booking paused', `Call ${SITE.business.phoneDisplay}`],
    },
    {
      label: 'Cover charge',
      lines: def.coverCharge ? ['Per guest, added to your bill', 'Not collected at booking'] : ['None'],
      wide: true,
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Navbar />
      <main className="bg-[#fdf8ea] text-ink">
        {/* ---------- hero ---------- */}
        <section className="relative overflow-hidden bg-ink text-cream">
          {hero && (
            <Image
              src={hero.src}
              alt={hero.alt}
              fill
              priority
              quality={80}
              sizes="100vw"
              placeholder="blur"
              blurDataURL={hero.blurDataURL}
              className="object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/40" />
          <div className="relative px-5 sm:px-6 md:px-[8%] pt-36 md:pt-44 pb-16 md:pb-24 max-w-[1400px] mx-auto">
            <nav aria-label="Breadcrumb" className="text-[10px] tracking-[0.3em] uppercase text-cream/60">
              <Link href="/" className="hover:text-gold">Home</Link>
              <span className="mx-2">/</span>
              <span className="text-cream/90">{def.name}</span>
            </nav>
            <h1 className="mt-6 font-serif font-light">
              <span className="block text-5xl sm:text-6xl md:text-7xl leading-none">{def.name}</span>
              <span className="block mt-4 text-base sm:text-lg md:text-xl text-gold tracking-wide">
                {def.kind} at TRESSA World, Pimple Saudagar, Pune
              </span>
            </h1>
            <p className="mt-6 text-[11px] tracking-[0.4em] uppercase text-cream/70">{def.tagline}</p>
            <p className="mt-6 max-w-2xl text-base md:text-lg leading-relaxed text-cream/90">{def.intro}</p>
            <div className="mt-9 flex flex-col sm:flex-row gap-4">
              {cfg.enabled ? (
                <Link href={bookHref} className="btn-primary text-center"><span>Book a table</span></Link>
              ) : (
                <a href={`tel:${SITE.business.phone.replace(/\s/g, '')}`} className="btn-primary text-center"><span>Call to reserve</span></a>
              )}
            </div>
          </div>
        </section>

        {/* ---------- about + key facts ---------- */}
        <section className="px-5 sm:px-6 md:px-[8%] py-16 md:py-20 max-w-[1400px] mx-auto">
          <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="text-[10px] tracking-[0.4em] uppercase text-maroon">About {def.name}</p>
              <p className="mt-5 font-serif text-2xl md:text-3xl font-light leading-snug text-ink">{def.about}</p>
              <p className="mt-5 text-sm leading-relaxed text-ink/70">{bookingLine(def, cfg)}</p>
              {cfg.enabled && hasPriorityDiscount(cfg) && (
                <p className="mt-3 text-sm leading-relaxed text-ink/70">
                  Book a time inside an Exclusive window ({priorityWindowsText(cfg)}) for {cfg.discount_percent}% off the
                  total bill via Tressa Pay. <Link href="/terms" className="underline decoration-gold underline-offset-4 hover:text-maroon">Booking terms</Link>
                </p>
              )}
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-maroon/10 border border-maroon/10 self-start">
              {facts.map((f) => (
                <div key={f.label} className={`bg-[#fdf8ea] p-5${f.wide ? ' sm:col-span-2' : ''}`}>
                  <dt className="text-[10px] tracking-[0.3em] uppercase text-maroon">{f.label}</dt>
                  {f.lines.map((l) => (
                    <dd key={l} className="mt-2 text-sm text-ink/80">{l}</dd>
                  ))}
                  {f.link && (
                    <dd className="mt-2 text-sm">
                      <a
                        href={f.link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline decoration-gold underline-offset-4 text-maroon hover:text-ink"
                      >
                        {f.link.text}
                      </a>
                    </dd>
                  )}
                </div>
              ))}
            </dl>
          </div>

          {gallery.length > 0 && (
            <div className="mt-14 grid grid-cols-2 md:grid-cols-4 gap-3">
              {gallery.map((img) => (
                <div key={img.src} className="relative aspect-[4/5] overflow-hidden bg-ink/10">
                  <Image
                    src={img.src}
                    alt={img.alt}
                    fill
                    quality={75}
                    sizes="(max-width: 768px) 50vw, 25vw"
                    placeholder="blur"
                    blurDataURL={img.blurDataURL}
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ---------- FAQ ---------- */}
        <section className="border-t border-maroon/10 px-5 sm:px-6 md:px-[8%] py-16 md:py-20 max-w-[1400px] mx-auto">
          <h2 className="font-serif text-3xl md:text-4xl font-light text-ink">{def.name}: good to know</h2>
          <div className="mt-8 divide-y divide-maroon/10 border-y border-maroon/10 max-w-3xl">
            {faqs.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-6 text-[15px] text-ink">
                  <h3 className="font-medium">{f.q}</h3>
                  <span className="text-gold text-xl leading-none transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-ink/70">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ---------- other spaces ---------- */}
        <section className="border-t border-maroon/10 px-5 sm:px-6 md:px-[8%] py-16 md:py-20 max-w-[1400px] mx-auto">
          <h2 className="font-serif text-3xl md:text-4xl font-light text-ink">More at TRESSA World</h2>
          <ul className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-5">
            {[
              ...VENUE_ORDER.filter((k) => k !== venue).map((k) => ({
                href: VENUES[k].path,
                name: VENUES[k].name,
                kind: VENUES[k].kind,
                line: VENUES[k].tagline,
                img: venueImages(k)[0],
              })),
              { href: '/suites', name: 'Aura Suites', kind: 'Rooms', line: 'Rest, re-imagined.', img: SUITES_PHOTO },
            ].map((v) => (
              <li key={v.href}>
                <Link href={v.href} className="group block h-full border border-maroon/10 bg-white/60 hover:border-gold transition-colors">
                  {v.img && (
                    <div className="relative aspect-[16/10] overflow-hidden">
                      <Image
                        src={v.img.src}
                        alt={v.img.alt}
                        fill
                        quality={70}
                        sizes="(max-width: 640px) 100vw, 33vw"
                        placeholder={v.img.blurDataURL ? 'blur' : 'empty'}
                        blurDataURL={v.img.blurDataURL}
                        style={'position' in v.img && v.img.position ? { objectPosition: v.img.position } : undefined}
                        className="object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    </div>
                  )}
                  <div className="p-5">
                    <p className="text-[10px] tracking-[0.3em] uppercase text-maroon">{v.kind}</p>
                    <p className="mt-2 font-serif text-2xl text-ink">{v.name}</p>
                    <p className="mt-1 text-sm text-ink/60">{v.line}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </>
  );
}
