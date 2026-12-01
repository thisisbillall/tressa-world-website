import type { Metadata } from 'next';

// Staff-only pages: keep them out of search results. next.config.js also sends
// an X-Robots-Tag header for these paths.
export const metadata: Metadata = {
  title: 'Staff',
  robots: { index: false, follow: false, nocache: true },
};

export default function InternalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
