'use client';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import localFont from 'next/font/local';
import { useEffect, useState } from 'react';

// CHRISTMAS THEME: countdown to the New Year in the homepage hero, between the
// subtitle and the buttons (it takes the place of the small gold line). Counts
// to midnight on 1 January India time, so every visitor sees the same clock.
// From midnight it says "Happy New Year" instead, until the season ends on
// 6 Jan, when it hides itself and the gold line is back. To remove it for good:
// delete this file and the lines marked CHRISTMAS THEME in components/Hero.tsx.
// It needs useChristmasSeason from lib/christmas.ts.

const script = localFont({ src: '../../app/fonts/great-vibes-latin.woff2', weight: '400', display: 'swap' });

// Midnight 1 January (IST) of the year about to start.
function target(now: number): { year: number; at: number } {
  const istYear = new Date(now + 5.5 * 3600_000).getUTCFullYear();
  const thisYear = Date.parse(`${istYear}-01-01T00:00:00+05:30`);
  // Early January: the New Year has just happened, count to that one (time left 0).
  if (now - thisYear < 7 * 86_400_000) return { year: istYear, at: thisYear };
  return { year: istYear + 1, at: Date.parse(`${istYear + 1}-01-01T00:00:00+05:30`) };
}

export default function NewYearCountdown() {
  const reduce = useReducedMotion();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // Local preview only (npm run dev): /?newyear-preview starts the clock 15
    // seconds before midnight, to watch the switch to "Happy New Year".
    let shift = 0;
    if (process.env.NODE_ENV === 'development' && new URLSearchParams(window.location.search).has('newyear-preview')) {
      shift = target(Date.now()).at - 15_000 - Date.now();
    }
    // Tick on the second boundary so the seconds change in step with a real clock.
    const tick = () => {
      setNow(Date.now() + shift);
      timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);

  if (now === null) return <div className="my-7 h-[86px] sm:h-[98px] [@media(max-height:760px)]:my-4 [@media(max-height:760px)]:h-[70px]" aria-hidden />;

  const { year, at } = target(now);
  const left = Math.max(0, at - now);

  if (left === 0) {
    return (
      <motion.p
        initial={reduce ? false : { opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.9 }}
        className={`${script.className} my-7 [@media(max-height:760px)]:my-4 text-gold text-[40px] sm:text-[52px] leading-none drop-shadow-[0_2px_18px_rgba(227,171,50,0.45)]`}
      >
        Happy New Year {year}
      </motion.p>
    );
  }

  const s = Math.floor(left / 1000);
  const units = [
    { label: 'Days', value: Math.floor(s / 86_400) },
    { label: 'Hours', value: Math.floor((s % 86_400) / 3600) },
    { label: 'Mins', value: Math.floor((s % 3600) / 60) },
    { label: 'Secs', value: s % 60 },
  ];

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, delay: 1.8 }}
      className="my-7 [@media(max-height:760px)]:my-4"
      role="timer"
      aria-label={`Happy New Year! ${year} in ${units.map((u) => `${u.value} ${u.label.toLowerCase()}`).join(', ')}`}
    >
      <p aria-hidden className="text-[9px] sm:text-[10px] tracking-[0.35em] sm:tracking-[0.45em] uppercase text-gold mb-3 [@media(max-height:760px)]:mb-2">
        Happy New Year · Countdown to {year}
      </p>
      <div aria-hidden className="flex items-start justify-center gap-1.5 sm:gap-2.5">
        {units.map((u, i) => (
          <div key={u.label} className="flex items-start gap-1.5 sm:gap-2.5">
            <div className="flex flex-col items-center">
              <div className="relative grid h-[50px] w-[54px] sm:h-[60px] sm:w-[66px] [@media(max-height:760px)]:h-[44px] [@media(max-height:760px)]:w-[52px] place-items-center overflow-hidden rounded-lg bg-white/[0.06] ring-1 ring-gold/35 backdrop-blur-sm shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)]">
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={u.value}
                    initial={reduce ? false : { y: -14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={reduce ? undefined : { y: 14, opacity: 0 }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                    className="font-sans font-light text-[22px] sm:text-[27px] [@media(max-height:760px)]:text-[20px] leading-none tracking-wide text-gold-light tabular-nums"
                  >
                    {String(u.value).padStart(2, '0')}
                  </motion.span>
                </AnimatePresence>
              </div>
              <span className="mt-1.5 text-[8px] sm:text-[9px] tracking-[0.25em] uppercase text-cream/55">{u.label}</span>
            </div>
            {i < units.length - 1 && <span className="mt-[13px] sm:mt-[16px] [@media(max-height:760px)]:mt-[10px] font-sans font-light text-lg sm:text-xl text-gold/50">:</span>}
          </div>
        ))}
      </div>
    </motion.div>
  );
}
