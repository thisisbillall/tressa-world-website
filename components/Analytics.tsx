'use client';
import { useEffect } from 'react';
import { initAnalytics } from '@/lib/analytics';

// Starts visitor analytics once per page load (see lib/analytics.ts).
export default function Analytics() {
  useEffect(() => {
    initAnalytics();
  }, []);
  return null;
}
