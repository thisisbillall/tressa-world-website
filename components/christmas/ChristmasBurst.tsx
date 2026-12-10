'use client';
import { useEffect, useRef, useState } from 'react';
import { drawSparkle } from '@/lib/christmas';

// ═══════════════════════════ CHRISTMAS THEME ═══════════════════════════
// Loader sparkle burst. Separate from the hero decorations (ChristmasHero.tsx).
// To remove it: delete this file, delete the lines marked "CHRISTMAS THEME" in
// components/Preloader.tsx (and unwrap its <>...</> back to just the
// AnimatePresence), then delete lib/christmas.ts once ChristmasHero.tsx is gone too.
// ═════════════════════════════════════════════════════════════════════════

// A one-off gold burst that plays as the preloader curtain lifts. It sits just
// under the curtain (z 9998), so the sparks are revealed as the white slides up.

// Once per page load: client-side navigation back to the homepage remounts the
// preloader but keeps this module, so the burst does not replay.
let played = false;

const COLORS = ['227,171,50', '240,198,96', '252,241,214', '255,248,230', '184,135,29'];

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  rgb: string;
  kind: 'dot' | 'star' | 'fleck';
  rot: number;
  spin: number;
  phase: number;
};

export default function ChristmasBurst({ armed }: { armed: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!armed || played) return;
    played = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // A reload that restores the scroll position lands mid-page: no burst there.
    if (window.scrollY > window.innerHeight * 0.3) return;
    setActive(true);
  }, [armed]);

  useEffect(() => {
    if (!active) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = w / 2;
    const cy = h * 0.47;
    const unit = Math.min(w, h);
    const sparks: Spark[] = Array.from({ length: w < 640 ? 100 : 190 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = unit * (0.007 + Math.random() ** 0.7 * 0.026);
      const roll = Math.random();
      const kind: Spark['kind'] = roll < 0.45 ? 'dot' : roll < 0.75 ? 'star' : 'fleck';
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - unit * 0.004,
        life: 1300 + Math.random() * 1400,
        size: kind === 'star' ? 4 + Math.random() * 8 : kind === 'fleck' ? 3 + Math.random() * 3 : 1 + Math.random() * 2.2,
        rgb: COLORS[Math.floor(Math.random() * COLORS.length)],
        kind,
        rot: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.3,
        phase: Math.random() * Math.PI * 2
      };
    });

    // Start a beat after the curtain begins to lift.
    const t0 = performance.now() + 350;
    let last = t0;
    let raf = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now < t0) return;
      const t = now - t0;
      const dt = Math.min(3, (now - last) / 16.67);
      last = now;

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';

      // Soft flash at the centre
      if (t < 600) {
        const k = 1 - t / 600;
        const r = unit * (0.08 + 0.25 * (t / 600));
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(255,236,180,${0.7 * k})`);
        g.addColorStop(1, 'rgba(227,171,50,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      const drag = Math.pow(0.955, dt);
      let alive = 0;
      for (const s of sparks) {
        if (t > s.life) continue;
        alive++;
        s.vx *= drag;
        s.vy = s.vy * drag + 0.09 * dt;
        if (s.kind === 'fleck') s.vx += Math.sin(t * 0.006 + s.phase) * 0.04 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.spin * dt;

        const fade = 1 - (t / s.life) ** 2;
        const twinkle = s.kind === 'star' ? 0.6 + 0.4 * Math.sin(t * 0.02 + s.phase) : 1;
        ctx.fillStyle = `rgba(${s.rgb},${fade * twinkle})`;

        if (s.kind === 'dot') {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(${s.rgb},${fade * 0.15})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * 3.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (s.kind === 'star') {
          drawSparkle(ctx, s.x, s.y, s.size * (0.7 + 0.3 * twinkle), s.rot);
        } else {
          // A paper fleck flipping as it falls
          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.rotate(s.rot);
          ctx.scale(1, Math.cos(t * 0.012 + s.phase));
          ctx.fillRect(-s.size / 2, -s.size, s.size, s.size * 2);
          ctx.restore();
        }
      }

      if (alive === 0 && t > 1000) {
        cancelAnimationFrame(raf);
        setActive(false);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  if (!active) return null;
  return <canvas ref={ref} aria-hidden className="fixed inset-0 z-[9998] w-full h-full pointer-events-none" />;
}
