import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { createAdminLab, listAdminLabs } from '@/lib/admin/service';

export async function GET() {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const labs = await listAdminLabs();
  return NextResponse.json({ labs });
}

export async function POST(req: Request) {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const body = await req.json();
  const labId = String(body.labId || '').trim();
  const title = String(body.title || '').trim();

  if (!labId || !title) {
    return NextResponse.json({ error: 'labId and title are required.' }, { status: 400 });
  }

  const bundle = await createAdminLab({ labId, title, actor });
  return NextResponse.json(bundle, { status: 201 });
}
