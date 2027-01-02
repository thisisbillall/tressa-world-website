'use client';
import { motion, useAnimationFrame, useInView, useReducedMotion } from 'framer-motion';
import { Heart, Star } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { GOOGLE_RATING, TESTIMONIALS, type Testimonial } from '@/lib/testimonials';

// The cards sit on a large wheel whose centre is far below the section, so only
// the top of it shows, as a gentle arch. The radius leaves about 20px between the
// lower corners of neighbouring cards; change it together with SLOTS.
const SLOTS = 30;
const STEP_DEG = 360 / SLOTS;
const RADIUS = 1560;
const SPEED = 42; // px per second along the curve
const SHINE_EVERY = 1.5; // seconds; longer than the cutleryShine animation
const DEG_PER_SECOND = (SPEED / RADIUS) * (180 / Math.PI);

// The card is a fixed size so the notched outline can be one SVG path, shared
// by the glass (clip-path) and its border (stroke).
const CARD_W = 280;
const CARD_H = 288;
const NOTCH_X = 200;
const CARD_PATH =
  'M32 0H156C176 0 178 24 200 24C222 24 224 0 244 0H248A32 32 0 0 1 280 32V256A32 32 0 0 1 248 288H32A32 32 0 0 1 0 256V32A32 32 0 0 1 32 0Z';

const EASE: [number, number, number, number] = [0.25, 0.46, 0.45, 0.94];

export default function Testimonials({ items = TESTIMONIALS }: { items?: Testimonial[] }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLLIElement | null)[]>([]);
  const angle = useRef(0);
  const shine = useRef({ card: -1, wait: 0 });
  const speed = useRef(1);
  const paused = useRef(false);
  const inView = useInView(rowRef, { margin: '100px' });
  const shown = useInView(rowRef, { once: true, amount: 0.2 });
  const reduceMotion = useReducedMotion();

  // Fewer than 30 reviews repeat until the wheel is full.
  const cards = items.length ? Array.from({ length: SLOTS }, (_, i) => items[i % items.length]) : [];

  // Written straight to the DOM: no React render per frame.
  useAnimationFrame((_, delta) => {
    if (reduceMotion || !inView) return;
    const dt = Math.min(delta, 50) / 1000; // no jump after a background tab
    // Ease in and out of the hover pause instead of stopping dead.
    speed.current += ((paused.current ? 0 : 1) - speed.current) * Math.min(1, dt * 5);
    angle.current = (angle.current + dt * speed.current * DEG_PER_SECOND) % 360;
    // Only cards on screen are drawn; the rest of the wheel costs nothing.
    const half = window.innerWidth / 2;
    const limit = Math.asin(Math.min(1, (half + CARD_W) / RADIUS)) * (180 / Math.PI);
    // A card turns gold and fades between these distances from the centre.
    // Both scale with the screen: a phone only has room for one card, so there it
    // has to start while most of the card is still in view.
    const fadeFrom = half - Math.min(320, half * 0.6);
    const fadeTo = half + Math.min(180, half * 0.3);
    cardRefs.current.forEach((el, i) => {
      if (!el) return;
      let deg = i * STEP_DEG - angle.current;
      if (deg < -180) deg += 360;
      else if (deg > 180) deg -= 360;
      const visibility = Math.abs(deg) <= limit ? 'visible' : 'hidden';
      if (el.style.visibility !== visibility) el.style.visibility = visibility;
      if (visibility === 'hidden') return;
      el.style.transform = `rotate(${deg}deg)`;
      const x = RADIUS * Math.sin((deg * Math.PI) / 180);
      const t = Math.min(1, Math.max(0, (Math.abs(x) - fadeFrom) / (fadeTo - fadeFrom)));
      const edge = (t * t * (3 - 2 * t)).toFixed(2); // small steps, so the gold repaints only a few times a second
      if (el.style.getPropertyValue('--edge') !== edge) el.style.setProperty('--edge', edge);
      const side = x < 0 ? '1' : '-1';
      if (el.style.getPropertyValue('--side') !== side) el.style.setProperty('--side', side);
    });

    // The cutlery shines on one card at a time. Running it on every card at once
    // halves the frame rate.
    const s = shine.current;
    s.wait -= dt;
    if (s.wait > 0) return;
    s.wait = SHINE_EVERY;
    cardRefs.current[s.card]?.classList.remove('is-shining');
    const clear = (i: number) => {
      const el = cardRefs.current[i];
      return !!el && el.style.visibility === 'visible' && Number(el.style.getPropertyValue('--edge')) < 0.3;
    };
    for (let k = 1; k <= SLOTS; k++) {
      const next = (s.card + k + SLOTS) % SLOTS;
      if (!clear(next)) continue;
      // The only card in view rests for a turn instead of shining nonstop.
      if (next === s.card) s.card = -1;
      else {
        s.card = next;
        cardRefs.current[next]?.classList.add('is-shining');
      }
      break;
    }
  });

  if (!items.length) return null;

  return (
    <section
      id="testimonials"
      aria-labelledby="testimonials-title"
      className="relative overflow-clip text-cream py-20 md:py-32"
      style={{
        background:
          'radial-gradient(55% 50% at 50% 52%, rgba(122,34,48,0.55) 0%, transparent 70%),' +
          'radial-gradient(45% 45% at 88% 100%, rgba(184,135,29,0.20) 0%, transparent 70%),' +
          'radial-gradient(45% 45% at 8% 0%, rgba(94,20,30,0.60) 0%, transparent 70%),' +
          'linear-gradient(180deg, #1a0f0c 0%, #24130f 50%, #1a0f0c 100%)'
      }}
    >
      <div className="absolute inset-0 grain pointer-events-none" aria-hidden />
      <div className="testimonial-orb left-[12%] top-[18%] w-56 h-56" aria-hidden />
      <div className="testimonial-orb right-[10%] top-[48%] w-72 h-72 [animation-delay:-5s]" aria-hidden />
      <div className="testimonial-orb left-[36%] bottom-[4%] w-48 h-48 [animation-delay:-9s]" aria-hidden />

      <div className="relative">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 1 }}
          className="text-center px-6 mb-16 md:mb-24"
        >
          <p className="text-[10px] sm:text-[11px] tracking-[0.4em] sm:tracking-[0.5em] uppercase text-gold mb-4">Guest Stories</p>
          <h2
            id="testimonials-title"
            className="font-serif text-3xl sm:text-4xl md:text-5xl xl:text-[42px] font-light leading-tight text-cream [text-wrap:balance]"
          >
            Voices from the World of Tressa
          </h2>
        </motion.div>

        {/* The ends of the arch run on into the section's bottom padding.
            With reduced motion this is a still, flat row that scrolls by hand, each
            review once. That is done in CSS so server and browser HTML match. */}
        <div ref={rowRef} className="h-[340px] md:h-[390px] lg:h-[430px] xl:h-[470px] motion-reduce:h-auto">
          <ul className="relative h-full motion-reduce:flex motion-reduce:gap-6 motion-reduce:overflow-x-auto motion-reduce:px-6 motion-reduce:pt-6 motion-reduce:pb-10">
            {cards.map((t, i) => (
              <li
                key={i}
                ref={(el) => {
                  cardRefs.current[i] = el;
                }}
                onPointerEnter={() => {
                  paused.current = true;
                }}
                onPointerLeave={() => {
                  paused.current = false;
                }}
                onFocus={(e) => {
                  // Keyboard only: a tapped card keeps focus and would hold the wheel still.
                  if (e.target.matches(':focus-visible')) paused.current = true;
                }}
                onBlur={() => {
                  paused.current = false;
                }}
                className={`card-edge absolute left-1/2 top-6 -ml-[140px] will-change-transform hover:z-10 motion-reduce:static motion-reduce:ml-0 motion-reduce:shrink-0 motion-reduce:!transform-none motion-reduce:!visible ${
                  i >= items.length ? 'motion-reduce:hidden' : ''
                }`}
                style={{
                  width: CARD_W,
                  height: CARD_H,
                  // Turning about the wheel's centre places and tilts the card in one go.
                  transformOrigin: `50% ${RADIUS + CARD_H / 2}px`,
                  transform: `rotate(${i * STEP_DEG}deg)`
                }}
              >
                <motion.div
                  initial={{ opacity: 0, y: 30 }}
                  animate={shown ? { opacity: 1, y: 0 } : undefined}
                  transition={{ duration: 0.9, delay: Math.min(i, SLOTS - i) * 0.12, ease: EASE }}
                  className="h-full"
                >
                  <Card t={t} />
                </motion.div>
              </li>
            ))}
          </ul>
        </div>

        {/* Sits in the hollow under the middle of the arch. */}
        {GOOGLE_RATING && (
          <div className="relative z-10 mt-4 text-center md:mt-0 lg:-mt-10 xl:-mt-16 motion-reduce:!mt-4">
            <p className="flex items-center justify-center gap-3 text-gold">
              <span className="text-2xl font-medium leading-none md:text-3xl">{GOOGLE_RATING.rating.toFixed(1)}</span>
              <span className="relative flex" role="img" aria-label={`Rated ${GOOGLE_RATING.rating} out of 5 on Google`}>
                <StarRow className="text-gold/30" />
                <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${GOOGLE_RATING.rating * 20}%` }}>
                  <StarRow className="fill-gold text-gold" />
                </span>
              </span>
            </p>
            <p className="mt-4 font-serif text-4xl leading-none text-cream md:text-5xl">
              {GOOGLE_RATING.total.toLocaleString('en-IN')}+
            </p>
            <p className="mt-3 text-[10px] uppercase tracking-[0.4em] text-cream/70 sm:text-[11px]">Google Reviews</p>
          </div>
        )}
      </div>
    </section>
  );
}

function StarRow({ className }: { className: string }) {
  return (
    <span className="flex w-max gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={20} className={`shrink-0 ${className}`} />
      ))}
    </span>
  );
}

function Card({ t }: { t: Testimonial }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const initials = t.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <figure className="group relative h-full opacity-90 transition-[transform,opacity] duration-500 ease-out hover:scale-105 hover:opacity-100">
      {/* The glass is clipped to the notch, which would cut off its shadow too,
          so the shadow sits on its own layer. */}
      <div className="absolute inset-0 rounded-[32px] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.4)]" aria-hidden />
      <div
        className="absolute inset-0 bg-gradient-to-br from-white/[0.13] via-white/[0.07] to-gold/[0.10]"
        style={{ clipPath: `path('${CARD_PATH}')` }}
        aria-hidden
      />
      {/* Crossed spoon and knife, cut off by the card's own outline. */}
      <div className="absolute inset-0 overflow-hidden rounded-[32px]" aria-hidden>
        <div className="cutlery">
          <span className="cutlery-shine" />
          <span className="cutlery-glint" />
        </div>
      </div>
      <svg
        className="absolute inset-0 overflow-visible text-white/15 transition-colors duration-500 group-hover:text-gold/50"
        width={CARD_W}
        height={CARD_H}
        fill="none"
        aria-hidden
      >
        <path d={CARD_PATH} stroke="currentColor" />
      </svg>
      <span
        className="absolute -top-4 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border border-white/10 bg-white/10 text-gold"
        style={{ left: NOTCH_X }}
        aria-hidden
      >
        <Heart size={14} fill="currentColor" />
      </span>

      <div className="relative flex h-full flex-col p-6">
        <figcaption className="flex items-center gap-3">
          {t.avatar && !photoFailed ? (
            <Image
              src={t.avatar}
              alt=""
              width={44}
              height={44}
              onError={() => setPhotoFailed(true)}
              className="h-11 w-11 shrink-0 rounded-full object-cover"
            />
          ) : (
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-light to-gold-dark text-[13px] font-medium text-maroon-dark"
              aria-hidden
            >
              {initials}
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate font-serif text-[17px] leading-tight text-cream">{t.name}</span>
            <span className="mt-1 block truncate text-[11px] font-light text-cream/65">{t.role}</span>
          </span>
        </figcaption>

        <blockquote className="mt-4 line-clamp-5 text-[13px] font-light leading-[1.6] text-cream/90">{t.quote}</blockquote>

        <div className="mt-auto flex">
          <span
            role="img"
            aria-label={`Rated ${t.rating} out of 5`}
            className="flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1.5"
          >
            <span className="mr-0.5 text-xs font-medium leading-none text-gold">{t.rating.toFixed(1)}</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} size={12} className={n <= t.rating ? 'fill-gold text-gold' : 'text-gold/30'} />
            ))}
          </span>
        </div>
      </div>

      {/* Gold that spreads in from the card's outer side as it enters or leaves. */}
      <div className="absolute inset-0 pointer-events-none" style={{ clipPath: `path('${CARD_PATH}')` }} aria-hidden>
        <div className="card-gold" />
      </div>

      {t.url && (
        <a
          href={t.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Read ${t.name}'s review on Google`}
          className="absolute inset-0 rounded-[32px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
        />
      )}
    </figure>
  );
}
