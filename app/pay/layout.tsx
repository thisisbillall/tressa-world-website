import type { Metadata } from 'next';

// Personal payment links sent by SMS: never index them. next.config.js also
// sends an X-Robots-Tag header for these paths.
export const metadata: Metadata = {
  title: 'Complete your payment',
  robots: { index: false, follow: false, nocache: true },
};

export default function PayLayout({ children }: { children: React.ReactNode }) {
  return children;
}
