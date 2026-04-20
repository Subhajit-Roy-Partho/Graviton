import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { publishLabDraft } from '@/lib/admin/service';

interface RouteParams {
  params: Promise<{ labId: string }>;
}

export async function POST(_req: Request, { params }: RouteParams) {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const { labId } = await params;
  const bundle = await publishLabDraft(labId, actor);
  return NextResponse.json(bundle);
}
