import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/admin/auth';
import { listPublishedLabs } from '@/lib/admin/service';

export async function GET() {
  const { response } = await getAuthenticatedUser();
  if (response) {
    return response;
  }

  const labs = await listPublishedLabs();
  return NextResponse.json({ labs });
}
