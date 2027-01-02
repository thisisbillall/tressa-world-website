'use client';
import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, CalendarDays, Check, ChevronLeft, ChevronRight, Loader2,
  Minus, Plus, Sparkles, Star, Users, X,
} from 'lucide-react';
import { apiFetch } from '@/lib/apiClient';
import { track } from '@/lib/analytics';
import { suitesEvent, suitesPageView } from '@/lib/suitesPixel';
import { SITE } from '@/lib/seo';

/* ------------------------------------------------------------------ types */
type SuiteType = {
  name: string;
  subtitle: string | null;
  description: string | null;
  images: string[];
  amenities: string[];
  base_price: number;
  gst_rate: number;
  max_guests: number;
  offer_active: boolean;
  offer_percent: number;
  offer_label: string | null;
  total_rooms: number;
  available_rooms: number;
  booking_enabled: boolean;
  // Sent once dates are picked: each night's price (busy nights can cost
  // more) and the stay's room charge for one room, before offer and GST.
  nightly?: { night: string; rate: number }[];
  stay_base?: number;
};
type ConfirmedRoom = { room_name: string; room_number: string; booking_code: string; total_amount: string | number };

/* ------------------------------------------------------------------ utils */
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const todayISO = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};
// Calendar-safe: does the math in UTC on the y-m-d parts so it never drifts a
// day due to the local timezone offset.
const addDaysISO = (iso: string, d: number) => {
  const [y, m, dd] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, dd));
  dt.setUTCDate(dt.getUTCDate() + d);
  return dt.toISOString().slice(0, 10);
};
const nightsBetween = (ci: string, co: string) => {
  const ms = new Date(co + 'T00:00:00').getTime() - new Date(ci + 'T00:00:00').getTime();
  return ms > 0 ? Math.round(ms / 86_400_000) : 0;
};

// Display-only preview; server recomputes every price authoritatively. Uses
// the nightly prices the server sent for these dates when it has them.
function typePreview(t: SuiteType, nights: number, qty: number) {
  const nightly = t.nightly && t.nightly.length === nights && nights > 0 ? t.nightly : null;
  const base1 = round2(nightly ? (t.stay_base ?? nightly.reduce((s, n) => s + n.rate, 0)) : t.base_price * nights);
  const disc1 = round2(base1 * (t.offer_percent / 100));
  const gst1 = round2((base1 - disc1) * (t.gst_rate / 100));
  const total1 = round2(base1 - disc1 + gst1);
  // "From" on the card is the cheapest night of the stay.
  const perNight = nightly ? Math.min(...nightly.map((n) => n.rate)) : t.base_price;
  const perNightAfter = t.offer_percent ? round2(perNight * (1 - t.offer_percent / 100)) : perNight;
  const sameEveryNight = !nightly || nightly.every((n) => n.rate === nightly[0].rate);
  return {
    perNight, perNightAfter, sameEveryNight, nightly,
    base: round2(base1 * qty), discount: round2(disc1 * qty), gst: round2(gst1 * qty), total: round2(total1 * qty),
  };
}

const nightLabel = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/* -------------------------------------------------------- razorpay loader */
let rzpScriptPromise: Promise<boolean> | null = null;
function loadRazorpay(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);
  if (rzpScriptPromise) return rzpScriptPromise;
  rzpScriptPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => { rzpScriptPromise = null; resolve(false); };
    document.body.appendChild(s);
  });
  return rzpScriptPromise;
}

const FALLBACK_IMG = 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1400&q=80';
// Real photos per suite type, kept here (not in the DB) so a shoot can be
// dropped in without a migration. A type with more than one photo gets the
// click-through gallery; matched by name.
const LOCAL_GALLERIES: { test: RegExp; images: string[] }[] = [
  { test: /delight/i, images: ['/suites/delight/5.jpg', '/suites/delight/4.jpg', '/suites/delight/1.jpg', '/suites/delight/3.jpg'] },
  { test: /celebration/i, images: ['/suites/celebration/5.jpg', '/suites/celebration/4.jpg', '/suites/celebration/3.jpg', '/suites/celebration/2.jpg', '/suites/celebration/1.jpg'] },
  { test: /grand/i, images: ['/suites/grand/1.jpg'] },
];
// Tiny theme-coloured blur shown instantly while the real image loads.
const BLUR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVR4nGN4cG0XVsQwkBIAULR1AbZ2244AAAAASUVORK5CYII=';

// next/image with an animated shimmer skeleton over it until it finishes
// loading. The parent must be positioned (the image containers all are).
function ShimmerImage(props: React.ComponentProps<typeof Image>) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <Image {...props} onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
      <span
        aria-hidden
        className={`img-shimmer absolute inset-0 z-10 pointer-events-none transition-opacity duration-700 ${loaded ? 'opacity-0' : 'opacity-100'}`}
      />
    </>
  );
}
const invoiceHref = (ref: string) => `/api/suite-bookings/invoice/${encodeURIComponent(ref)}`;
function autoDownloadInvoice(ref: string) {
  if (typeof document === 'undefined') return;
  try {
    const a = document.createElement('a');
    a.href = invoiceHref(ref);
    a.download = `TRESSA-Suite-Invoice-${ref}.pdf`;
    a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  } catch { /* manual link still offered on the confirmation screen */ }
}

/* ================================================================ page */
// initialTypes: the room types as rendered on the server (app/suites/page.tsx),
// so the cards are in the HTML for crawlers and first paint. The client still
// refetches with today's dates for live availability.
export default function SuitesClient({ initialTypes = null }: { initialTypes?: SuiteType[] | null }) {
  const [types, setTypes] = useState<SuiteType[] | null>(initialTypes);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState(todayISO());
  const [checkOut, setCheckOut] = useState(addDaysISO(todayISO(), 1));
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [showLoader, setShowLoader] = useState(true);
  // Bumped to reload prices (e.g. checkout said the price just changed).
  const [reloadKey, setReloadKey] = useState(0);
  // The live availability load for today's dates has finished (the cards from
  // the server sit under the preloader until then).
  const [liveLoaded, setLiveLoaded] = useState(false);

  const nights = nightsBetween(checkIn, checkOut);

  // Branded preloader: hold it until the first availability load resolves
  // (or a fail-safe timeout), then fade out.
  useEffect(() => {
    if (liveLoaded || loadError) {
      const t = setTimeout(() => setShowLoader(false), 400);
      return () => clearTimeout(t);
    }
  }, [liveLoaded, loadError]);
  useEffect(() => {
    const t = setTimeout(() => setShowLoader(false), 6000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => { void loadRazorpay(); }, []);
  useEffect(() => { suitesPageView(); }, []);
  useEffect(() => { if (nightsBetween(checkIn, checkOut) < 1) setCheckOut(addDaysISO(checkIn, 1)); }, [checkIn]); // eslint-disable-line

  // (Re)load availability whenever the dates change.
  useEffect(() => {
    let alive = true;
    const qs = nights >= 1 ? `?check_in=${checkIn}&check_out=${checkOut}` : '';
    apiFetch<SuiteType[]>(`/api/suite-types${qs}`, { cache: 'no-store' })
      .then((j) => { if (alive) { setTypes(j.data || []); setLoadError(null); setLiveLoaded(true); } })
      .catch((e) => { if (alive) setLoadError(e?.message || 'Could not load rooms.'); });
    return () => { alive = false; };
  }, [checkIn, checkOut, nights, reloadKey]);

  const selected = useMemo(() => types?.find((t) => t.name === selectedName) ?? null, [types, selectedName]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = selected ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [selected]);

  const openBooking = (t: SuiteType) => {
    // Paused types are shown but not sellable — the card offers no way in,
    // and this is the guard for anything that still calls through.
    if (!t.booking_enabled) return;
    setSelectedName(t.name); setQty(1);
    track('suite_opened', { suite: t.name, nights });
    suitesEvent('AddToCart', { suite: t.name, rooms: 1, value: typePreview(t, Math.max(nights, 1), 1).total });
  };

  return (
    <main className="relative min-h-screen text-cream">
      {/* Branded preloader — TRESSA logo with a gold line rotating around it. */}
      <AnimatePresence>
        {showLoader && (
          <motion.div
            key="suites-loader"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: 'easeInOut' }}
            className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#160608]"
            role="status"
            aria-label="Loading Aura Suites"
          >
            <div className="relative flex h-36 w-36 items-center justify-center md:h-40 md:w-40">
              <span className="loader-ring" aria-hidden />
              <Image
                src="/brand/tressa-logo-mark.png"
                alt="TRESSA"
                width={92}
                height={78}
                priority
                className="relative z-10 h-auto w-[84px] md:w-[96px] drop-shadow-[0_6px_24px_rgba(0,0,0,0.5)]"
              />
            </div>
            <p className="mt-7 font-serif text-lg tracking-[0.42em] text-cream">TRESSA</p>
            <p className="mt-1.5 text-[9px] uppercase tracking-[0.5em] text-gold/75">Aura Suites</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* full-page background image behind all content */}
      <div className="fixed inset-0 -z-10">
        <ShimmerImage src="https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1600&q=70"
          alt="" fill priority quality={70} sizes="100vw"
          placeholder="blur" blurDataURL={BLUR} className="object-cover" />
        <div className="absolute inset-0 bg-[#160608]/70" />
      </div>

      {/* hero */}
      <section className="relative">
        <div className="relative px-5 md:px-[8%] pt-6 md:pt-8 pb-5 md:pb-6">
          <Link href="/" className="inline-flex items-center gap-1.5 text-[10px] md:text-[11px] tracking-[0.25em] uppercase text-cream/80 hover:text-gold transition-colors">
            <ArrowLeft size={14} /> Back to TRESSA
          </Link>
          <GoogleRating />
          {/* Margins below are tuned so every visible gap in the hero is equal
              (about 18px), measured letter to letter. Phones get more room (32px)
              above the heading. */}
          <div className="mt-[5px] md:mt-2 max-w-2xl lg:max-w-none">
            <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }}
              className="text-[9px] md:text-[11px] tracking-[0.4em] md:tracking-[0.5em] uppercase text-gold mb-[21px] md:mb-[5px]">
              TRESSA · Stay With Us
              {/* Real count across all channels (72 on 1 Jan 2027). Update it if bookings change. */}
              <span className="mt-1.5 block tracking-[0.2em] md:mt-0 md:inline">
                <span className="hidden md:inline"> · </span>
                <span className="mr-0.5 inline-block bg-gold px-1.5 py-0.5 text-[12px] md:text-[14px] font-semibold leading-none tracking-[0.04em] text-maroon">70+</span>{' '}
                bookings in the last 30 days
              </span>
            </motion.p>
            <motion.h2 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.1 }}
              className="text-center md:text-left font-serif text-5xl md:text-6xl font-light text-cream leading-[1.02]">Aura Suites</motion.h2>
          </div>
          <AvailableOn />
        </div>
      </section>

      {/* type cards */}
      <section className="px-5 md:px-[8%] pt-10 pb-20">
        {loadError && <p className="max-w-md mx-auto text-center text-sm text-red-600 bg-red-50 border border-red-200 px-4 py-3">{loadError}</p>}
        {types === null && !loadError && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-[460px] bg-white/60 animate-pulse" />)}
          </div>
        )}
        {types && types.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 max-w-[1400px] mx-auto">
            {[...types]
              .sort((a, b) => Number(b.booking_enabled) - Number(a.booking_enabled))
              .map((t) => <TypeCard key={t.name} type={t} nights={nights} onBook={() => openBooking(t)} />)}
          </div>
        )}
      </section>

      {/* booking modal */}
      <AnimatePresence>
        {selected && (
          <BookingModal
            type={selected} nights={nights} checkIn={checkIn} checkOut={checkOut} qty={qty}
            setCheckIn={setCheckIn} setCheckOut={setCheckOut} setQty={setQty}
            onClose={() => setSelectedName(null)}
            onPriceChanged={() => setReloadKey((k) => k + 1)}
          />
        )}
      </AnimatePresence>
    </main>
  );
}

/* ---------------------------------------------------------- google rating */
// Copied from the Google listing on 1 Jan 2027. Update both when they change.
const GOOGLE_RATING = { score: 4.6, reviews: 1964 };

// Tag hanging from the top edge of the page, top right, laid out like Google's
// own rating block.
function GoogleRating() {
  const { score, reviews } = GOOGLE_RATING;
  const stars = Math.round(score * 2) / 2; // Google rounds to the nearest half star
  const count = reviews.toLocaleString('en-US');
  return (
    <a href={SITE.business.mapUrl} target="_blank" rel="noopener noreferrer"
      aria-label={`Rated ${score} out of 5 from ${count} reviews on Google`}
      className="absolute right-5 md:right-[8%] top-0 z-10 flex flex-col items-center rounded-b-xl lg:rounded-b-2xl bg-maroon-dark px-2.5 py-1.5 lg:px-6 lg:pt-7 lg:pb-5 text-cream transition-colors duration-300 hover:bg-maroon [box-shadow:0_14px_40px_rgba(0,0,0,0.45)]">
      <span className="text-[24px] lg:text-[50px] font-semibold leading-none">{score.toFixed(1)}</span>
      <span className="mt-[5px] lg:mt-2 flex gap-0.5" aria-hidden>
        {Array.from({ length: 5 }).map((_, i) => (
          <span key={i} className="relative block h-3 w-3 lg:h-[18px] lg:w-[18px]">
            <Star className="absolute inset-0 h-full w-full fill-cream/30" strokeWidth={0} />
            <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${Math.min(Math.max(stars - i, 0), 1) * 100}%` }}>
              <Star className="h-3 w-3 lg:h-[18px] lg:w-[18px] max-w-none fill-[#FBBC04]" strokeWidth={0} />
            </span>
          </span>
        ))}
      </span>
      <span className="mt-[5px] lg:mt-2.5 flex items-center gap-1 lg:gap-1.5 whitespace-nowrap text-[10px] lg:text-[13px] leading-none text-cream/90">
        <GoogleG className="h-2.5 w-2.5 lg:h-3.5 lg:w-3.5 shrink-0" />
        {count} reviews
      </span>
    </a>
  );
}

function GoogleG({ className }: { className?: string }) {
  return (
    <svg viewBox="1 1 22 22" className={className} aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

/* ---------------------------------------------------------- booking sites */
// Sites that also list the suites. Logos are each brand's own app icon.
// desktopOnly: left out on phones so the rest fit on one line.
const BOOKING_SITES: { name: string; logo: string; desktopOnly?: boolean }[] = [
  { name: 'Booking.com', logo: '/ota/booking.png' },
  { name: 'Agoda', logo: '/ota/agoda.png' },
  { name: 'Expedia', logo: '/ota/expedia.png' },
  { name: 'Hotels.com', logo: '/ota/hotels.png' },
  { name: 'Trip.com', logo: '/ota/trip.png', desktopOnly: true },
];

function AvailableOn() {
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.3 }}
      className="mt-2.5 md:mt-[9px]">
      <p id="available-on" className="text-center md:text-left text-[9.5px] md:text-[10.5px] tracking-[0.28em] uppercase text-gold">Available &amp; trusted on</p>
      {/* Phones: always one line. The text scales with the screen width and the
          icons, padding and gaps are in em, so the whole row shrinks together. */}
      <ul aria-labelledby="available-on"
        className="mt-3.5 md:mt-[13px] -mx-2.5 md:mx-0 flex md:flex-wrap justify-center md:justify-start gap-[0.4em] md:gap-2 text-[length:min(2.75vw,12px)] md:text-[12.5px]">
        {BOOKING_SITES.map((site) => (
          <li key={site.name}
            className={`${site.desktopOnly ? 'hidden md:inline-flex' : 'inline-flex'} shrink-0 items-center gap-[0.3em] md:gap-2 whitespace-nowrap rounded-full border border-white/25 bg-white/10 backdrop-blur-xl py-[0.5em] pl-[0.45em] pr-[0.6em] md:py-1.5 md:pl-2.5 md:pr-3.5 font-medium text-cream [box-shadow:0_8px_28px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)]`}>
            <Image src={site.logo} alt="" width={20} height={20} unoptimized className="h-[1.5em] w-[1.5em] md:h-5 md:w-5 rounded-[0.35em] md:rounded-[5px] bg-white" />
            {site.name}
          </li>
        ))}
      </ul>
    </motion.div>
  );
}

/* -------------------------------------------------------------- type card */
function TypeCard({ type, nights, onBook }: { type: SuiteType; nights: number; onBook: () => void }) {
  // Suites with a local photo set get the manual gallery (prev/next arrows);
  // every other type shows a single static image, even if the DB has several.
  const localImgs = LOCAL_GALLERIES.find((g) => g.test.test(type.name))?.images;
  const imgs = localImgs ?? [type.images?.[0] || FALLBACK_IMG];
  const hasGallery = imgs.length > 1;
  const p = typePreview(type, Math.max(nights, 1), 1);
  const bookable = type.booking_enabled;

  const [active, setActive] = useState(0);
  const [firstLoaded, setFirstLoaded] = useState(false);
  const go = (dir: number) => setActive((a) => (a + dir + imgs.length) % imgs.length);
  // Rendered statically (no scroll-in animation): animating opacity/transform on
  // a backdrop-blur card flickers each card as it enters view on mobile.
  return (
    <article
      className="group flex flex-col overflow-hidden [box-shadow:0_12px_40px_rgba(0,0,0,0.28)] hover:[box-shadow:0_24px_60px_rgba(0,0,0,0.42)] transition-all duration-500"
    >
      <div className="relative aspect-square overflow-hidden">
        <button
          onClick={onBook}
          disabled={!bookable}
          aria-label={bookable ? `Book ${type.name}` : type.name}
          className={`absolute inset-0 z-0 text-left ${bookable ? '' : 'cursor-default'}`}
        >
          {imgs.map((src, i) => (
            <Image key={src} src={src} alt={type.name} fill quality={72}
              sizes="(max-width:768px) 100vw, 33vw"
              placeholder="blur" blurDataURL={BLUR}
              priority={i === 0}
              onLoad={i === 0 ? () => setFirstLoaded(true) : undefined}
              className={`object-cover transition-all duration-500 group-hover:scale-105 ${i === active ? 'opacity-100' : 'opacity-0'}`} />
          ))}
          <span aria-hidden
            className={`img-shimmer absolute inset-0 z-10 pointer-events-none transition-opacity duration-700 ${firstLoaded ? 'opacity-0' : 'opacity-100'}`} />
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent opacity-70" />
          {bookable && type.offer_active && (
            <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-gold text-maroon text-[10px] font-semibold tracking-[0.12em] uppercase shadow">
              <Sparkles size={12} /> {type.offer_label || `${type.offer_percent}% Off`}
            </span>
          )}
          {!bookable && (
            <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-maroon-dark/85 backdrop-blur-md border border-gold/40 text-cream text-[10px] font-semibold tracking-[0.12em] uppercase shadow">
              Coming soon
            </span>
          )}
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-2 px-3.5 py-2 bg-maroon-dark/80 backdrop-blur-md border border-gold/40 text-cream text-[11px] font-semibold tracking-[0.12em] uppercase shadow-[0_4px_16px_rgba(0,0,0,0.4)]">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gold opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-gold" />
            </span>
            {type.total_rooms} Room{type.total_rooms > 1 ? 's' : ''}
          </span>
        </button>

        {/* Manual photo gallery — sits over the image but outside the book
            button, so tapping an arrow/dot changes the photo, never books. */}
        {hasGallery && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => go(-1)}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 grid h-9 w-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55">
              <ChevronLeft size={18} />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => go(1)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 grid h-9 w-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55">
              <ChevronRight size={18} />
            </button>
            <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5">
              {imgs.map((_, i) => (
                <button key={i} type="button" aria-label={`Go to photo ${i + 1}`} onClick={() => setActive(i)}
                  className={`h-1.5 rounded-full transition-all ${i === active ? 'w-4 bg-white' : 'w-1.5 bg-white/60 hover:bg-white/80'}`} />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col flex-1 p-4 md:p-5 bg-white/[0.88] backdrop-blur-xl">
        <h3 className="font-serif text-2xl font-light text-ink">{type.name}</h3>
        {type.subtitle && <p className="text-[13px] text-maroon/80 mt-0.5">{type.subtitle}</p>}

        {type.amenities?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-4">
            {type.amenities.map((a) => <span key={a} className="text-[10px] tracking-[0.05em] text-maroon/70 border border-maroon/15 px-2 py-1">{a}</span>)}
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-maroon/10 flex items-end justify-between">
          {bookable ? (
            <>
              <div>
                <p className="text-[10px] tracking-[0.2em] uppercase text-muted">From</p>
                <p className="mt-0.5 flex items-baseline gap-2">
                  {type.offer_active && <span className="text-sm text-muted/70 line-through">{inr(p.perNight)}</span>}
                  <span className="text-xl font-medium text-maroon">{inr(p.perNightAfter)}</span>
                  <span className="text-[11px] text-muted">/ night</span>
                </p>
                <p className="text-[10px] text-muted mt-0.5">+ {type.gst_rate}% GST</p>
              </div>
              <button onClick={onBook}
                className="px-4 py-2.5 text-[10px] tracking-[0.2em] uppercase bg-maroon text-cream hover:bg-gold hover:text-maroon transition-colors">
                Book Now
              </button>
            </>
          ) : (
            /* Paused from the management app: the suite stays on show, but with
               no rate and no way to book it. */
            <div>
              <p className="text-[10px] tracking-[0.2em] uppercase text-muted">Availability</p>
              <p className="mt-1 font-serif text-xl text-maroon">Coming soon</p>
              <p className="text-[10px] text-muted mt-0.5">Reservations open shortly</p>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------ booking modal */
function BookingModal({ type, nights, checkIn, checkOut, qty, setCheckIn, setCheckOut, setQty, onClose, onPriceChanged }: {
  type: SuiteType; nights: number; checkIn: string; checkOut: string; qty: number;
  setCheckIn: (v: string) => void; setCheckOut: (v: string) => void; setQty: (v: number) => void; onClose: () => void;
  onPriceChanged: () => void;
}) {
  // Use the same local photo set as the card, falling back to the DB images.
  const images = LOCAL_GALLERIES.find((g) => g.test.test(type.name))?.images
    ?? (type.images?.length ? type.images : [FALLBACK_IMG]);
  const [imgIdx, setImgIdx] = useState(0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{ ref: string; rooms: ConfirmedRoom[]; total: number } | null>(null);

  const maxQty = Math.max(0, type.available_rooms);
  const q = Math.min(Math.max(qty, 1), Math.max(maxQty, 1));
  const p = typePreview(type, nights, q);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setErr(null);
    if (nights < 1) { setErr('Pick valid check-in and check-out dates.'); return; }
    if (q < 1 || q > maxQty) { setErr(`Only ${maxQty} room(s) available for these dates.`); return; }
    if (!name.trim()) { setErr('Please enter your name.'); return; }
    if (!/^[0-9]{10}$/.test(phone.trim())) { setErr('Please enter a valid 10-digit phone number.'); return; }
    if (!agreed) { setErr('Please accept the terms to continue.'); return; }
    // Funnel properties only: never the guest's name, phone or email.
    const funnel = { suite: type.name, rooms: q, nights, check_in: checkIn };
    track('suite_submitted', funnel);

    try {
      setSending(true);
      const json = await apiFetch<any>('/api/suite-bookings/book', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type_name: type.name, check_in: checkIn, check_out: checkOut, quantity: q,
          customer_name: name.trim(), customer_phone: phone.trim(),
          customer_email: email.trim() || undefined, notes: notes.trim() || undefined,
          expected_total: p.total,
        }),
      });
      const rzpCfg = json.razorpay;
      if (!rzpCfg?.order_id) throw new Error('Could not start payment. Please retry.');
      const loaded = await loadRazorpay();
      if (!loaded) throw new Error('Could not load the payment gateway. Please retry.');

      track('suite_checkout_opened', funnel);
      suitesEvent('InitiateCheckout', { suite: type.name, rooms: q, value: p.total });
      let paid = false;
      const release = (reason: 'cancelled' | 'failed') => {
        if (paid) return;
        track(`suite_payment_${reason}`, funnel);
        fetch('/api/suite-bookings/release', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order_id: rzpCfg.order_id }), keepalive: true,
        }).catch(() => {});
      };

      const rz = new (window as any).Razorpay({
        key: rzpCfg.key_id, amount: rzpCfg.amount, currency: rzpCfg.currency, order_id: rzpCfg.order_id,
        name: 'TRESSA · Aura Suites',
        description: `${q} × ${type.name} · ${nights} night${nights > 1 ? 's' : ''}`,
        prefill: { name: name.trim(), email: email.trim(), contact: phone.trim() },
        theme: { color: '#5E141E' },
        handler: async (resp: any) => {
          paid = true;
          try {
            const vj = await apiFetch<any>('/api/suite-bookings/verify', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            const rooms: ConfirmedRoom[] = vj.bookings || [];
            const total = rooms.reduce((s, r) => s + (Number(r.total_amount) || 0), 0);
            track('suite_booked', { ...funnel, total });
            suitesEvent('Purchase', { suite: type.name, rooms: q, value: total, eventID: vj.group_ref });
            setConfirmed({ ref: vj.group_ref, rooms, total });
            autoDownloadInvoice(vj.group_ref);
          } catch (verErr: any) {
            track('suite_booking_error', { ...funnel, stage: 'verify', message: verErr?.message });
            setErr(verErr?.message || 'Payment verification failed. If charged, contact us with your payment ID.');
          } finally { setSending(false); }
        },
        modal: { ondismiss: () => { setSending(false); release('cancelled'); setErr('Payment cancelled. No amount was charged.'); } },
      });
      rz.on('payment.failed', () => { setSending(false); release('failed'); setErr('Payment failed. Please try again.'); });
      rz.open();
    } catch (e: any) {
      setSending(false);
      track('suite_booking_error', { ...funnel, stage: 'create', message: e?.message });
      // A room sold while they were deciding and the price moved: show the new
      // total (the page reloads prices) and let them pay again.
      if (e?.code === 'PRICE_CHANGED') onPriceChanged();
      setErr((e?.code === 'ALREADY_BOOKED' || e?.code === 'NOT_ENOUGH' || e?.code === 'PRICE_CHANGED') ? e.message : (e?.message || 'Something went wrong. Please retry.'));
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex md:items-center md:justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 30, stiffness: 300 }} onClick={(e) => e.stopPropagation()}
        className="relative w-full md:max-w-4xl md:h-auto md:max-h-[92vh] h-[92vh] mt-auto md:mt-0 bg-[#fdf8ea] overflow-y-auto shadow-2xl">
        <button onClick={onClose} aria-label="Close"
          className="absolute top-3 right-3 z-20 w-9 h-9 flex items-center justify-center bg-black/40 text-cream hover:bg-maroon rounded-full"><X size={18} /></button>

        <div className="md:grid md:grid-cols-2">
          {/* image side */}
          <div className="relative h-56 sm:h-72 md:h-full min-h-[260px]">
            <ShimmerImage src={images[imgIdx] || FALLBACK_IMG} alt={type.name} fill quality={72} sizes="(max-width:768px) 100vw, 50vw"
              placeholder="blur" blurDataURL={BLUR} className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            {images.length > 1 && (
              <>
                <button onClick={() => setImgIdx((i) => (i - 1 + images.length) % images.length)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center bg-black/40 text-cream hover:bg-maroon rounded-full"><ChevronLeft size={18} /></button>
                <button onClick={() => setImgIdx((i) => (i + 1) % images.length)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center bg-black/40 text-cream hover:bg-maroon rounded-full"><ChevronRight size={18} /></button>
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                  {images.map((_, i) => <span key={i} className={`w-1.5 h-1.5 rounded-full ${i === imgIdx ? 'bg-gold' : 'bg-cream/50'}`} />)}
                </div>
              </>
            )}
            {type.offer_active && (
              <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-gold text-maroon text-[10px] font-semibold tracking-[0.12em] uppercase">
                <Sparkles size={12} /> {type.offer_label || `${type.offer_percent}% Off`}
              </span>
            )}
          </div>

          {/* content side */}
          <div className="p-5 sm:p-7">
            {confirmed ? (
              <div className="text-center py-4">
                <div className="w-14 h-14 mx-auto rounded-full border-2 border-gold flex items-center justify-center text-gold"><Check size={26} /></div>
                <h3 className="font-serif text-2xl mt-4 font-light text-maroon">Booking Confirmed</h3>
                <p className="text-[11px] tracking-[0.3em] uppercase text-gold mt-2">Ref {confirmed.ref}</p>
                <div className="mt-5 bg-white border border-maroon/10 divide-y divide-maroon/10 text-left">
                  {confirmed.rooms.map((r) => (
                    <div key={r.booking_code} className="flex items-center justify-between px-4 py-3">
                      <div>
                        <p className="text-sm text-ink">{r.room_name}</p>
                        <p className="text-[10px] tracking-[0.15em] uppercase text-muted">#{r.room_number} · {r.booking_code}</p>
                      </div>
                      <span className="text-sm text-maroon">{inr(Number(r.total_amount))}</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between px-4 py-3 bg-cream/40">
                    <span className="text-[11px] tracking-[0.2em] uppercase text-muted">Total paid</span>
                    <span className="text-xl font-medium text-maroon">{inr(confirmed.total)}</span>
                  </div>
                </div>
                <p className="mt-4 text-[12px] text-muted">Your invoice is downloading and an SMS has been sent. Show your reference at reception.</p>
                <div className="mt-5 flex flex-col sm:flex-row gap-3">
                  <a href={invoiceHref(confirmed.ref)} target="_blank" rel="noopener"
                    className="flex-1 py-3.5 text-[11px] tracking-[0.3em] uppercase bg-gold text-maroon text-center hover:bg-maroon hover:text-cream transition-colors">Download Invoice</a>
                  <button onClick={onClose} className="flex-1 py-3.5 text-[11px] tracking-[0.3em] uppercase bg-maroon text-cream">Done</button>
                </div>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-5">
                <div>
                  <h3 className="font-serif text-2xl md:text-3xl font-light text-ink">{type.name}</h3>
                  {type.subtitle && <p className="text-[13px] text-maroon/80 mt-0.5">{type.subtitle}</p>}
                  {type.description && <p className="text-[13px] text-muted mt-2 leading-relaxed">{type.description}</p>}
                  <p className="mt-2 text-[11px] tracking-[0.15em] uppercase text-maroon">{maxQty} of {type.total_rooms} available</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field label="Check-in"><input type="date" value={checkIn} min={todayISO()} onChange={(e) => setCheckIn(e.target.value)} className={inputCls} /></Field>
                  <Field label="Check-out"><input type="date" value={checkOut} min={addDaysISO(checkIn, 1)} onChange={(e) => setCheckOut(e.target.value)} className={inputCls} /></Field>
                </div>

                <div>
                  <label className="text-[9px] tracking-[0.25em] uppercase text-maroon mb-1.5 flex items-center gap-1.5"><Users size={12} /> How many rooms</label>
                  <Stepper value={q} min={1} max={Math.max(maxQty, 1)} onChange={setQty} />
                </div>

                {/* price breakdown */}
                <div className="bg-white border border-maroon/10 p-4 space-y-2 text-[13px]">
                  {p.sameEveryNight ? (
                    <Row label={`${inr(p.perNight)} × ${nights} night${nights > 1 ? 's' : ''} × ${q} room${q > 1 ? 's' : ''}`} value={inr(p.base)} />
                  ) : (
                    <>
                      <Row label={`${nights} night${nights > 1 ? 's' : ''} × ${q} room${q > 1 ? 's' : ''}`} value={inr(p.base)} />
                      <p className="text-[11px] text-muted leading-relaxed -mt-1">
                        {p.nightly!.map((n) => `${nightLabel(n.night)} ${inr(n.rate)}`).join(' · ')}
                      </p>
                    </>
                  )}
                  {p.discount > 0 && <Row label={<span className="text-maroon">{type.offer_label || `Offer (${type.offer_percent}%)`}</span>} value={<span className="text-maroon">− {inr(p.discount)}</span>} />}
                  <Row label={`GST (${type.gst_rate}%)`} value={inr(p.gst)} muted />
                  <div className="pt-2 mt-1 border-t border-maroon/10 flex items-center justify-between">
                    <span className="text-[11px] tracking-[0.2em] uppercase text-muted">Total payable</span>
                    <span className="text-2xl font-medium text-maroon">{inr(p.total)}</span>
                  </div>
                </div>

                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" required autoComplete="name" className={inputCls} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="Phone (10-digit)" type="tel" inputMode="numeric" maxLength={10} required autoComplete="tel" className={inputCls} />
                  <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" type="email" autoComplete="email" className={inputCls} />
                </div>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Special requests (optional)" className={inputCls} />

                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-maroon flex-shrink-0" />
                  <span className="text-[11px] text-muted leading-relaxed">
                    I agree to TRESSA World&apos;s <a href="/terms" target="_blank" rel="noopener" className="text-maroon underline hover:text-gold">Terms &amp; Policy</a> and understand the full stay amount is charged now to confirm.
                  </span>
                </label>

                {err && <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 px-3 py-2">{err}</p>}

                <button type="submit" disabled={sending || !agreed || nights < 1 || maxQty < 1}
                  className="w-full relative overflow-hidden py-4 text-[11px] tracking-[0.3em] uppercase bg-maroon text-cream font-medium group disabled:opacity-60 disabled:cursor-not-allowed">
                  <span className="absolute inset-0 bg-gold translate-y-full group-hover:translate-y-0 transition-transform duration-500" />
                  <span className="relative group-hover:text-maroon transition-colors flex items-center justify-center gap-2">
                    {sending && <Loader2 className="animate-spin" size={14} />}
                    {sending ? 'Processing…' : `Pay ${inr(p.total)} & Confirm`}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* --------------------------------------------------------------- atoms */
const inputCls = 'w-full bg-white border border-maroon/15 text-ink text-sm px-3 py-2.5 focus:outline-none focus:border-gold transition-colors';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[9px] tracking-[0.25em] uppercase text-maroon mb-1.5 flex items-center gap-1.5"><CalendarDays size={12} /> {label}</label>
      {children}
    </div>
  );
}
function Row({ label, value, muted }: { label: React.ReactNode; value: React.ReactNode; muted?: boolean }) {
  return <div className={`flex items-center justify-between ${muted ? 'text-muted' : 'text-ink'}`}><span>{label}</span><span>{value}</span></div>;
}
function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="inline-flex items-center border border-maroon/20">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} className="w-9 h-9 flex items-center justify-center text-maroon disabled:opacity-30"><Minus size={14} /></button>
      <span className="w-10 text-center text-sm text-ink">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} className="w-9 h-9 flex items-center justify-center text-maroon disabled:opacity-30"><Plus size={14} /></button>
    </div>
  );
}
