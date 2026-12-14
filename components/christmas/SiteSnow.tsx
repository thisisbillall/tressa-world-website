'use client';
import dynamic from 'next/dynamic';
import { useReducedMotion } from 'framer-motion';
import { useChristmasSeason } from '@/lib/christmas';

// CHRISTMAS THEME: switches the site-wide snowfall on from 1 Dec to 6 Jan.
// Rendered once each in app/page.tsx, app/booking/page.tsx and app/suites/page.tsx. The snow code itself (Snowfall.tsx) is only
// downloaded in season, and never for visitors who ask for reduced motion.
const Snowfall = dynamic(() => import('./Snowfall'), { ssr: false });

export default function SiteSnow() {
  const festive = useChristmasSeason();
  const reduce = useReducedMotion();
  return festive && !reduce ? <Snowfall /> : null;
}
