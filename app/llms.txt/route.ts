// /llms.txt: a plain-text summary of TRESSA World for AI assistants and
// answer engines (https://llmstxt.org). Built from the same sources as the
// pages (lib/seo.ts, lib/venuePages.ts, lib/faqs.ts), so it can't drift from
// what the site says.

import { SITE, fullAddress } from '@/lib/seo';
import { VENUES, VENUE_ORDER, hoursLines } from '@/lib/venuePages';
import { HOME_FAQS } from '@/lib/faqs';

export const dynamic = 'force-static';

export function GET() {
  const b = SITE.business;
  const spaces = VENUE_ORDER.map((k) => {
    const v = VENUES[k];
    const cover = v.coverCharge ? ' A per-guest cover charge is added to the bill at the venue.' : ' No cover charge.';
    return `- [${v.name}](${SITE.url}${v.path}): ${v.kind}. ${v.about} Hours: ${hoursLines(v).join('; ')}.${cover}`;
  });

  const text = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.name} is a rooftop lounge (The Sky), family restaurant (Soul), bar (Unwind) and luxury suites (Aura Suites), all at one address in ${b.neighborhood}, ${b.city}.`,
    '',
    '## Contact',
    '',
    `- Address: ${fullAddress()}, ${b.countryName}`,
    `- Directions: ${b.mapUrl}`,
    `- Phone and WhatsApp: ${b.phoneDisplay}`,
    `- Email: ${b.email}`,
    '',
    '## Spaces',
    '',
    ...spaces,
    `- [Aura Suites](${SITE.url}/suites): luxury rooms, booked online with live availability and rates.`,
    '',
    '## Booking',
    '',
    `- [Book a table](${SITE.url}/booking): Soul, The Sky or Unwind, with a ₹99 booking charge that is redeemed against the bill.`,
    `- [Book a suite](${SITE.url}/suites)`,
    `- [Booking terms and refund policy](${SITE.url}/terms)`,
    '',
    '## Questions guests ask',
    '',
    ...HOME_FAQS.flatMap((f) => [`### ${f.q}`, '', f.a, '']),
  ].join('\n');

  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
