'use client';
import Image from 'next/image';
import Link from 'next/link';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { Great_Vibes } from 'next/font/google';
import { ArrowUpRight, BedDouble, MapPin, UtensilsCrossed } from 'lucide-react';
import { type CSSProperties, type ReactNode } from 'react';
import { track } from '@/lib/analytics';
import { SITE } from '@/lib/seo';

// CHRISTMAS THEME: /offer. See app/offer/page.tsx for how to take it down.
//
// One screen, never scrolls (height follows the visible screen via 100dvh).
// Phones and tablets: logo, a sideways-drifting strip of photos that takes the
// spare height, then the greeting and the two booking cards at the bottom.
// Laptops and up (lg): greeting and cards on the left, three tilted columns of
// photos drifting up and down on the right.

const script = Great_Vibes({ weight: '400', subsets: ['latin'], display: 'swap' });

type Photo = { src: string; alt: string };

const PHOTOS: Photo[] = [
  { src: '/images/christmas/offer/santa.webp', alt: 'Santa playing the saxophone in the TRESSA lobby' },
  { src: '/images/christmas/offer/t-wall.webp', alt: 'The TRESSA T wall dressed with Christmas lights, stars and presents' },
  { src: '/images/christmas/offer/feast.webp', alt: 'A festive table at TRESSA with cocktails, wine and Christmas dishes' },
  { src: '/images/christmas/offer/t-wall-lit.webp', alt: 'Presents and glowing stars around the TRESSA T wall' },
  { src: '/images/christmas/offer/entrance.webp', alt: 'The TRESSA entrance lit up for Christmas' }
];

// Photo order per column / strip. The two T wall shots (1 and 3) never sit
// next to each other, so the drift always shows something different.
const COLUMNS = [
  [0, 1, 2, 4, 3],
  [2, 4, 1, 0, 3],
  [4, 3, 0, 2, 1]
];
const STRIP = [0, 2, 1, 4, 3];

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export default function OfferClient() {
  const reduce = !!useReducedMotion();

  const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } }
  };
  const item: Variants = {
    hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 18 },
    show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: EASE } }
  };

  return (
    <main
      className="relative isolate h-screen overflow-hidden bg-[#2a0a10] text-cream"
      style={{ height: '100dvh' } as CSSProperties}
    >
      <Backdrop />
      <Garland />

      <div className="relative z-10 flex h-full flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
        {/* ── Left / bottom: greeting and the two ways to book ── */}
        <section className="order-2 flex flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-10 lg:order-1 lg:h-full lg:justify-center lg:px-12 lg:pb-0 lg:pt-16 xl:px-20">
          <motion.div variants={container} initial="hidden" animate="show" className="max-w-xl">
            <motion.p
              variants={item}
              aria-hidden
              className={`${script.className} text-gold leading-[1.05] text-[44px] sm:text-[56px] lg:text-[clamp(3.2rem,8vh,5.4rem)] drop-shadow-[0_4px_24px_rgba(227,171,50,0.35)] [@media(max-height:560px)]:hidden`}
            >
              Merry Christmas
            </motion.p>

            <motion.h1
              variants={item}
              className="mt-1 font-serif font-light leading-[1.12] text-[26px] sm:text-[34px] lg:mt-3 lg:text-[clamp(2rem,5vh,3.4rem)]"
            >
              The whole of TRESSA,
              <br />
              <span className="text-gold-light">dressed in lights.</span>
            </motion.h1>

            <motion.p
              variants={item}
              className="mt-3 max-w-md text-[13.5px] leading-relaxed text-cream/70 sm:text-[15px] lg:mt-5 lg:text-[clamp(0.9rem,1.9vh,1.05rem)] [@media(max-height:720px)_and_(max-width:1023px)]:hidden [@media(min-width:1024px)_and_(max-height:780px)]:hidden"
            >
              Gather for a festive dinner with the people you love, or stay the night in our Aura Suites.
              Book this season and unlock our best festive offers.
            </motion.p>

            {/* The two festive offers, cut like tickets */}
            <motion.div variants={item} className="mt-4 lg:mt-6 lg:max-w-md">
              <div className="grid grid-cols-2 gap-3">
                <OfferTicket value="10% OFF" label="Your entire bill when you book a table" />
                <OfferTicket value="1 + 1" label="Buy one, get one on selected whisky" />
              </div>
              <p className="mt-2 text-[10px] tracking-[0.08em] text-cream/45">
                Table offer on Exclusive booking slots. T&amp;C apply.
              </p>
            </motion.div>

            <motion.div
              variants={item}
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:mt-5 lg:max-w-md lg:grid-cols-1 lg:gap-3.5"
            >
              <BookingCard
                href="/booking"
                kicker="Festive dining"
                title="Book a Table"
                icon={<UtensilsCrossed size={20} strokeWidth={1.6} />}
                reduce={reduce}
              />
              <BookingCard
                href="/suites"
                kicker="Christmas stays"
                title="Book a Suite"
                icon={<BedDouble size={20} strokeWidth={1.6} />}
                reduce={reduce}
              />
            </motion.div>

            <motion.p
              variants={item}
              className="mt-7 hidden items-center gap-2 text-[11px] uppercase tracking-[0.28em] text-cream/45 lg:flex [@media(max-height:700px)]:hidden"
            >
              <MapPin size={13} strokeWidth={1.6} aria-hidden className="text-gold/70" />
              {SITE.business.neighborhood}, {SITE.business.city}
            </motion.p>
          </motion.div>
        </section>

        {/* ── Right / top: the photos ── */}
        <div className="order-1 flex min-h-0 flex-1 flex-col lg:order-2 lg:h-full">
          <TopBar />
          <motion.div
            initial={{ opacity: 0, scale: reduce ? 1 : 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.2, ease: EASE, delay: 0.1 }}
            className="relative min-h-0 flex-1 [@media(max-height:560px)_and_(max-width:1023px)]:hidden"
          >
            <PhotoStrip reduce={reduce} />
            <PhotoColumns reduce={reduce} />
          </motion.div>
        </div>
      </div>
    </main>
  );
}

/* ───────────────────────── Background ───────────────────────── */

function Backdrop() {
  return (
    <div aria-hidden className="grain pointer-events-none absolute inset-0 -z-10">
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 55% 45% at 16% 62%, rgba(227,171,50,0.16), transparent 70%), radial-gradient(ellipse 45% 40% at 90% 8%, rgba(240,198,96,0.10), transparent 70%), linear-gradient(140deg, #3d0e16 0%, #5E141E 48%, #2a0a10 100%)'
        }}
      />
    </div>
  );
}

/* ───────────────────────── String of lights ───────────────────────── */

// A wire sagging in swags across the top edge with glowing bulbs hanging off
// it. Fewer, tighter swags on phones; more across a wide screen.
function Garland() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-20">
      <Swags swags={3} bulbs={5} sag={16} className="lg:hidden" />
      <Swags swags={5} bulbs={6} sag={22} className="hidden lg:block" />
    </div>
  );
}

const BULB_COLORS = ['#f0c660', '#c8283a', '#fff4d6'];

function Swags({ swags, bulbs, sag, className }: { swags: number; bulbs: number; sag: number; className: string }) {
  const top = 2;
  const h = top + sag + 4;
  const d =
    `M0 ${top} ` +
    Array.from({ length: swags }, (_, i) => `Q ${((i + 0.5) / swags) * 100} ${top + sag * 2} ${((i + 1) / swags) * 100} ${top}`).join(' ');

  const points: { x: number; y: number; k: number }[] = [];
  for (let i = 0; i < swags; i++) {
    for (let b = 1; b <= bulbs; b++) {
      const t = b / (bulbs + 1);
      points.push({ x: ((i + t) / swags) * 100, y: top + sag * 4 * t * (1 - t), k: points.length });
    }
  }

  return (
    <div className={`relative ${className}`} style={{ height: h }}>
      <svg viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <path d={d} fill="none" stroke="rgba(227,171,50,0.55)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map(({ x, y, k }) => {
        const color = BULB_COLORS[k % BULB_COLORS.length];
        return (
          <span
            key={k}
            className="absolute -translate-x-1/2 flex flex-col items-center"
            style={{ left: `${x}%`, top: y - 1 }}
          >
            <span className="block h-[3px] w-[5px] rounded-[1px] bg-gold-dark" />
            <span
              className="block h-[11px] w-[7px] motion-safe:animate-twinkle lg:h-[13px] lg:w-[8px]"
              style={{
                borderRadius: '50% 50% 48% 48% / 58% 58% 42% 42%',
                background: `radial-gradient(circle at 40% 30%, #fffaf0 0%, ${color} 55%)`,
                boxShadow: `0 0 10px 2px ${color}99`,
                animationDelay: `${-((k * 0.53) % 2.8)}s`,
                animationDuration: `${2.2 + (k % 4) * 0.4}s`
              }}
            />
          </span>
        );
      })}
    </div>
  );
}

/* ───────────────────────── Top bar ───────────────────────── */

function TopBar() {
  return (
    <header className="relative z-20 flex items-center justify-between gap-3 px-5 pt-9 sm:px-10 lg:absolute lg:inset-x-0 lg:top-0 lg:px-12 lg:pt-11 xl:px-20">
      <Link
        href="/"
        aria-label="TRESSA World home"
        className="flex items-center gap-1.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
      >
        <span className="relative h-9 w-9 shrink-0 lg:h-10 lg:w-10">
          <Image src="/brand/tressa-logo-mark.png" alt="" fill sizes="40px" className="object-contain" priority />
        </span>
        <span className="font-serif text-base tracking-[0.28em] text-cream lg:text-lg">TRESSA</span>
      </Link>

    </header>
  );
}

/* ───────────────────────── Offer tickets ───────────────────────── */

// A small coupon: notches cut into both sides (a mask, so they show the real
// background whatever is behind), a dashed tear line, the offer in gold.
const TICKET_MASK: CSSProperties = {
  WebkitMask:
    'radial-gradient(circle at 0 50%, transparent 7px, #000 7.5px) left / 51% 100% no-repeat, radial-gradient(circle at 100% 50%, transparent 7px, #000 7.5px) right / 51% 100% no-repeat',
  mask:
    'radial-gradient(circle at 0 50%, transparent 7px, #000 7.5px) left / 51% 100% no-repeat, radial-gradient(circle at 100% 50%, transparent 7px, #000 7.5px) right / 51% 100% no-repeat'
};

function OfferTicket({ value, label }: { value: string; label: string }) {
  return (
    <div
      className="relative overflow-hidden rounded-xl bg-gradient-to-br from-gold/[0.2] via-gold/[0.08] to-white/[0.03] px-4 py-2.5 ring-1 ring-inset ring-gold/45 lg:px-5 lg:py-3"
      style={TICKET_MASK}
    >
      <p className="font-serif text-[22px] leading-none text-gold-light drop-shadow-[0_2px_12px_rgba(227,171,50,0.35)] lg:text-[26px]">
        {value}
      </p>
      <span aria-hidden className="my-2 block border-t border-dashed border-gold/35" />
      <p className="text-[11px] leading-snug text-cream/80 lg:text-[12px]">{label}</p>
    </div>
  );
}

/* ───────────────────────── Booking cards ───────────────────────── */

function BookingCard({
  href,
  kicker,
  title,
  icon,
  reduce
}: {
  href: string;
  kicker: string;
  title: string;
  icon: ReactNode;
  reduce: boolean;
}) {
  // Both cards share one look: frosted glass with a thin gold edge.
  const skin =
    'bg-white/[0.08] text-cream ring-gold/50 backdrop-blur-md hover:bg-white/[0.12] hover:ring-gold/80 shadow-[0_20px_45px_-18px_rgba(0,0,0,0.6)]';

  return (
    <Link
      href={href}
      onClick={() => track('offer_cta_click', { target: href })}
      className={`group relative flex min-h-[60px] items-center gap-3.5 overflow-hidden rounded-2xl px-4 py-3 ring-1 transition-[transform,background-color,box-shadow] duration-300 ease-out hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream focus-visible:ring-offset-2 focus-visible:ring-offset-[#3d0e16] lg:min-h-[76px] lg:gap-4 lg:px-5 ${skin}`}
    >
      {/* Light sweeping across on hover */}
      {!reduce && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent opacity-0 transition-[transform,opacity] duration-700 ease-out group-hover:translate-x-[300%] group-hover:opacity-100"
        />
      )}
      <span
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full lg:h-11 lg:w-11 bg-gold/15 text-gold`}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block whitespace-nowrap text-[9.5px] uppercase tracking-[0.3em] lg:text-[10px] text-cream/60`}>
          {kicker}
        </span>
        <span className="mt-0.5 block whitespace-nowrap font-serif text-[19px] leading-tight lg:text-[22px]">{title}</span>
      </span>
      <span
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 bg-cream/10 text-cream`}
      >
        <ArrowUpRight size={17} strokeWidth={1.8} aria-hidden />
      </span>
    </Link>
  );
}

/* ───────────────────────── Photos ───────────────────────── */

function PhotoCard({ photo, eager, sizes }: { photo: Photo; eager: boolean; sizes: string }) {
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[18px] bg-black/30 ring-1 ring-gold/25 shadow-[0_24px_50px_-20px_rgba(0,0,0,0.75)] lg:rounded-[22px]">
      <Image
        src={photo.src}
        alt={photo.alt}
        fill
        sizes={sizes}
        priority={eager}
        loading={eager ? undefined : 'eager'}
        className="object-cover"
      />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-white/[0.04]" />
    </div>
  );
}

// Phones and tablets: one row of photos drifting sideways, edges faded out.
function PhotoStrip({ reduce }: { reduce: boolean }) {
  const list = [...STRIP, ...STRIP];
  return (
    <div className="absolute inset-0 overflow-hidden py-4 lg:hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
      <motion.div
        className="flex h-full w-max"
        animate={reduce ? undefined : { x: ['0%', '-50%'] }}
        transition={{ duration: 40, ease: 'linear', repeat: Infinity }}
      >
        {list.map((i, k) => (
          // Spacing is padding, not gap, so half the row is exactly one loop.
          <div key={k} className="h-full pr-3 sm:pr-4" style={{ aspectRatio: '9 / 16' } as CSSProperties}>
            <div className="h-full w-full">
              <PhotoCard photo={PHOTOS[i]} eager={k < 3} sizes="(max-width: 640px) 45vw, 30vw" />
            </div>
          </div>
        ))}
      </motion.div>
    </div>
  );
}

// Laptops and up: three columns drifting in opposite directions, the whole
// wall tilted slightly and faded out at the top and bottom.
function PhotoColumns({ reduce }: { reduce: boolean }) {
  return (
    <div className="absolute inset-0 hidden overflow-hidden lg:block [mask-image:linear-gradient(to_bottom,transparent,black_14%,black_86%,transparent)]">
      {/* Second mask fades the wall into the greeting side */}
      <div className="absolute inset-0 [mask-image:linear-gradient(to_right,transparent,black_14%)]">
        <div className="absolute -inset-y-[12%] inset-x-[4%] grid rotate-[-5deg] grid-cols-3 gap-4 xl:gap-5">
          {COLUMNS.map((col, c) => (
            <Column key={c} items={col} reverse={c === 1} duration={[62, 54, 70][c]} reduce={reduce} offset={c === 1 ? '-18%' : '0%'} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Column({
  items,
  reverse,
  duration,
  reduce,
  offset
}: {
  items: number[];
  reverse: boolean;
  duration: number;
  reduce: boolean;
  offset: string;
}) {
  const list = [...items, ...items];
  return (
    <div className="relative h-full overflow-hidden">
      <motion.div
        style={{ y: reduce ? offset : undefined }}
        animate={reduce ? undefined : { y: reverse ? ['-50%', '0%'] : ['0%', '-50%'] }}
        transition={{ duration, ease: 'linear', repeat: Infinity }}
      >
        {list.map((i, k) => (
          <div key={k} className="pb-4 xl:pb-5">
            <div className="aspect-[9/16]">
              <PhotoCard photo={PHOTOS[i]} eager={k < 2} sizes="(min-width: 1536px) 300px, 22vw" />
            </div>
          </div>
        ))}
      </motion.div>
    </div>
  );
}
