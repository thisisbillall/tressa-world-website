'use client';
import { useEffect, useState } from 'react';

// CHRISTMAS THEME: used by the New Year countdown in the hero (Hero.tsx) and the
// loader burst (ChristmasBurst.tsx / Preloader.tsx). Delete only once both are gone.
// (The Santa, tree, lights, snow and booking photos were removed on 1 Jan 2027.)
// Festive decorations run from 1 December to 6 January (Epiphany) and switch
// themselves off afterwards, so nobody has to remember to take them down.
export function isChristmasSeason(d: Date = new Date()): boolean {
  const month = d.getMonth();
  return month === 11 || (month === 0 && d.getDate() <= 6);
}

// Decided after mount (never during SSR) so the server and client markup match.
export function useChristmasSeason(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isChristmasSeason()), []);
  return on;
}

// A soft four-point sparkle, used by the loader burst.
export function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rotation = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (rotation) ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(0, 0, size, 0);
  ctx.quadraticCurveTo(0, 0, 0, size);
  ctx.quadraticCurveTo(0, 0, -size, 0);
  ctx.quadraticCurveTo(0, 0, 0, -size);
  ctx.fill();
  ctx.restore();
}
