'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CalendarDays, ChevronDown, Clock, Users, Loader2, ShieldCheck, BadgePercent } from 'lucide-react';
import {
  BOOKING_CODE_GRACE_MIN,
  BOOKING_DISCOUNT_PERCENT,
  BOOKING_FEE_INR,
  codeWindowFromExpiry,
  isPriorityTime,
  listBookingTimes,
  PRIORITY_WINDOWS,
} from '@/lib/venueConfig';
import {
  type BookingConfig,
  isPriorityTimeFor,
  listBookingTimesFor,
} from '@/lib/bookingConfig';
import type { VenueId } from '@/lib/venueTypes';
import { sky, soul, unwind } from '@/lib/brandImages';
import { apiFetch } from '@/lib/apiClient';
import { NEW_YEAR_OFFER, indianMobile, newYearOfferOn } from '@/lib/newYearOffer';
import { closedDateMessage } from '@/lib/closedDates';
import { track } from '@/lib/analytics';
import { broadcastTables } from '@/utils/broadcast';
import { useChristmasSeason } from '@/lib/christmas'; // CHRISTMAS THEME

type ApiVenue = 'restaurant' | 'rooftop' | 'bar' | 'suite';

// Presentation-only metadata. The enabled flag + disabled_reason + every
// numeric setting (fee / discount / window / step / priority windows) lives
// in the booking_config table and is fetched at mount time. The fallback*
// fields are only used until /api/booking-config responds.
// Table spaces only: Aura suites are booked on their own page, /suites.
const VENUES_META: {
  id: VenueId;
  apiVenue: ApiVenue;
  label: string;
  tag: string;
  hero: { src: string; alt: string };
  fallbackDisabled?: boolean;
  fallbackDisabledReason?: string;
}[] = [
    {
      id: 'restaurant',
      apiVenue: 'restaurant',
      label: 'Soul',
      tag: 'Family Restaurant',
      hero: { src: soul[0]?.src ?? '', alt: soul[0]?.alt ?? 'TRESSA Soul' },
    },
    {
      id: 'bar',
      apiVenue: 'bar',
      label: 'Unwind',
      tag: 'Signature Bar',
      hero: { src: unwind[0]?.src ?? '', alt: unwind[0]?.alt ?? 'TRESSA Unwind' },
    },
    {
      id: 'rooftop',
      apiVenue: 'rooftop',
      label: 'Sky',
      tag: 'Rooftop Lounge',
      fallbackDisabled: true,
      fallbackDisabledReason: 'Sky is temporarily closed. Please check back soon.',
      hero: { src: sky[0]?.src ?? '', alt: sky[0]?.alt ?? 'TRESSA Sky' },
    },
  ];

// CHRISTMAS THEME: TRESSA's Christmas photos, shown after each venue's own
// photo in the top photo's slideshow, on phones only (1 Dec to 6 Jan). Desktop
// keeps just the venue photo. To remove: delete this list, the
// useChristmasSeason import and the `festive` / `phone` lines, the two
// booking-*.webp files in public/images/christmas/, and pass just [venue.hero]
// to VenueSlides.
const CHRISTMAS_SLIDES: { src: string; alt: string }[] = [
  { src: '/images/christmas/booking-booth.webp', alt: 'TRESSA decorated for Christmas' },
  { src: '/images/christmas/booking-facade.webp', alt: 'The TRESSA building lit up for Christmas' },
];

declare global {
  interface Window {
    Razorpay: any;
    fbq?: (...args: any[]) => void;
  }
}

// Thin wrapper so a missing/blocked pixel (ad-blockers, etc.) never breaks the
// booking flow. Logged so we can spot misconfiguration in dev.
function trackPixel(event: string, params?: Record<string, unknown>) {
  try {
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      window.fbq('track', event, params);
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[fbq]', event, e);
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;
function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;
  razorpayScriptPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.dataset.rzpCheckout = 'true';
    s.onload = () => resolve(true);
    s.onerror = () => { razorpayScriptPromise = null; resolve(false); };
    document.body.appendChild(s);
  });
  return razorpayScriptPromise;
}

type ConfirmedBooking = {
  id: string;
  booking_code: string;
  code_expires_at: string | null;
  reservation_time: string | null;
  reservation_date: string | null;
  venue: 'bar' | 'restaurant' | 'rooftop' | 'suite';
};

export default function BookingClient() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [configs, setConfigs] = useState<BookingConfig[] | null>(null);

  // Merge presentation metadata with the DB row so the per-row enabled flag
  // and disabled_reason from booking_config drive the UI. Until the fetch
  // returns, fall back to the values that ship in code.
  const venues = useMemo(() => {
    return VENUES_META.map((m) => {
      const row = configs?.find((c) => c.venue === m.apiVenue);
      const disabled = row ? !row.enabled : !!m.fallbackDisabled;
      const disabledReason = row?.disabled_reason ?? m.fallbackDisabledReason;
      return { ...m, disabled, disabledReason };
    });
  }, [configs]);

  const initialId = (() => {
    const q = searchParams.get('venue') as VenueId | null;
    return q && VENUES_META.some((v) => v.id === q) ? q : 'restaurant';
  })();

  const [venueId, setVenueId] = useState<VenueId>(initialId);
  const festive = useChristmasSeason(); // CHRISTMAS THEME
  const phone = usePhoneLayout(); // CHRISTMAS THEME
  const venue = useMemo(
    () => venues.find((v) => v.id === venueId) ?? venues[0],
    [venues, venueId],
  );

  const cfg = useMemo(
    () => configs?.find((c) => c.venue === venue.apiVenue) ?? null,
    [configs, venue],
  );

  const fee = cfg?.booking_fee_inr ?? BOOKING_FEE_INR;
  // NEW YEAR OFFER: the guest pays ₹0, shown next to a crossed-out price.
  const free = fee > 0 && newYearOfferOn();
  const payable = free ? 0 : fee;
  const discount = cfg?.discount_percent ?? BOOKING_DISCOUNT_PERCENT;
  const priorityWindows = cfg?.priority_windows ?? PRIORITY_WINDOWS;

  const times = useMemo(
    () => (cfg ? listBookingTimesFor(cfg) : listBookingTimes()),
    [cfg],
  );
  const exclusiveTimes = useMemo(() => times.filter((t) => t.priority), [times]);
  const premiumTimes = useMemo(() => times.filter((t) => !t.priority), [times]);
  const defaultTime = exclusiveTimes[0]?.value ?? times[0]?.value ?? '15:00';

  const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  // This space is closed on the picked date (a party, an event).
  const dateClosed = closedDateMessage(venue.apiVenue, date);
  const [slotType, setSlotType] = useState<'exclusive' | 'premium'>('exclusive');
  const [time, setTime] = useState<string>(defaultTime);
  const [guests, setGuests] = useState<number>(2);
  const [agreed, setAgreed] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<ConfirmedBooking | null>(null);

  useEffect(() => { void loadRazorpayScript(); }, []);

  useEffect(() => {
    let alive = true;
    apiFetch<BookingConfig[]>('/api/booking-config', { cache: 'no-store' })
      .then((j) => { if (alive) setConfigs(j.data); })
      .catch(() => { /* keep static fallback */ });
    return () => { alive = false; };
  }, []);

  // When cfg changes (venue switch, or DB load), keep slotType + time valid.
  // Auto-flip to whichever pool has options, and reset time if the current
  // value isn't in the active pool.
  useEffect(() => {
    let nextType = slotType;
    if (nextType === 'exclusive' && exclusiveTimes.length === 0 && premiumTimes.length > 0) nextType = 'premium';
    if (nextType === 'premium' && premiumTimes.length === 0 && exclusiveTimes.length > 0) nextType = 'exclusive';
    if (nextType !== slotType) setSlotType(nextType);
    const pool = nextType === 'exclusive' ? exclusiveTimes : premiumTimes;
    if (pool.length > 0 && !pool.some((t) => t.value === time)) setTime(pool[0]!.value);
  }, [exclusiveTimes, premiumTimes, slotType, time]);

  const switchSlotType = (next: 'exclusive' | 'premium') => {
    if (next === slotType) return;
    setSlotType(next);
    const pool = next === 'exclusive' ? exclusiveTimes : premiumTimes;
    if (!pool.some((t) => t.value === time)) {
      setTime(pool[0]?.value ?? defaultTime);
    }
  };

  const selectVenue = (id: VenueId) => {
    const v = venues.find((x) => x.id === id);
    if (!v || v.disabled) return;
    setVenueId(id);
    setErrorMsg(null);
    setConfirmed(null);
    track('booking_space_selected', { space: v.label });
    router.replace(`/booking?venue=${id}`, { scroll: false });
  };

  const priority = cfg ? isPriorityTimeFor(cfg, time) : isPriorityTime(time);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    setErrorMsg(null);

    if (venue.disabled) {
      setErrorMsg(venue.disabledReason || 'Bookings not open for this venue yet.');
      return;
    }
    if (dateClosed) {
      setErrorMsg(dateClosed);
      return;
    }
    if (!agreed) {
      setErrorMsg(free ? 'Please accept the Terms to continue.' : 'Please accept the Terms & non-refundable reservation policy to continue.');
      return;
    }
    if (guests < 1 || guests > 20) {
      setErrorMsg('Guests must be between 1 and 20.');
      return;
    }

    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    const phone = String(fd.get('phone') || '').trim();
    const email = String(fd.get('email') || '').trim();
    const notes = String(fd.get('notes') || '').trim() || undefined;

    if (name.length < 2) {
      setErrorMsg('Please enter your full name.');
      (e.currentTarget.elements.namedItem('name') as HTMLInputElement | null)?.focus();
      return;
    }
    // Free bookings have no payment step, so the number has to be a real one.
    if (free ? !indianMobile(phone) : !phone) {
      setErrorMsg('Please enter a valid 10-digit mobile number. Your booking QR is sent there.');
      (e.currentTarget.elements.namedItem('phone') as HTMLInputElement | null)?.focus();
      return;
    }

    const payload = {
      venue: venue.apiVenue,
      customer_name: name,
      customer_phone: phone,
      customer_email: email,
      reservation_date: date,
      reservation_time: time,
      guests,
      notes,
    };
    // Funnel properties only: never the guest's name, phone or email.
    const funnel = { space: venue.label, guests, fee: payable, exclusive_time: priority, ...(free && { offer: 'new-year' }) };
    track('booking_submitted', funnel);

    try {
      setSending(true);
      const json = await apiFetch<any>('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const booking = json.data;
      const rzpCfg = json.razorpay;
      broadcastTables(['bookings']);

      if (!rzpCfg?.order_id) {
        // Free-booking path (no Razorpay): treat confirmation as the purchase.
        trackPixel('Purchase', {
          value: 0,
          currency: 'INR',
          content_name: venue.label,
          content_category: venue.apiVenue,
          num_items: guests,
        });
        track('booking_completed', { ...funnel, paid: false });
        setConfirmed({
          id: booking.id,
          booking_code: booking.booking_code,
          code_expires_at: booking.code_expires_at,
          reservation_time: booking.reservation_time,
          reservation_date: booking.reservation_date,
          venue: booking.venue,
        });
        setSending(false);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error('Could not load the payment gateway. Please retry.');

      trackPixel('InitiateCheckout', {
        value: fee,
        currency: 'INR',
        content_name: venue.label,
        content_category: venue.apiVenue,
        num_items: guests,
      });
      track('booking_checkout_opened', funnel);

      let paid = false;
      const releaseSlot = (reason: 'dismissed' | 'failed') => {
        if (paid) return;
        track(reason === 'dismissed' ? 'booking_payment_cancelled' : 'booking_payment_failed', funnel);
        broadcastTables(['bookings']);
        setErrorMsg(
          reason === 'dismissed'
            ? 'Booking cancelled. No payment was charged.'
            : 'Payment failed. Please try booking again.',
        );
        fetch(`/api/bookings/${booking.id}?order_id=${encodeURIComponent(rzpCfg.order_id)}`, {
          method: 'DELETE',
          keepalive: true,
        }).catch(() => { });
      };

      const rz = new window.Razorpay({
        key: rzpCfg.key_id,
        amount: rzpCfg.amount,
        currency: rzpCfg.currency,
        order_id: rzpCfg.order_id,
        name: 'TRESSA PAY',
        description: `${venue.label} · ${date} · ${time} · ${guests} guest${guests > 1 ? 's' : ''}`,
        prefill: { name, email, contact: phone },
        theme: { color: '#5E141E' },
        handler: async (response: any) => {
          paid = true;
          try {
            const vj = await apiFetch<any>('/api/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                booking_id: booking.id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            broadcastTables(['bookings']);
            trackPixel('Purchase', {
              value: fee,
              currency: 'INR',
              content_name: venue.label,
              content_category: venue.apiVenue,
              num_items: guests,
              order_id: response.razorpay_order_id,
            });
            track('booking_completed', { ...funnel, paid: true });
            setConfirmed({
              id: vj.data.id,
              booking_code: vj.data.booking_code,
              code_expires_at: vj.data.code_expires_at,
              reservation_time: vj.data.reservation_time,
              reservation_date: vj.data.reservation_date,
              venue: vj.data.venue,
            });
          } catch (err: any) {
            track('booking_error', { ...funnel, stage: 'verify', message: err?.message });
            setErrorMsg(err?.message || 'Payment verification failed.');
          } finally {
            setSending(false);
          }
        },
        modal: { ondismiss: () => { setSending(false); releaseSlot('dismissed'); } },
      });
      rz.on('payment.failed', () => { setSending(false); releaseSlot('failed'); });
      rz.open();
    } catch (err: any) {
      track('booking_error', { ...funnel, stage: 'create', message: err?.message });
      setErrorMsg(err?.message || 'Something went wrong.');
      setSending(false);
    }
  };

  const confirmedPriority = cfg
    ? isPriorityTimeFor(cfg, confirmed?.reservation_time?.slice(0, 5))
    : isPriorityTime(confirmed?.reservation_time?.slice(0, 5));

  const confirmedIsSuite = confirmed?.venue === 'suite';
  const confirmedGrace = cfg?.code_grace_min ?? BOOKING_CODE_GRACE_MIN;
  // Use the canonical code_expires_at returned by the API — derived in UTC,
  // immune to local-timezone date parsing surprises.
  const confirmedWindow = !confirmedIsSuite
    ? codeWindowFromExpiry(confirmed?.code_expires_at ?? null, confirmedGrace)
    : { validFrom: null, validUntil: null };

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!confirmed || confirmedIsSuite || !confirmedWindow.validFrom) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [confirmed, confirmedIsSuite, confirmedWindow.validFrom]);

  const confirmedNotYetActive =
    !confirmedIsSuite &&
    confirmedWindow.validFrom != null &&
    nowMs < confirmedWindow.validFrom.getTime();
  const confirmedExpired =
    !confirmedIsSuite &&
    confirmedWindow.validUntil != null &&
    nowMs >= confirmedWindow.validUntil.getTime();
  const confirmedActive = !confirmedIsSuite && !confirmedNotYetActive && !confirmedExpired;

  return (
    <main className="min-h-screen bg-[#fdf8ea] text-ink md:h-screen md:overflow-hidden">
      <div className="md:grid md:grid-cols-2 md:h-full">
        {/* LEFT — full-bleed venue image */}
        <motion.aside
          key={venueId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5 }}
          className="relative h-[55vh] md:h-full w-full overflow-hidden bg-black"
        >
          <VenueSlides slides={festive && phone ? [venue.hero, ...CHRISTMAS_SLIDES] : [venue.hero]} />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/40" />

          <Link
            href="/"
            className="absolute top-5 left-5 md:top-8 md:left-8 z-10 flex items-center gap-1.5 text-[10px] md:text-[11px] tracking-[0.25em] uppercase text-cream/80 hover:text-gold transition-colors"
          >
            <ArrowLeft size={14} /> Back
          </Link>

          <div className="absolute top-5 right-5 md:top-8 md:right-8 z-10 font-serif tracking-[0.3em] md:tracking-[0.4em] text-cream text-sm md:text-lg">
            TRESSA · BOOK
          </div>

          <div className="absolute bottom-0 left-0 right-0 p-6 md:p-10 text-cream">
            <p className="text-[10px] tracking-[0.5em] uppercase text-cream/70 mb-2">Priority Booking</p>
            <h1 className="font-serif text-3xl md:text-5xl font-light leading-tight">{venue.label}</h1>
            <p className="text-[11px] md:text-xs tracking-[0.2em] uppercase mt-1.5 text-cream/80">
              {venue.tag}{venue.disabled ? ' · Temporarily Closed' : ''}
            </p>

            <div className="mt-5 flex flex-wrap gap-2 md:gap-3 max-w-md">
              <Badge dark icon={<BadgePercent size={14} />} title={`${discount}% OFF total bill`} />
              <Badge
                dark
                icon={<ShieldCheck size={14} />}
                title={free ? <><Price was={NEW_YEAR_OFFER.crossedOutPrice} now={payable} /> booking charge</> : `₹${fee} booking charge only`}
              />
            </div>
          </div>
        </motion.aside>

        {/* RIGHT — form column */}
        <section className="md:h-full md:overflow-y-auto px-5 md:px-12 py-8 md:py-12">
          <div className="max-w-3xl mx-auto">
            {free ? (
              <p className="mb-3 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 bg-gold px-3 py-1.5 text-[10px] md:text-[11px] font-semibold tracking-[0.2em] uppercase text-maroon">
                {NEW_YEAR_OFFER.name}
                <span className="font-normal tracking-[0.12em]">till {NEW_YEAR_OFFER.lastDay}</span>
              </p>
            ) : (
              <p className="text-[10px] tracking-[0.5em] uppercase text-maroon mb-2">Reserve your time</p>
            )}
            <h2 className=" text-xl md:text-3xl font-light text-ink">
              {free ? (
                <>Book your table for <Price was={NEW_YEAR_OFFER.crossedOutPrice} now={payable} />, <span className="font-extrabold">{discount}% </span> OFF total bill.</>
              ) : (
                <>One step.  <span className="font-extrabold">₹{fee}</span> booking charge, <span className="font-extrabold">{discount}% </span> OFF total bill.</>
              )}
            </h2>
            <p className="mt-2 text-sm text-muted">
              A Tressa-exclusive discount benefit beyond Zomato &amp; Swiggy.
              {priorityWindows.length > 0 && (
                <span className="block mt-1 text-[11px]">
                  <span className="font-extrabold">{discount}% </span>off applies only for bookings in {priorityWindows.map((w) => w.label).join(' or ')}.
                </span>
              )}
              <span className="block mt-1 text-[11px] text-maroon">
                {free ? (
                  <>No payment needed. Just your name and phone number to book.</>
                ) : (
                  <><span className="font-extrabold">₹{fee}</span> is the booking charge only. It is redeemed against your total billing at the venue.</>
                )}
              </span>
            </p>

            <div className="flex flex-wrap gap-2 my-6">
              {venues.map((v) => (
                <button
                  key={v.id}
                  onClick={() => selectVenue(v.id)}
                  disabled={v.disabled}
                  title={v.disabled ? v.disabledReason : undefined}
                  className={`px-3 py-2 text-[10px] md:text-[11px] tracking-[0.25em] uppercase border transition-all ${v.disabled
                      ? 'bg-white/40 border-maroon/10 text-muted/60 cursor-not-allowed'
                      : venueId === v.id
                        ? 'bg-maroon text-cream border-maroon'
                        : 'bg-white border-maroon/20 text-maroon hover:border-gold hover:text-gold'
                    }`}
                >
                  {v.label}
                  {v.disabled && <span className="ml-2 text-[8px] opacity-70">closed</span>}
                </button>
              ))}
              {/* Not a table space: goes to the suites page */}
              <Link
                href="/suites"
                className="px-3 py-2 text-[10px] md:text-[11px] tracking-[0.25em] uppercase border transition-all bg-white border-maroon/20 text-maroon hover:border-gold hover:text-gold"
              >
                Suites
              </Link>
            </div>

            <AnimatePresence mode="wait">
              {confirmed ? (
                <motion.div
                  key="confirmed"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="bg-white border border-maroon/15 p-6 md:p-8 text-center"
                >
                  <div className="w-14 h-14 mx-auto rounded-full border-2 border-gold flex items-center justify-center text-gold text-2xl">✓</div>
                  <h3 className="font-serif text-2xl md:text-3xl mt-5 font-light text-maroon">Confirmed</h3>
                  <p className="text-[10px] tracking-[0.3em] uppercase text-gold mt-2">
                    BKG-{confirmed.id.slice(0, 8).toUpperCase()}
                  </p>

                  <div className="mt-6 bg-cream/40 border border-maroon/10 p-4">
                    {confirmedExpired ? (
                      <div className="bg-red-50 border border-red-200 px-4 py-5 text-red-700 text-sm">
                        This QR has expired. It was valid for {BOOKING_CODE_GRACE_MIN} minutes from your booking time.
                      </div>
                    ) : confirmedNotYetActive && confirmedWindow.validFrom ? (
                      <div className="bg-white border border-gold/40 px-4 py-5 text-maroon text-sm">
                        <p className="text-[10px] tracking-[0.3em] uppercase text-maroon/80 mb-1">QR activates at</p>
                        <p className="font-serif text-xl">
                          {confirmedWindow.validFrom.toLocaleString('en-IN', {
                            day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
                            timeZone: 'Asia/Kolkata',
                          })}
                        </p>
                        <p className="mt-1 text-[11px] text-muted">
                          Valid for {BOOKING_CODE_GRACE_MIN} minutes from that time.
                        </p>
                      </div>
                    ) : (confirmedIsSuite || confirmedActive) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={`/api/qr/${encodeURIComponent(confirmed.booking_code)}?size=320`}
                        alt={`QR for ${confirmed.booking_code}`}
                        width={240}
                        height={240}
                        className="mx-auto block w-[220px] h-[220px]"
                      />
                    ) : null}
                    {(confirmedIsSuite || confirmedActive) ? (
                      <p className="mt-3 font-mono text-xl tracking-[0.25em] text-maroon">
                        {confirmed.booking_code}
                      </p>
                    ) : (
                      <p className="mt-3 font-mono text-xl tracking-[0.25em] text-muted/40 line-through select-none">
                        {'•'.repeat(confirmed.booking_code.length)}
                      </p>
                    )}
                    {confirmedPriority ? (
                      <p className="mt-2 text-[11px] text-muted">
                        Show this QR / code at the venue for{' '}
                        <strong className="text-maroon">{discount}% OFF</strong> the total bill.
                      </p>
                    ) : (
                      <p className="mt-2 text-[11px] text-muted">
                        Your Premium slot is reserved. The {discount}% bill discount is not applicable for this time.
                      </p>
                    )}
                    {confirmedWindow.validFrom && confirmedWindow.validUntil && (
                      <p
                        className={`mt-1 text-[10px] tracking-[0.25em] uppercase ${
                          confirmedExpired ? 'text-red-600' : 'text-muted'
                        }`}
                      >
                        {confirmedExpired ? 'Expired at ' : 'Valid '}
                        {confirmedWindow.validFrom.toLocaleString('en-IN', {
                          day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
                          timeZone: 'Asia/Kolkata',
                        })}
                        {' to '}
                        {confirmedWindow.validUntil.toLocaleString('en-IN', {
                          hour: 'numeric', minute: '2-digit', hour12: true,
                          timeZone: 'Asia/Kolkata',
                        })}
                      </p>
                    )}
                  </div>

                  <p className="mt-5 text-xs text-muted">An SMS with the QR + PDF slip link has been sent to your phone.</p>

                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <a
                      href={`/api/booking-pdf/${encodeURIComponent(confirmed.booking_code)}`}
                      target="_blank"
                      rel="noopener"
                      className="px-5 py-2.5 text-[11px] tracking-[0.25em] uppercase bg-gold text-maroon hover:bg-maroon hover:text-cream transition-colors"
                    >
                      Download Slip (PDF)
                    </a>
                    <a
                      href={`/booking/qr/${encodeURIComponent(confirmed.booking_code)}`}
                      target="_blank"
                      rel="noopener"
                      className="px-5 py-2.5 text-[11px] tracking-[0.25em] uppercase border border-maroon text-maroon hover:bg-maroon hover:text-cream transition-colors"
                    >
                      Open QR Page
                    </a>
                    <button
                      onClick={() => { setConfirmed(null); setAgreed(false); }}
                      className="px-5 py-2.5 text-[11px] tracking-[0.25em] uppercase bg-maroon text-cream"
                    >
                      New Booking
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="form"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  onSubmit={submit}
                  className="bg-white border border-maroon/15 p-5 md:p-8 space-y-5"
                >
                  {venue.disabled && (
                    <p className="text-[11px] text-maroon bg-gold/10 border border-gold/40 px-3 py-2">
                      {venue.disabledReason || 'Bookings are not open for this venue right now.'}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Date" icon={<CalendarDays size={13} />}>
                      <input
                        type="date"
                        required
                        value={date}
                        min={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => setDate(e.target.value)}
                        className="w-full bg-transparent border-b border-maroon/20 text-ink text-sm py-2 focus:outline-none focus:border-gold transition-colors"
                      />
                    </Field>
                    <Field label="Guest Count" icon={<Users size={13} />}>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        placeholder="e.g. 2"
                        value={guests === 0 ? '' : String(guests)}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                          setGuests(digits === '' ? 0 : Math.min(20, parseInt(digits, 10)));
                        }}
                        onBlur={() => { if (!guests || guests < 1) setGuests(1); }}
                        className="w-full bg-transparent border-b border-maroon/20 text-ink text-sm py-2 focus:outline-none focus:border-gold transition-colors"
                      />
                    </Field>
                  </div>

                  {dateClosed && (
                    <p role="alert" className="text-[12px] leading-relaxed text-red-700 bg-red-50 border border-red-200 px-3 py-2">
                      {dateClosed}
                    </p>
                  )}

                  <div>
                    <label className="text-[9px] tracking-[0.3em] uppercase text-maroon mb-2 flex items-center gap-1.5">
                      <Clock size={13} /> Slot type
                    </label>
                    <div className="grid grid-cols-2 gap-2 mb-4">
                      <button
                        type="button"
                        onClick={() => switchSlotType('exclusive')}
                        disabled={exclusiveTimes.length === 0}
                        className={`px-3 py-2.5 text-[10px] tracking-[0.25em] uppercase border transition-all ${slotType === 'exclusive'
                            ? 'bg-maroon text-cream border-maroon'
                            : 'bg-white border-maroon/20 text-maroon hover:border-gold hover:text-gold'
                          } disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        Exclusive · {discount}% OFF
                      </button>
                      <button
                        type="button"
                        onClick={() => switchSlotType('premium')}
                        disabled={premiumTimes.length === 0}
                        className={`px-3 py-2.5 text-[10px] tracking-[0.25em] uppercase border transition-all ${slotType === 'premium'
                            ? 'bg-maroon text-cream border-maroon'
                            : 'bg-white border-maroon/20 text-maroon hover:border-gold hover:text-gold'
                          } disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        Premium
                      </button>
                    </div>
                    <Field label={`Time · ${cfg?.step_min ?? 15}-min slots`} icon={<Clock size={13} />}>
                      <TimeDropdown
                        options={slotType === 'exclusive' ? exclusiveTimes : premiumTimes}
                        value={time}
                        onChange={setTime}
                      />
                    </Field>
                  </div>

                  <div
                    className={`px-3 py-2 text-[11px] border ${priority
                        ? 'bg-gold/10 border-gold/40 text-maroon'
                        : 'bg-cream/40 border-maroon/15 text-muted'
                      }`}
                  >
                    {priority ? (
                      <>
                        <strong className="text-maroon">Exclusive slot.</strong> Get{' '}
                        <strong>{discount}% OFF</strong> on the total bill
                        via Tressa Pay.
                      </>
                    ) : (
                      <>
                        <strong className="text-maroon">Premium slot.</strong> Your reservation is held, but the {discount}% discount
                        {priorityWindows.length > 0
                          ? ` applies only during ${priorityWindows.map((w) => w.label).join(' or ')} (Exclusive).`
                          : ' is not active right now.'}
                      </>
                    )}
                  </div>

                  <TextInput label="Full Name" name="name" required autoComplete="name" minLength={2} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <TextInput label="Phone" name="phone" type="tel" inputMode="tel" required autoComplete="tel" placeholder={free ? '10-digit mobile number' : undefined} />
                    <TextInput label="Email (optional)" name="email" type="email" autoComplete="email" />
                  </div>

                  {free && (
                    <dl className="border border-gold/50 bg-gold/5 px-4 py-3 text-[12px] text-ink">
                      <div className="flex justify-between py-1">
                        <dt>Booking charge</dt>
                        <dd className="text-muted line-through">₹{NEW_YEAR_OFFER.crossedOutPrice}</dd>
                      </div>
                      <div className="flex justify-between py-1 text-green-700">
                        <dt>{NEW_YEAR_OFFER.name}</dt>
                        <dd>-₹{NEW_YEAR_OFFER.crossedOutPrice}</dd>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between border-t border-dashed border-maroon/20 pt-2.5 text-maroon">
                        <dt className="font-medium">You pay now</dt>
                        <dd className="text-xl font-bold">₹{payable}</dd>
                      </div>
                    </dl>
                  )}

                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreed}
                      onChange={(e) => setAgreed(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-maroon flex-shrink-0 cursor-pointer"
                    />
                    <span className="text-[11px] text-muted leading-relaxed">
                      I agree to TRESSA World&apos;s{' '}
                      <a href="/terms" target="_blank" rel="noopener" className="text-maroon underline hover:text-gold">
                        Terms &amp; Refund Policy
                      </a>{' '}
                      {free
                        ? <>and understand the booking charge is waived under the {NEW_YEAR_OFFER.name}, so there is no booking amount to redeem on the bill.</>
                        : <>and acknowledge the ₹{fee} booking charge is redeemed on the total billing at the venue, and is non-refundable if the slot is not used.</>}{' '}
                      Sky bookings additionally have a cover charge that is billed with your menu at the venue.
                    </span>
                  </label>

                  {errorMsg && (
                    <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 px-3 py-2">
                      {errorMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={sending || !agreed || venue.disabled || !!dateClosed}
                    className="w-full relative overflow-hidden py-4 text-[11px] tracking-[0.3em] uppercase bg-maroon text-cream font-medium group disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <span className="absolute inset-0 bg-gold translate-y-full group-hover:translate-y-0 transition-transform duration-500" />
                    <span className="relative group-hover:text-maroon transition-colors flex items-center justify-center gap-2">
                      {sending && <Loader2 className="animate-spin" size={14} />}
                      {sending
                        ? 'Processing…'
                        : free
                          ? <>Confirm booking for <Price was={NEW_YEAR_OFFER.crossedOutPrice} now={payable} /></>
                          : `Pay ₹${fee} Booking Charge & Confirm`}
                    </span>
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </section>
      </div>
    </main>
  );
}

// True below the md breakpoint, where the photo sits on top of the form
// instead of filling the left half. False until mounted (server render).
function usePhoneLayout() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return phone;
}

// The left panel's photo. With more than one slide it crossfades to the next
// every few seconds, looping. Remounts per venue (the aside is keyed by venue),
// so it always starts on the venue's own photo.
function VenueSlides({ slides }: { slides: { src: string; alt: string }[] }) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (slides.length < 2) return;
    const t = setInterval(() => setActive((i) => (i + 1) % slides.length), 5000);
    return () => clearInterval(t);
  }, [slides.length]);

  return (
    <>
      {slides.map((s, i) => (
        <Image
          key={s.src}
          src={s.src}
          alt={i === active ? s.alt : ''}
          aria-hidden={i !== active}
          fill
          priority={i === 0}
          quality={92}
          sizes="(max-width: 768px) 100vw, 50vw"
          className={`object-cover transition-opacity duration-[1200ms] ease-in-out ${i === active ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}
    </>
  );
}

function Field({ label, icon, children }: { label: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[9px] tracking-[0.3em] uppercase text-maroon mb-2 flex items-center gap-1.5">
        {icon} {label}
      </label>
      {children}
    </div>
  );
}

function TextInput({ label, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <div>
      <label htmlFor={rest.name} className="block text-[9px] tracking-[0.3em] uppercase text-maroon mb-2">
        {label}
        {rest.required && <span aria-hidden className="text-red-600"> *</span>}
      </label>
      <input
        id={rest.name}
        {...rest}
        className="w-full bg-transparent border-b border-maroon/20 text-ink text-sm py-2 focus:outline-none focus:border-gold transition-colors"
      />
    </div>
  );
}

function TimeDropdown({
  options,
  value,
  onChange,
}: {
  options: { value: string; label: string; priority: boolean }[];
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full bg-transparent border-b border-maroon/20 text-ink text-[13px] py-2 flex items-center justify-between focus:outline-none focus:border-gold transition-colors"
      >
        <span>{current?.label ?? 'Select time'}</span>
        <ChevronDown size={14} className={`text-maroon/60 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute top-full left-0 right-0 mt-1 z-30 max-h-60 overflow-y-auto bg-white border border-maroon/15 shadow-[0_10px_30px_rgba(0,0,0,0.12)]"
        >
          {options.map((t) => {
            const active = t.value === value;
            return (
              <li
                key={t.value}
                role="option"
                aria-selected={active}
                onClick={() => { onChange(t.value); setOpen(false); }}
                className={`px-3 py-2 text-[13px] cursor-pointer transition-colors ${active
                    ? 'bg-maroon text-cream'
                    : 'text-ink hover:bg-cream/60'
                  }`}
              >
                {t.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// The old price crossed out next to the new one. Screen readers get it in words.
function Price({ was, now }: { was: number; now: number }) {
  return (
    <span className="whitespace-nowrap">
      <span className="sr-only">₹{now}, crossed-out price ₹{was}</span>
      <s aria-hidden className="font-normal opacity-60">₹{was}</s>{' '}
      <span aria-hidden className="font-extrabold">₹{now}</span>
    </span>
  );
}

function Badge({ icon, title, dark }: { icon: React.ReactNode; title: React.ReactNode; dark?: boolean }) {
  return (
    <div
      className={`flex items-center gap-2 px-3 py-2 border text-[10px] tracking-[0.15em] uppercase ${dark
          ? 'border-gold/60 bg-black/30 text-cream backdrop-blur-sm'
          : 'border-gold/40 bg-gold/5 text-maroon'
        }`}
    >
      <span className="text-gold">{icon}</span>
      <span className="truncate">{title}</span>
    </div>
  );
}
