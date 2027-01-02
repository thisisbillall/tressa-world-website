// Second Meta Pixel, for suite bookings only. The site-wide pixel
// (1942228859741625) is set up in app/layout.tsx and is separate from this one.
//
// Always 'trackSingle', never plain fbq('track'): 'track' goes to every pixel
// on the page, so it would mix these numbers with the site-wide pixel's.
//
// Runs only on the live site. Never send guest names, phone numbers or emails.

const SUITES_PIXEL_ID = '1743536174052431';
const LIVE_HOSTNAME = 'www.tressaworld.com';

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
  }
}

type SuitesEvent = 'AddToCart' | 'InitiateCheckout' | 'Purchase';

let started = false;

// A blocked or broken pixel must never get in the way of a booking.
function send(event: 'PageView' | SuitesEvent, params: Record<string, unknown>, eventID?: string) {
  try {
    if (typeof window === 'undefined' || window.location.hostname !== LIVE_HOSTNAME) return;
    if (typeof window.fbq !== 'function') return;
    if (!started) {
      window.fbq('init', SUITES_PIXEL_ID);
      // Without these two, Meta's script also sends this pixel a page view for
      // every other page the visitor goes on to, and every button they click,
      // table bookings included. They affect this pixel only.
      window.fbq('set', 'trackSingleOnly', true, SUITES_PIXEL_ID);
      window.fbq('set', 'autoConfig', false, SUITES_PIXEL_ID);
      started = true;
    }
    window.fbq('trackSingle', SUITES_PIXEL_ID, event, params, { eventID });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[suites pixel]', event, e);
  }
}

export function suitesPageView() {
  send('PageView', {});
}

// eventID lets Meta drop a repeat of the same event; pass the booking
// reference for a Purchase.
export function suitesEvent(
  event: SuitesEvent,
  { suite, rooms, value, eventID }: { suite: string; rooms: number; value: number; eventID?: string },
) {
  send(
    event,
    { content_name: suite, content_category: 'suite', num_items: rooms, value, currency: 'INR' },
    eventID,
  );
}
