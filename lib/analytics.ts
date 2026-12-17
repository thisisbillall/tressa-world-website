// Visitor analytics (PostHog): page views, where visitors come from, what they
// click, and how far they get through table and suite bookings.
//
// Runs only on the live site (www.tressaworld.com): local dev and Vercel
// preview deploys send nothing, so they never mix into the real numbers.
// Events go through /ingest on our own domain (rewritten to PostHog in
// next.config.js), so ad blockers that block posthog.com don't drop them.
//
// Never put names, phone numbers or emails in event properties.

import type { PostHog } from 'posthog-js';

// PostHog project 800191 (US Cloud). The project token is write-only and
// public by design: it ships to every visitor's browser either way.
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY || 'phc_qju9cbBwJAxEHGHgyzXDUsxeQr9oPAUBx6qKLghrDQdS';
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
const LIVE_HOSTNAME = 'www.tressaworld.com';

// Staff screens stay out of visitor numbers and recordings.
const STAFF_PATH = /^\/(admin|internal)(\/|$)/;
// Pay-link and booking QR pages show the guest's name and booking: count the
// visit, but never record the screen.
const GUEST_PAGE = /^\/(pay|booking\/qr)\//;

type Props = Record<string, string | number | boolean | null | undefined>;

let ph: PostHog | null = null;
let state: 'idle' | 'loading' | 'off' = 'idle';
// Events fired before PostHog has loaded wait here and are sent once it has.
const queue: [string, Props | undefined][] = [];

export function track(event: string, props?: Props) {
  if (ph) ph.capture(event, props);
  else if (state !== 'off' && queue.length < 50) queue.push([event, props]);
}

export function initAnalytics() {
  if (state !== 'idle' || typeof window === 'undefined') return;
  if (window.location.hostname !== LIVE_HOSTNAME) {
    state = 'off';
    queue.length = 0;
    return;
  }
  state = 'loading';

  // Loaded after the page is interactive so it never slows the first paint.
  import('posthog-js').then(({ default: posthog }) => {
    posthog.init(KEY, {
      api_host: '/ingest',
      ui_host: HOST.includes('eu.') ? 'https://eu.posthog.com' : 'https://us.posthog.com',
      // Pinned: page views on every client-side route change, script in <head>.
      defaults: '2026-01-30',
      person_profiles: 'identified_only',
      // Recordings hide everything typed into forms (names, phones, emails).
      session_recording: { maskAllInputs: true },
      before_send: (e) => {
        const path = window.location.pathname;
        if (STAFF_PATH.test(path)) return null;
        if (e && e.event === '$snapshot' && GUEST_PAGE.test(path)) return null;
        return e;
      },
    });
    ph = posthog;
    for (const [event, props] of queue.splice(0)) posthog.capture(event, props);
  });

  // Named events for the clicks that matter most to a restaurant and hotel,
  // so they show up as their own line in dashboards and funnels.
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute('href') || '';
      const page = window.location.pathname;
      if (href.startsWith('tel:')) track('call_clicked', { page });
      else if (/wa\.me|whatsapp\.com/.test(href)) track('whatsapp_clicked', { page });
      else if (/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/.test(href)) track('directions_clicked', { page });
      else if (href.startsWith('mailto:')) track('email_clicked', { page });
      else if (/instagram\.com/.test(href)) track('instagram_clicked', { page });
    },
    { capture: true },
  );
}
