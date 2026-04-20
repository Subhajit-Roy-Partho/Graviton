import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { getAdminLabHistory } from '@/lib/admin/service';

interface RouteParams {
  params: Promise<{ labId: string }>;
}

export async function GET(_req: Request, { params }: RouteParams) {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const { labId } = await params;
  const history = await getAdminLabHistory(labId);
  return NextResponse.json(history);
}
