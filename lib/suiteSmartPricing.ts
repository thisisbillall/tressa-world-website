// Smart pricing: a suite's nightly price goes up as the hotel fills.
//
// The rule itself lives in the database (suite_nightly_rates, sql/029), so this
// site and the management app always quote the same price for the same night.
// This file only asks it. Base prices are never changed — each night is priced
// from the room type's base at the moment of quoting or booking.
//
// Until sql/029 is applied the function doesn't exist, and every night simply
// prices at base, exactly as before.

import { pool } from './db';

export type NightRate = {
  night: string;   // YYYY-MM-DD
  sold: number;    // rooms already sold across the hotel that night
  percent: number; // raise applied (0 when none)
  base: number;    // the type's base price
  rate: number;    // what this night sells at (pre-offer, pre-GST)
};

type Db = { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Every night of [checkIn, checkOut) as YYYY-MM-DD, worked out in UTC. */
export function nightsOf(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  const [y, m, d] = checkIn.split('-').map(Number);
  const end = checkOut;
  const dt = new Date(Date.UTC(y, m - 1, d));
  for (let i = 0; i < 400; i++) {
    const iso = dt.toISOString().slice(0, 10);
    if (iso >= end) break;
    out.push(iso);
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return out;
}

/** Every night at base: what pricing looks like with smart pricing off. */
export function plainRates(base: number, checkIn: string, checkOut: string): NightRate[] {
  const b = Number(base) || 0;
  return nightsOf(checkIn, checkOut).map((night) => ({ night, sold: 0, percent: 0, base: b, rate: b }));
}

// Remembered once seen, so a running server stops asking after migration 029.
let installed = false;

/** True once sql/029 is applied (the pricing function exists). */
export async function smartPricingInstalled(db: Db = pool): Promise<boolean> {
  if (installed) return true;
  const { rows } = await db.query(
    `SELECT to_regprocedure('suite_nightly_rates(text,numeric,date,date)') IS NOT NULL AS ok`,
  );
  installed = rows[0]?.ok === true;
  return installed;
}

/** The price of each night of a stay for one room type. */
export async function nightlyRates(
  type: string,
  base: number,
  checkIn: string,
  checkOut: string,
  db: Db = pool,
): Promise<NightRate[]> {
  if (!(await smartPricingInstalled(db))) return plainRates(base, checkIn, checkOut);
  const { rows } = await db.query(
    `SELECT to_char(night, 'YYYY-MM-DD') AS night, sold,
            percent::float8 AS percent, base::float8 AS base, rate::float8 AS rate
       FROM suite_nightly_rates($1, $2::numeric, $3::date, $4::date)`,
    [type, Number(base) || 0, checkIn, checkOut],
  );
  return rows.map((r) => ({
    night: r.night,
    sold: Number(r.sold) || 0,
    percent: Number(r.percent) || 0,
    base: Number(r.base) || 0,
    rate: Number(r.rate) || 0,
  }));
}

/** The whole stay's room charge for one room, before offer and GST. */
export const stayBase = (rates: NightRate[]) => round2(rates.reduce((s, r) => s + r.rate, 0));

/** What is saved on the booking row (suite_bookings.nightly_rates). */
export const ratesForBooking = (rates: NightRate[]) =>
  rates.map(({ night, rate, percent, sold }) => ({ night, rate, percent, sold }));
