'use client';
import Image from 'next/image';
import { motion, useReducedMotion } from 'framer-motion';
import { Great_Vibes } from 'next/font/google';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { drawSparkle } from '@/lib/christmas';

// Script face for the greeting. Lives in this seasonal chunk, so it only loads in December.
const script = Great_Vibes({ weight: '400', subsets: ['latin'], display: 'swap' });

// ═══════════════════════════ CHRISTMAS THEME ═══════════════════════════
// Seasonal layer for the homepage hero. Purely decorative: it never takes
// clicks and never moves the hero content. It holds:
//   - 2 images: Santa peeking in bottom-left, the Christmas tree (bottom-right
//     above the chat button on tablet/desktop, above the tagline on phones)
//   - text: "Merry Christmas / From all of us at Tressa" next to Santa
//   - lighting: hanging lights in the top corners, warm corner glow, gold snow
//
// It already shows only from 1 Dec to 6 Jan (lib/christmas.ts), so leaving it
// in is harmless. To REMOVE THE HERO CHRISTMAS THEME for good:
//   1. Delete this file and the folder public/images/christmas/.
//   2. components/Hero.tsx: delete every line marked "CHRISTMAS THEME".
//   3. tailwind.config.ts: delete the sway, twinkle and peek keyframes and
//      animations marked "CHRISTMAS THEME" (nothing else uses them).
//   The gold sparkle burst after the loader is NOT part of the hero. It lives
//   in ChristmasBurst.tsx + Preloader.tsx and needs lib/christmas.ts, so keep
//   those unless the burst is going too (steps are in ChristmasBurst.tsx).
// ═════════════════════════════════════════════════════════════════════════

type Kind = 'bulb' | 'star' | 'bauble';
type Strand = { len: number; kind: Kind; sway: number; delay: number; dots: number };

// Outer edge first. Narrow corners show fewer strands, picked via PICK.
const LEFT: Strand[] = [
  { len: 190, kind: 'bulb', sway: 5.2, delay: -0.4, dots: 3 },
  { len: 92, kind: 'star', sway: 6.6, delay: -2.1, dots: 1 },
  { len: 138, kind: 'bauble', sway: 4.8, delay: -3.3, dots: 2 },
  { len: 66, kind: 'bulb', sway: 5.9, delay: -1.2, dots: 0 },
];
const RIGHT: Strand[] = [
  { len: 176, kind: 'bauble', sway: 5.5, delay: -2.7, dots: 3 },
  { len: 78, kind: 'bulb', sway: 6.1, delay: -0.8, dots: 0 },
  { len: 124, kind: 'star', sway: 4.5, delay: -1.9, dots: 2 },
  { len: 100, kind: 'bulb', sway: 5.7, delay: -3.6, dots: 1 },
];
const PICK: Record<2 | 3 | 4, number[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

type Layout = { xs: number[]; count: 2 | 3 | 4; scale: number; lenScale: number; drop: number };

// Desktop: the strands live in the gutter outside the navbar's max-w-[1600px]
// container (px-5 / sm:px-6 / md:px-16), so they never hang over the logo or
// the buttons. Below 768px that gutter is only 20px wide, too narrow for
// ornaments, so there the strands sit a little further in and their line stays
// invisible for the first `drop` px: they come out from under the logo row
// and the ornaments hang in the clear space beneath it.
function measure(): Layout {
  const cw = document.documentElement.clientWidth;
  if (window.innerWidth < 768) {
    return { xs: [16, 46], count: 2, scale: 0.8, lenScale: 0.42, drop: 70 };
  }
  const gutter = Math.max(64, (cw - 1600) / 2 + 64);
  const width = gutter - 8;
  const count = width < 120 ? 3 : 4;
  const scale = Math.min(1.1, Math.max(0.68, cw / 1700));
  const xs = Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * width);
  return { xs, count, scale, lenScale: scale, drop: 0 };
}

export default function ChristmasHero() {
  const reduce = useReducedMotion();
  const [layout, setLayout] = useState<Layout | null>(null);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setLayout(measure()));
    };
    update();
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      {/* Warm light spilling from the two top corners */}
      <div
        aria-hidden
        className="absolute inset-0 z-[1] pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 38% 34% at 0% 0%, rgba(240,198,96,0.13), transparent 70%), radial-gradient(ellipse 38% 34% at 100% 0%, rgba(240,198,96,0.13), transparent 70%)'
        }}
      />

      {!reduce && <GoldSnow />}

      {layout && (
        <div aria-hidden className="absolute inset-x-0 top-0 z-[2] pointer-events-none">
          {PICK[layout.count].map((idx, i) => (
            <HangingStrand key={`l${idx}`} strand={LEFT[idx]} side="left" x={layout.xs[i]} layout={layout} order={i} reduce={!!reduce} />
          ))}
          {PICK[layout.count].map((idx, i) => (
            <HangingStrand key={`r${idx}`} strand={RIGHT[idx]} side="right" x={layout.xs[i]} layout={layout} order={i} reduce={!!reduce} />
          ))}
        </div>
      )}

      <Greeting reduce={!!reduce} />
      <ChristmasTree reduce={!!reduce} />
    </>
  );
}

/* ───────────────────────── Hanging lights ───────────────────────── */

function HangingStrand({
  strand,
  side,
  x,
  layout,
  order,
  reduce
}: {
  strand: Strand;
  side: 'left' | 'right';
  x: number;
  layout: Layout;
  order: number;
  reduce: boolean;
}) {
  const { scale, drop } = layout;
  const len = drop + Math.round(strand.len * layout.lenScale);
  const u = 15 * scale;
  const pos: CSSProperties = side === 'left' ? { left: x } : { right: x };
  const dot = Math.max(2.5, 3 * scale);

  return (
    <div className={`absolute top-0 ${side === 'left' ? '-translate-x-1/2' : 'translate-x-1/2'}`} style={pos}>
      <motion.div
        initial={reduce ? false : { y: -(len + 80) }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 55, damping: 10, delay: 1.5 + order * 0.14 }}
      >
        <div
          className="flex flex-col items-center origin-top motion-safe:animate-sway"
          style={{ animationDuration: `${strand.sway}s`, animationDelay: `${strand.delay}s` }}
        >
          <div
            className="relative w-px"
            style={{
              height: len,
              background: drop
                ? `linear-gradient(to bottom, transparent ${drop}px, rgba(227,171,50,0.7))`
                : 'linear-gradient(to bottom, rgba(227,171,50,0.08), rgba(227,171,50,0.7))'
            }}
          >
            {Array.from({ length: strand.dots }, (_, k) => (
              <span
                key={k}
                className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cream motion-safe:animate-twinkle"
                style={{
                  top: drop + ((k + 1) / (strand.dots + 1)) * (len - drop),
                  width: dot,
                  height: dot,
                  boxShadow: '0 0 6px 2px rgba(240,198,96,0.75)',
                  animationDuration: `${2.2 + k * 0.7}s`,
                  animationDelay: `${strand.delay - k * 0.9}s`
                }}
              />
            ))}
          </div>
          <Ornament kind={strand.kind} u={u} delay={strand.delay} />
        </div>
      </motion.div>
    </div>
  );
}

function Halo({ size, delay }: { size: number; delay: number }) {
  return (
    <span
      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold/45 blur-md motion-safe:animate-twinkle"
      style={{ width: size, height: size, animationDelay: `${delay}s` }}
    />
  );
}

function Ornament({ kind, u, delay }: { kind: Kind; u: number; delay: number }) {
  const gid = useId();

  if (kind === 'star') {
    const s = u * 1.9;
    return (
      <div className="relative -mt-px" style={{ width: s, height: s }}>
        <Halo size={s * 1.8} delay={delay} />
        <svg viewBox="0 0 24 24" className="relative w-full h-full drop-shadow-[0_0_6px_rgba(240,198,96,0.9)]">
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff3d0" />
              <stop offset="55%" stopColor="#f0c660" />
              <stop offset="100%" stopColor="#b8871d" />
            </linearGradient>
          </defs>
          <path
            d="M12 0.8l3.1 7.1 7.7.7-5.8 5.1 1.7 7.6L12 17.3l-6.7 4 1.7-7.6-5.8-5.1 7.7-.7z"
            fill={`url(#${gid})`}
          />
        </svg>
      </div>
    );
  }

  if (kind === 'bauble') {
    const s = u * 1.45;
    return (
      <div className="relative flex flex-col items-center">
        <span className="block rounded-full border border-gold/80" style={{ width: u * 0.36, height: u * 0.36, marginBottom: -1 }} />
        <span className="block rounded-[1px] bg-gradient-to-b from-gold-light to-gold-dark" style={{ width: u * 0.5, height: u * 0.3 }} />
        <div className="relative" style={{ width: s, height: s }}>
          <Halo size={s * 2.1} delay={delay} />
          <span
            className="absolute inset-0 rounded-full"
            style={{
              background: 'radial-gradient(circle at 34% 30%, #fff6dc 0%, #f0c660 16%, #c9952a 52%, #7a5512 100%)',
              boxShadow: '0 0 12px rgba(227,171,50,0.55), inset 0 -2px 6px rgba(58,13,20,0.45)'
            }}
          />
        </div>
      </div>
    );
  }

  // Glowing bulb
  return (
    <div className="relative flex flex-col items-center">
      <span className="block rounded-[1px] bg-gold-dark" style={{ width: u * 0.42, height: u * 0.34 }} />
      <div className="relative" style={{ width: u * 0.95, height: u * 1.35 }}>
        <Halo size={u * 3.2} delay={delay} />
        <span
          className="absolute inset-0"
          style={{
            borderRadius: '50% 50% 48% 48% / 58% 58% 42% 42%',
            background: 'radial-gradient(circle at 40% 32%, #fffaf0 0%, #f8dc93 30%, #E3AB32 68%, #b8871d 100%)',
            boxShadow: '0 0 10px 2px rgba(240,198,96,0.8)'
          }}
        />
      </div>
    </div>
  );
}

/* ───────────────────────── Gold snow ───────────────────────── */

type Flake = {
  x: number;
  y: number;
  r: number;
  vy: number;
  amp: number;
  phase: number;
  freq: number;
  alpha: number;
  rgb: string;
  sparkle: boolean;
};

function GoldSnow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let running = false;
    let flakes: Flake[] = [];

    const spawn = (y?: number): Flake => {
      const r = 0.8 + Math.random() ** 2 * 2;
      return {
        x: Math.random() * w,
        y: y ?? Math.random() * h,
        r,
        vy: 0.12 + r * 0.16 + Math.random() * 0.1,
        amp: 0.2 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        freq: 0.0006 + Math.random() * 0.0012,
        alpha: 0.4 + Math.random() * 0.5,
        rgb: Math.random() < 0.6 ? '227,171,50' : '252,241,214',
        sparkle: Math.random() < 0.12
      };
    };

    const resize = () => {
      const nw = canvas.clientWidth;
      const nh = canvas.clientHeight;
      if (nw === w && nh === h) return;
      w = nw;
      h = nh;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(70, Math.max(20, (w * h) / 24000)));
      flakes = Array.from({ length: count }, () => spawn());
    };

    const frame = (now: number) => {
      const dt = last ? Math.min(3, (now - last) / 16.67) : 1;
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += Math.sin(now * f.freq + f.phase) * f.amp * 0.35 * dt;
        if (f.y > h + 8) Object.assign(f, spawn(-8));
        if (f.x < -8) f.x = w + 8;
        else if (f.x > w + 8) f.x = -8;

        const a = f.alpha * (0.7 + 0.3 * Math.sin(now * 0.002 + f.phase * 3));
        ctx.fillStyle = `rgba(${f.rgb},${a})`;
        if (f.sparkle) {
          drawSparkle(ctx, f.x, f.y, f.r * 2.6);
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
          if (f.r > 1.5) {
            ctx.fillStyle = `rgba(${f.rgb},${a * 0.18})`;
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r * 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    // Only animate while the hero is on screen.
    const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    io.observe(canvas);

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <motion.canvas
      ref={ref}
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 2, duration: 2.5 }}
      className="absolute inset-0 z-[1] w-full h-full pointer-events-none"
    />
  );
}

/* ───────────────────────── Santa greeting ───────────────────────── */

// The hero is h-screen (100vh), which on phones and tablets is the height with
// the browser bars hidden. On first load the bars are showing, so the bottom of
// the hero sits under them and anything pinned there is out of sight until you
// scroll. Lifting by the difference (100vh - 100svh) keeps it on screen from the
// start. It is 0 on desktop, and browsers without svh ignore it.
const ABOVE_BROWSER_BARS: CSSProperties = { marginBottom: 'calc(100vh - 100svh)' };

// A cut-out Santa peeking in from the left edge of the screen. The artwork is
// cropped along its left side, so it sits flush to the edge (a gap would show
// the cut). It slides in after the loader, then leans back and forth around
// its bottom-left corner, never pulling away from the edge.
function Greeting({ reduce }: { reduce: boolean }) {
  return (
    <div className="absolute left-0 bottom-2 sm:bottom-4 lg:bottom-6 z-10 pointer-events-none [@media(max-height:540px)]:hidden" style={ABOVE_BROWSER_BARS}>
      <div className="flex items-end gap-2 sm:gap-4 lg:gap-6">
        <motion.div
          initial={reduce ? false : { x: '-100%' }}
          animate={{ x: 0 }}
          transition={{ type: 'spring', stiffness: 70, damping: 14, delay: 2.3 }}
        >
          <div className="relative w-[72px] h-[148px] sm:w-[82px] sm:h-[168px] lg:w-[119px] lg:h-[245px] 2xl:w-[141px] 2xl:h-[290px] origin-bottom-left motion-safe:animate-peek">
            <Image
              src="/images/christmas/santa-peek.webp"
              alt=""
              fill
              sizes="(min-width: 1536px) 141px, (min-width: 1024px) 119px, (min-width: 640px) 82px, 72px"
              className="object-contain object-left-bottom drop-shadow-[0_8px_16px_rgba(0,0,0,0.35)]"
            />
            <Sparkle className="absolute top-0 -right-[6%] w-3 lg:w-4" delay={-0.5} />
            <Sparkle className="absolute top-[22%] right-0 w-2 lg:w-3" delay={-1.6} />
            <Sparkle className="absolute top-[62%] -right-[14%] w-2.5 lg:w-3.5" delay={-2.4} />
          </div>
        </motion.div>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2.7, duration: 1, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="pb-1 sm:pb-6 lg:pb-10 2xl:pb-12"
        >
          <p className={`${script.className} text-gold text-[24px] sm:text-[34px] lg:text-[46px] 2xl:text-[54px] leading-[0.95] sm:leading-none drop-shadow-[0_2px_10px_rgba(227,171,50,0.25)]`}>
            Merry
            <br className="sm:hidden" /> Christmas
          </p>
          <p className={`${script.className} hidden sm:block mt-1 lg:mt-2 text-cream/70 sm:text-lg lg:text-2xl 2xl:text-[28px] leading-none`}>
            From all of us at Tressa
          </p>
        </motion.div>
      </div>
    </div>
  );
}

/* ───────────────────────── Christmas tree ───────────────────────── */

// Tablet and up: sitting right on top of the fixed Tria chat button
// (bottom-6 right-6, 64px), tucked towards the screen edge so it never runs
// off it. On phones the tree sits above the tagline instead (MobileTree, rendered by Hero).
function ChristmasTree({ reduce }: { reduce: boolean }) {
  return (
    <div className="hidden sm:block absolute right-16 bottom-[100px] z-10 pointer-events-none [@media(max-height:540px)]:hidden" style={ABOVE_BROWSER_BARS}>
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 2.5, duration: 1.1, ease: [0.25, 0.46, 0.45, 0.94] }}
        className="relative w-[113px] h-[150px] lg:w-[165px] lg:h-[220px] 2xl:w-[195px] 2xl:h-[260px]"
      >
        <Image
          src="/images/christmas/tree.webp"
          alt=""
          fill
          sizes="(min-width: 1536px) 195px, (min-width: 1024px) 165px, 113px"
          className="object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)]"
        />
        {/* Twinkle on the star at the top, plus a couple on the branches */}
        <Sparkle className="absolute -top-[3%] left-1/2 -translate-x-1/2 w-5 lg:w-7" delay={-0.3} />
        <Sparkle className="absolute top-[38%] left-[22%] w-2 lg:w-3" delay={-1.4} />
        <Sparkle className="absolute top-[58%] right-[16%] w-2.5 lg:w-3.5" delay={-2.2} />
      </motion.div>
    </div>
  );
}

// Phones only: centred just above the tagline, in the empty space under the
// navbar. Hero renders it inside its text block, so it rides the same scroll
// parallax and never shifts the text. Smaller on short screens to clear the logo row.
export function MobileTree() {
  const reduce = useReducedMotion();
  return (
    <div className="sm:hidden absolute bottom-full left-1/2 -translate-x-1/2 mb-4 pointer-events-none [@media(max-height:540px)]:hidden" aria-hidden>
      <motion.div
        initial={reduce ? false : { opacity: 0, y: -14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 2.2, duration: 1, ease: [0.25, 0.46, 0.45, 0.94] }}
        className="relative w-[84px] h-[112px] [@media(max-height:700px)]:w-[66px] [@media(max-height:700px)]:h-[88px]"
      >
        <Image src="/images/christmas/tree.webp" alt="" fill sizes="84px" className="object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)]" />
        <Sparkle className="absolute -top-[4%] left-1/2 -translate-x-1/2 w-4" delay={-0.3} />
        <Sparkle className="absolute top-[40%] left-[18%] w-2" delay={-1.4} />
        <Sparkle className="absolute top-[60%] right-[14%] w-2" delay={-2.2} />
      </motion.div>
    </div>
  );
}

function Sparkle({ className, delay }: { className: string; delay: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={`${className} aspect-square motion-safe:animate-twinkle drop-shadow-[0_0_4px_rgba(240,198,96,0.9)]`}
      style={{ animationDelay: `${delay}s` }}
    >
      <path d="M12 0C12.9 7.4 16.6 11.1 24 12C16.6 12.9 12.9 16.6 12 24C11.1 16.6 7.4 12.9 0 12C7.4 11.1 11.1 7.4 12 0Z" fill="#f0c660" />
    </svg>
  );
}
