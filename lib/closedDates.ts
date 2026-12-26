// One-off dates when a space takes no table bookings (a party, an event).
// Client-safe: the booking page shows the message, /api/bookings refuses the
// booking. Closing a space for longer is done in /admin/booking-config.

import type { BookingVenue } from './bookingConfig';

// Empty: nothing closed right now. To close a date, add an entry like:
//   { venue: 'rooftop', date: '2026-12-31', day: '31 December',
//     message: 'The Sky is fully booked on 31 December. You can book a table at Soul or Unwind.' },
const CLOSED_DATES: { venue: BookingVenue; date: string; day: string; message: string }[] = [];

/** Why this space can't be booked on this date (YYYY-MM-DD), or null if it can. */
export function closedDateMessage(venue: string, date: string | null | undefined): string | null {
  const d = String(date ?? '').slice(0, 10);
  return CLOSED_DATES.find((c) => c.venue === venue && c.date === d)?.message ?? null;
}

/** The space's upcoming closed days in words ("31 December"), for page copy. */
export function closedDaysText(venue: string, now: number = Date.now()): string {
  const today = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return CLOSED_DATES.filter((c) => c.venue === venue && c.date >= today).map((c) => c.day).join(', ');
}
