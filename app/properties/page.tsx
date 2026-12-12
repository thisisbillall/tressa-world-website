import type { Metadata } from 'next';
import PropertyPage, { type PropertyParams } from '@/components/PropertyPage';

// People who answered Tressa's Facebook or Instagram property ad get this link by
// SMS and share full details here. Submissions are saved by the staff app
// (app.tressaworld.com) into its database and reviewed under Dashboard > Properties.
export const metadata: Metadata = {
  title: 'Share your property',
  description: 'Thank you for proposing your property to Tressa. Share photos, size and terms here so we can get back to you faster.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/properties' },
};

// tressaworld.com/properties?name=Sunil&phone=9822011122&src=sms pre-fills step 1.
// The SMS uses the shorter tressaworld.com/p?n=Sunil&m=9822011122 (app/p/page.tsx).
export default function PropertiesPage({ searchParams }: { searchParams: PropertyParams }) {
  return <PropertyPage searchParams={searchParams} defaultSrc="website" />;
}
