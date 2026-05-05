import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/admin/auth';
import { getPublishedLab } from '@/lib/admin/service';

interface RouteParams {
  params: Promise<{ labId: string }>;
}

export async function GET(_req: Request, { params }: RouteParams) {
  const { response } = await getAuthenticatedUser();
  if (response) {
    return response;
  }

  const { labId } = await params;
  const lab = await getPublishedLab(labId);
  if (!lab) {
    return NextResponse.json({ error: 'Lab not found' }, { status: 404 });
  }

  return NextResponse.json(lab);
}
