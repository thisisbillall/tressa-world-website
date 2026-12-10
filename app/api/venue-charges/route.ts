import { NextResponse } from 'next/server';
import { queryMany } from '@/lib/db';
import { guardDbConfigured, jsonError } from '@/lib/apiError';
import { noDashes } from '@/lib/noDashes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/venue-charges — list per-venue cover charges for the booking form.
export async function GET() {
  const dbGuard = guardDbConfigured();
  if (dbGuard) return dbGuard;

  try {
    const rows = await queryMany(
      `SELECT venue, price_per_person, description, is_active
         FROM venue_charges
        WHERE is_active = TRUE
        ORDER BY venue ASC`,
    );
    const data = rows.map((r: any) => ({ ...r, description: r.description && noDashes(String(r.description)) }));
    return NextResponse.json({ success: true, data });
  } catch (e) {
    return jsonError(e);
  }
}
