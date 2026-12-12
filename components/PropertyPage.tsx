import PropertyForm from '@/components/PropertyForm';

// Shared by tressaworld.com/properties and the SMS short link tressaworld.com/p.
// Long form: ?name=Sunil&phone=9822011122&src=sms
// Short form for SMS, where every character counts: ?n=Sunil&m=9822011122
export type PropertyParams = { name?: string; phone?: string; src?: string; n?: string; m?: string };

const API_BASE = (process.env.NEXT_PUBLIC_PROPERTY_API_URL || 'https://app.tressaworld.com').replace(/\/+$/, '');

export default function PropertyPage({ searchParams, defaultSrc }: { searchParams: PropertyParams; defaultSrc: string }) {
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  return (
    <PropertyForm
      apiBase={API_BASE}
      prefill={{
        name: s(searchParams.name || searchParams.n, 120),
        phone: s(searchParams.phone || searchParams.m, 20),
        src: s(searchParams.src, 40) || defaultSrc,
      }}
    />
  );
}
