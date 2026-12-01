import type { Metadata } from 'next';

// Staff-only pages: keep them out of search results. next.config.js also sends
// an X-Robots-Tag header for these paths.
export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
