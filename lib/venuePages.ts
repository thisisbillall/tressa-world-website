// Content for the indexable venue pages (/sky, /soul, /unwind). Copy here only
// restates facts the site already publishes (home page spaces, footer hours,
// booking terms, contact details); booking times are computed from live data
// in components/VenuePage.tsx, so they can't drift.

import { SITE } from './seo';
import { getVenueImages, type BrandImage, type VenueSlug } from './brandImages';
import { formatBookingTime } from './venueConfig';
import type { BookingVenue } from './bookingConfig';

export type VenueKey = 'sky' | 'soul' | 'unwind';

export type VenueDef = {
  key: VenueKey;
  path: `/${VenueKey}`;
  name: string;            // "The Sky"
  kind: string;            // "Rooftop Lounge"
  tagline: string;
  intro: string;           // first paragraph, the home page's own line
  about: string;           // second paragraph
  hoursName: 'Restaurant' | 'Rooftop' | 'Bar'; // key into SITE.business.openingHours
  bookingVenue: Exclude<BookingVenue, 'suite'>; // /booking?venue=… and booking_config
  coverCharge: boolean;
  schemaType: 'Restaurant' | 'BarOrPub';
  metaTitle: string;
  metaDescription: string;
};

export const VENUES: Record<VenueKey, VenueDef> = {
  sky: {
    key: 'sky',
    path: '/sky',
    name: 'The Sky',
    kind: 'Rooftop Lounge',
    tagline: 'Skyline. Stars. Stories.',
    intro: 'Unwind above the city with cocktails, live acoustics and a view that never sleeps.',
    about:
      'The Sky is the open-air rooftop lounge at TRESSA World in Pimple Saudagar, Pune, with its own kitchen and bar, live acoustics and a view of the city skyline.',
    hoursName: 'Rooftop',
    bookingVenue: 'rooftop',
    coverCharge: true,
    schemaType: 'BarOrPub',
    metaTitle: 'The Sky Rooftop Lounge, Pimple Saudagar: Hours & Table Booking',
    metaDescription:
      'The Sky is the open-air rooftop lounge at TRESSA World, Pimple Saudagar, Pune: cocktails, live acoustics and its own kitchen. See opening hours and book a table online.',
  },
  soul: {
    key: 'soul',
    path: '/soul',
    name: 'Soul',
    kind: 'Family Restaurant',
    tagline: 'Warmth on every plate.',
    intro: 'A global menu served with the heart of a home kitchen, designed for every generation.',
    about:
      'Soul is the family restaurant at TRESSA World in Pimple Saudagar, Pune: family friendly, with high chairs and room for every generation at the table.',
    hoursName: 'Restaurant',
    bookingVenue: 'restaurant',
    coverCharge: false,
    schemaType: 'Restaurant',
    metaTitle: 'Soul Family Restaurant, Pimple Saudagar: Hours & Table Booking',
    metaDescription:
      'Soul is the family restaurant at TRESSA World, Pimple Saudagar, Pune, made for every generation. See opening hours and book a table online.',
  },
  unwind: {
    key: 'unwind',
    path: '/unwind',
    name: 'Unwind',
    kind: 'Bar',
    tagline: 'Spirits, elevated.',
    intro: 'Rare labels, house-aged infusions and bartenders who remember your drink.',
    about:
      'Unwind is the signature bar at TRESSA World in Pimple Saudagar, Pune: signature cocktails, rare labels and house-aged infusions.',
    hoursName: 'Bar',
    bookingVenue: 'bar',
    coverCharge: false,
    schemaType: 'BarOrPub',
    metaTitle: 'Unwind Bar, Pimple Saudagar: Hours & Table Booking',
    metaDescription:
      'Unwind is the signature bar at TRESSA World, Pimple Saudagar, Pune: signature cocktails and rare labels. See opening hours and book a table online.',
  },
};

export const VENUE_ORDER: VenueKey[] = ['sky', 'soul', 'unwind'];

export function venueImages(key: VenueKey): BrandImage[] {
  return getVenueImages(key as VenueSlug);
}

/* ------------------------------------------------------------------ hours */

const DAY_NAMES: Record<string, string> = {
  Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun',
};

function dayLabel(days: string[]): string {
  const set = [...days].sort().join(',');
  if (days.length === 7) return 'Daily';
  if (set === ['Mo', 'Tu', 'We', 'Th', 'Su'].sort().join(',')) return 'Sun-Thu';
  if (set === ['Fr', 'Sa'].sort().join(',')) return 'Fri & Sat';
  return days.map((d) => DAY_NAMES[d] ?? d).join(', ');
}

export function hoursFor(def: VenueDef) {
  return SITE.business.openingHours.filter((h) => h.name === def.hoursName);
}

/** ["Daily · 11:00 AM – 12:00 AM"] or ["Sun–Thu · 11:00 AM – 11:30 PM", "Fri & Sat · …"] */
export function hoursLines(def: VenueDef): string[] {
  return hoursFor(def).map(
    (h) => `${dayLabel(h.days)} · ${formatBookingTime(h.opens)} to ${formatBookingTime(h.closes)}`,
  );
}

/** One sentence for FAQs: "open daily from 11:00 AM to 12:00 AM". */
export function hoursSentence(def: VenueDef): string {
  const parts = hoursFor(def).map((h) => {
    const d = dayLabel(h.days);
    const when = d === 'Daily' ? 'daily' : `${d.replace('&', 'and')}`;
    return `${when} from ${formatBookingTime(h.opens)} to ${formatBookingTime(h.closes)}`;
  });
  return `open ${parts.join(', and ')}`;
}
