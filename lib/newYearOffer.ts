// NEW YEAR OFFER: table bookings are free (₹0 instead of the usual booking
// charge) while the offer runs. Client-safe: the booking page uses it to show
// the price, /api/bookings uses it to decide what is really charged, so the
// two can't disagree.
//
// It switches itself on and off from the dates below (IST) and goes by when the
// guest BOOKS, not the date they are coming. The normal charge stays in
// booking_config (/admin/booking-config) and comes back on its own.
// Don't set that charge to 0 for the offer: the page would stop showing the offer.

export const NEW_YEAR_OFFER = {
  name: 'New Year Offer',
  startsAt: '2026-12-19T00:00:00+05:30',
  endsAt: '2027-01-02T00:00:00+05:30', // first moment it is over
  lastDay: '1 Jan',
  // The crossed-out price shown next to ₹0. Display only: the real charge is
  // booking_fee_inr in booking_config, and that is what returns after the offer.
  crossedOutPrice: 399,
};

export function newYearOfferOn(now: number = Date.now()): boolean {
  return now >= Date.parse(NEW_YEAR_OFFER.startsAt) && now < Date.parse(NEW_YEAR_OFFER.endsAt);
}

/** What a table booking costs right now: the usual charge, or 0 in the offer. */
export function tableBookingCharge(usual: number, now: number = Date.now()): number {
  return newYearOfferOn(now) ? 0 : usual;
}

/**
 * The 10-digit Indian mobile in what the guest typed ("+91 98765 43210",
 * "098765-43210"), or null. A free booking has no payment step to prove the
 * guest is real, and its QR only reaches them by SMS to a +91 number.
 */
export function indianMobile(raw: string | null | undefined): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
