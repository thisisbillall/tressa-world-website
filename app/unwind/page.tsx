import VenuePage, { venueMetadata } from '@/components/VenuePage';

// Booking settings are read from the database; refresh hourly.
export const revalidate = 3600;

export const metadata = venueMetadata('unwind');

export default function Page() {
  return <VenuePage venue="unwind" />;
}
