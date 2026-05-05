import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { uploadLabSyllabus } from '@/lib/admin/service';

interface RouteParams {
  params: Promise<{ labId: string }>;
}

export async function POST(req: Request, { params }: RouteParams) {
  const { actor, response } = await getAdminActor();
  if (response || !actor) {
    return response;
  }

  const { labId } = await params;
  const formData = await req.formData();
  const file = formData.get('file');

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'A file upload is required.' }, { status: 400 });
  }

  const syllabus = await uploadLabSyllabus({
    labId,
    actor,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    content: await file.arrayBuffer(),
  });

  return NextResponse.json({ syllabus }, { status: 201 });
}
