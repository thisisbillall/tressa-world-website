import type { Metadata } from 'next';
import PropertyForm from '@/components/PropertyForm';

// People who answered Tressa's Facebook or Instagram property ad get this link by
// SMS and share full details here. Submissions are saved by the staff app
// (app.tressaworld.com) into its database and reviewed under Dashboard > Properties.
export const metadata: Metadata = {
  title: 'Share your property',
  description: 'Thank you for proposing your property to Tressa. Share photos, size and terms here so we can get back to you faster.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/properties' },
};

const API_BASE = (process.env.NEXT_PUBLIC_PROPERTY_API_URL || 'https://app.tressaworld.com').replace(/\/+$/, '');

// tressaworld.com/properties?name=Sunil&phone=9822011122&src=sms pre-fills step 1.
export default function PropertiesPage({
  searchParams,
}: {
  searchParams: { name?: string; phone?: string; src?: string };
}) {
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  return (
    <PropertyForm
      apiBase={API_BASE}
      prefill={{ name: s(searchParams.name, 120), phone: s(searchParams.phone, 20), src: s(searchParams.src, 40) || 'website' }}
    />
  );
}
