import type { Metadata } from 'next';
import OfferClient from './OfferClient';
import SiteSnow from '@/components/christmas/SiteSnow';
import { SITE } from '@/lib/seo';

// CHRISTMAS THEME: the festive showcase page. A single screen (no scrolling)
// with TRESSA's Christmas photos and two ways in: book a table or a suite.
// It names no specific offer on purpose. To take it down after the season,
// delete the app/offer folder and public/images/christmas/offer/, and remove
// 'offer' from HIDE_CHAT_ON in components/ChatWidget.tsx.

const title = 'Christmas at TRESSA | Festive Dining & Stays in Pune';
const description =
  'TRESSA is dressed for Christmas. Book a festive table or a stay in our Aura Suites this season and unlock our best festive offers.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${SITE.url}/offer` },
  openGraph: {
    type: 'website',
    url: `${SITE.url}/offer`,
    title,
    description,
    siteName: SITE.name,
    locale: SITE.defaultLocale,
    images: [{ url: `${SITE.url}/images/christmas/offer/entrance.webp`, width: 720, height: 1279, alt: 'The TRESSA entrance lit up for Christmas' }]
  },
  twitter: { card: 'summary_large_image', title, description }
};

export default function OfferPage() {
  return (
    <>
      <OfferClient />
      <SiteSnow />
    </>
  );
}
