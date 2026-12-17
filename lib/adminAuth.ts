import { createHash, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

// Server-side check for the /admin pages and the APIs behind them. The admin
// pages send the password they were given in the x-admin-key header.
//
// The password is ADMIN_PASSWORD (set it in Vercel), or the reception staff
// key INTERNAL_BOOKING_SECRET until that is set. It is never in the code: this
// repo is public. With neither set, every admin request is refused.
function password(): string {
  return process.env.ADMIN_PASSWORD || process.env.INTERNAL_BOOKING_SECRET || '';
}

const digest = (s: string) => createHash('sha256').update(s).digest();

export function isAdmin(req: NextRequest): boolean {
  const expected = password();
  const given = req.headers.get('x-admin-key') || '';
  if (!expected || !given) return false;
  return timingSafeEqual(digest(given), digest(expected));
}

// Returns a 401 response to send back, or null when the caller is staff.
export function adminOnly(req: NextRequest): NextResponse | null {
  if (isAdmin(req)) return null;
  return NextResponse.json(
    { success: false, error: 'Wrong admin password. Log out and sign in again.' },
    { status: 401 },
  );
}
