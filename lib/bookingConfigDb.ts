// Server-only DB fetchers for booking_config.
//
// Anything that imports this file pulls in `pg` via ./db, so it must NEVER be
// imported from a client component. Use lib/bookingConfig.ts (types + pure
// helpers) on the client side instead.

import { queryMany, queryOne } from './db';
import {
  FALLBACK_CONFIG,
  normaliseConfigRow,
  type BookingConfig,
  type BookingVenue,
} from './bookingConfig';

const SELECT_COLS = `
  venue, booking_fee_inr, discount_percent, start_hhmm, end_hhmm,
  step_min, code_grace_min, enabled, disabled_reason, priority_windows
`;

export async function getBookingConfig(venue: BookingVenue): Promise<BookingConfig | null> {
  const row = await queryOne<any>(
    `SELECT ${SELECT_COLS} FROM booking_config WHERE venue = $1`,
    [venue],
  );
  return row ? normaliseConfigRow(row) : null;
}

export async function listBookingConfigs(): Promise<BookingConfig[]> {
  const rows = await queryMany<any>(
    `SELECT ${SELECT_COLS} FROM booking_config ORDER BY venue ASC`,
  );
  return rows.map(normaliseConfigRow);
}

// For server-rendered pages: the venue's live config, or the static fallback
// when the database isn't configured or can't be reached (e.g. during a build
// without DB access), so a page never fails to render over it.
export async function getBookingConfigOrFallback(venue: BookingVenue): Promise<BookingConfig> {
  const fallback: BookingConfig = { ...FALLBACK_CONFIG, venue };
  if (!process.env.DATABASE_URL) return fallback;
  try {
    return (await getBookingConfig(venue)) ?? fallback;
  } catch (err) {
    console.error('[bookingConfig]', venue, (err as Error)?.message || err);
    return fallback;
  }
}
