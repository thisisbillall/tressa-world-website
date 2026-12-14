'use client';
import { useEffect, useRef, useState } from 'react';

// ═══════════════════════════ CHRISTMAS THEME ═══════════════════════════
// Snow falling over the whole homepage (hero to footer), the booking page and
// the suites page. One canvas pinned to the screen (fixed, z-40: under the
// navbar, chat and loader, never takes clicks). Mounted by SiteSnow.tsx from
// app/page.tsx, app/booking/page.tsx and app/suites/page.tsx. Removal steps are
// at the top of ChristmasHero.tsx.
// ═════════════════════════════════════════════════════════════════════════
//
// A few white six-armed snowflakes (three designs, slowly turning) over a
// scatter of faint white specks. A faint maroon edge keeps the snowflakes
// visible on the white/cream sections. Everything moves slowly and gently.
// Each flake has a depth: nearer ones are bigger, fall a little faster and
// drift more with the scroll, so the snow feels like it sits in the page.

type Flake = {
  x: number;
  y: number;
  z: number; // depth, 0.35 (far) to 1 (near)
  r: number;
  vy: number;
  amp: number;
  freq: number;
  phase: number;
  rot: number;
  vr: number;
  alpha: number;
  sprite: HTMLCanvasElement;
  speck: boolean;
};

// Sprites are drawn once at radius R, then scaled down per flake.
const R = 16;
const PAD = 7;
const SPRITE = (R + PAD) * 2;

// Branch pairs along each arm: [distance from centre, branch length], as a fraction of R.
const DESIGNS: { branches: [number, number][]; ring: number }[] = [
  { branches: [[0.55, 0.36]], ring: 0 },
  { branches: [[0.4, 0.24], [0.7, 0.22]], ring: 0.2 },
  { branches: [[0.76, 0.26]], ring: 0.32 }
];

function makeFlake(design: (typeof DESIGNS)[number]): HTMLCanvasElement {
  const scale = 2;
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(R + PAD, R + PAD);
  g.shadowColor = 'rgba(94,20,30,0.55)';
  g.shadowBlur = 3;
  g.strokeStyle = '#fff';
  g.lineWidth = 2.3;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.moveTo(0, 0);
    g.lineTo(0, -R);
    for (const [at, len] of design.branches) {
      const b = len * R * 0.7;
      g.moveTo(-b, -R * at - b);
      g.lineTo(0, -R * at);
      g.lineTo(b, -R * at - b);
    }
  }
  if (design.ring) {
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.sin(a) * R * design.ring;
      const y = -Math.cos(a) * R * design.ring;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  }
  g.stroke();
  return c;
}

// A faint soft speck of snow, for the background between the snowflakes.
function makeSpeck(): HTMLCanvasElement {
  const scale = 2;
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(R + PAD, R + PAD);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, R);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  return c;
}

export default function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    // Wait for the loader and the hero intro before the snow fades in.
    const t = setTimeout(() => setShown(true), 1800);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const sprites = DESIGNS.map(makeFlake);
    const speckSprite = makeSpeck();

    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let lastScroll = window.scrollY;
    let flakes: Flake[] = [];

    const spawn = (speck: boolean, y?: number): Flake => {
      const z = 0.35 + Math.random() * 0.65;
      const near = 0.55 + 0.45 * z;
      // radius in px for the nearest ones
      const base = speck ? 1 + Math.random() * 1.4 : 7 + Math.random() * 4;
      return {
        x: Math.random() * w,
        y: y ?? Math.random() * h,
        z,
        r: base * near,
        vy: 0.15 + z * 0.35,
        amp: 0.06 + Math.random() * 0.18,
        freq: 0.0003 + Math.random() * 0.0006,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI,
        vr: speck ? 0 : (Math.random() - 0.5) * 0.005,
        alpha: speck ? 0.22 + Math.random() * 0.3 : (0.75 + Math.random() * 0.25) * (0.65 + 0.35 * z),
        sprite: speck ? speckSprite : sprites[Math.floor(Math.random() * sprites.length)],
        speck
      };
    };

    // How many snowflakes and faint specks for this screen size.
    const targets = () => {
      const mobile = w < 640;
      const area = w * h;
      const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));
      return mobile
        ? { flakes: clamp(area / 48000, 5, 8), specks: clamp(area / 16000, 12, 22) }
        : { flakes: clamp(area / 80000, 8, 18), specks: clamp(area / 30000, 20, 50) };
    };

    const topUp = (speck: boolean, n: number) => {
      const have = flakes.filter((f) => f.speck === speck);
      if (have.length > n) {
        const drop = new Set(have.slice(n));
        flakes = flakes.filter((f) => !drop.has(f));
      }
      for (let i = have.length; i < n; i++) flakes.push(spawn(speck));
    };

    const resize = () => {
      // The canvas's own box: the visible screen minus any scrollbar, and on
      // phones it follows the browser bars as they show and hide.
      const nw = canvas.clientWidth;
      const nh = canvas.clientHeight;
      if (nw === w && nh === h) return;
      w = nw;
      h = nh;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      // Keep the flakes already falling; only top up or trim to the new counts.
      const t = targets();
      topUp(false, t.flakes);
      topUp(true, t.specks);
    };

    const frame = (now: number) => {
      const dt = last ? Math.min(3, (now - last) / 16.67) : 1;
      last = now;

      // Scrolling moves the flakes with the page, nearer ones more. Clamped so a
      // jump to a section link doesn't fling them all at once.
      const sy = window.scrollY;
      const scrolled = Math.max(-120, Math.min(120, sy - lastScroll));
      lastScroll = sy;

      const wind = Math.sin(now * 0.0001) * 0.1;
      const m = 24;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      for (const f of flakes) {
        f.y += f.vy * dt - scrolled * (0.1 + 0.25 * f.z);
        f.x += (Math.sin(now * f.freq + f.phase) * f.amp + wind * (0.5 + f.z)) * dt;
        f.rot += f.vr * dt;

        if (f.y > h + m) Object.assign(f, spawn(f.speck, -m));
        else if (f.y < -m) {
          f.y += h + m * 2;
          f.x = Math.random() * w;
        }
        if (f.x < -m) f.x = w + m;
        else if (f.x > w + m) f.x = -m;

        ctx.globalAlpha = f.alpha;
        const size = (f.r / R) * SPRITE;
        const cos = Math.cos(f.rot) * dpr;
        const sin = Math.sin(f.rot) * dpr;
        ctx.setTransform(cos, sin, -sin, cos, f.x * dpr, f.y * dpr);
        ctx.drawImage(f.sprite, -size / 2, -size / 2, size, size);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={`fixed inset-0 z-40 w-full h-full pointer-events-none transition-opacity duration-[2000ms] ${shown ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}
