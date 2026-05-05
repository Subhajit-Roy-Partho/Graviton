import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { uploadLabAsset } from '@/lib/admin/service';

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

  const asset = await uploadLabAsset({
    labId,
    actor,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    content: await file.arrayBuffer(),
    entityType: (formData.get('entityType') as 'rubric' | 'worksheet' | 'question' | 'syllabus' | null) || 'rubric',
    entityId: formData.get('entityId') ? String(formData.get('entityId')) : null,
    metadata: formData.get('metadata') ? JSON.parse(String(formData.get('metadata'))) : {},
  });

  return NextResponse.json({ asset }, { status: 201 });
}
