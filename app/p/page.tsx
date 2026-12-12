import type { Metadata } from 'next';
import PropertyPage, { type PropertyParams } from '@/components/PropertyPage';

// Short link for the property SMS: tressaworld.com/p?n=Sunil&m=9822011122
// opens the same form as /properties with the name and mobile filled in, and
// marks the lead as coming from SMS. No redirect, so it loads in one hop on
// slow mobile data.
export const metadata: Metadata = {
  title: 'Share your property',
  description: 'Thank you for proposing your property to Tressa. Share photos, size and terms here so we can get back to you faster.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/properties' },
};

export default function ShortPropertyLink({ searchParams }: { searchParams: PropertyParams }) {
  return <PropertyPage searchParams={searchParams} defaultSrc="sms" />;
}
