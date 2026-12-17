import { NextRequest, NextResponse } from 'next/server';
import { adminOnly } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/admin/check: 200 if the x-admin-key header is the admin password.
// The sign-in box on the /admin pages uses it.
export async function GET(req: NextRequest) {
  return adminOnly(req) ?? NextResponse.json({ success: true });
}
