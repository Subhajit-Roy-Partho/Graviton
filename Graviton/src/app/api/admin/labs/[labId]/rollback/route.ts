import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { rollbackLab } from '@/lib/admin/service';

interface RouteParams {
  params: Promise<{ labId: string }>;
}

export async function POST(req: Request, { params }: RouteParams) {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const { labId } = await params;
  const body = await req.json().catch(() => ({}));
  const bundle = await rollbackLab(labId, actor, body.targetWorksheetVersionId || null);
  return NextResponse.json(bundle);
}
