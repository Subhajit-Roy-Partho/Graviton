import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { getAdminLabBundle, saveLabDraft } from '@/lib/admin/service';

interface RouteParams {
  params: Promise<{ labId: string }>;
}

export async function GET(_req: Request, { params }: RouteParams) {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const { labId } = await params;
  const bundle = await getAdminLabBundle(labId);
  return NextResponse.json(bundle);
}

export async function PUT(req: Request, { params }: RouteParams) {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const { labId } = await params;
  const body = await req.json();
  const bundle = await saveLabDraft(labId, body, actor);
  return NextResponse.json(bundle);
}
