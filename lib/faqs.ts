// The home page FAQ. One list feeds both the visible "Good to Know" section
// (components/FAQ.tsx, via DEFAULT_CONTENT in lib/siteContent.ts) and the
// FAQPage data search engines read (DEFAULT_FAQS in lib/jsonld.ts), so the
// two always say the same thing. Plain module: safe to import on the client.
//
// Booking times and the fee here should match /admin/booking-config. The
// Exclusive windows are left to the booking page, which reads them live.

import { SITE, fullAddress } from './seo';

export const HOME_FAQS: { id: string; q: string; a: string }[] = [
  {
    id: 'f1',
    q: 'How do I book a table at TRESSA?',
    a: 'Go to the Book page, choose Soul (restaurant), The Sky (rooftop) or Unwind (bar), pick a date and any 15-minute time from 11:00 AM (until 12:00 AM at Soul and The Sky, 11:00 PM at Unwind), and confirm with your contact details. You pay a ₹99 booking charge online and get a QR and booking code by SMS.',
  },
  {
    id: 'f2',
    q: 'What times can I book a table for?',
    a: 'Any 15-minute time from 11:00 AM: until 12:00 AM (midnight) at Soul and The Sky, and until 11:00 PM at Unwind. Book a time inside an Exclusive window for 10% off your total bill via Tressa Pay; the Book page shows the current windows.',
  },
  {
    id: 'f3',
    q: 'How much is the booking charge?',
    a: '₹99 per booking. It is the only thing you pay online, and the full ₹99 is redeemed against your bill at the venue.',
  },
  {
    id: 'f4',
    q: 'Is there a cover charge?',
    a: 'Only at The Sky (rooftop). A per-guest cover charge is added to your bill at the venue; it is not collected when you book. Soul and Unwind have no cover charge.',
  },
  {
    id: 'f5',
    q: 'Can I book a luxury suite online?',
    a: 'Yes. Aura Suites can be booked online on the Suites page, with live availability and rates for your dates.',
  },
  {
    id: 'f6',
    q: 'Where is TRESSA World located?',
    a: `${SITE.name} is at ${fullAddress()}. The Sky, Soul, Unwind and Aura Suites are all at this one address.`,
  },
  {
    id: 'f7',
    q: 'Do you host private events or banquets?',
    a: `Yes. We host private dining, corporate events, weddings and banquets. Call ${SITE.business.phoneDisplay} for a tailored proposal.`,
  },
  {
    id: 'f8',
    q: 'Is TRESSA World family friendly?',
    a: 'Yes. Soul, our family restaurant, is made for guests of all ages, with a kids menu and high chairs.',
  },
  {
    id: 'f9',
    q: 'Do you have vegetarian options?',
    a: 'Yes. There is a wide choice of vegetarian dishes, each marked as vegetarian on the menu.',
  },
];
