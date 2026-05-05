import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { uploadLabAsset } from '@/lib/admin/service';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'application/yaml',
  'text/yaml',
]);
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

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

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: 'File exceeds the 50 MB size limit.' }, { status: 413 });
  }

  const mimeType = file.type || 'application/octet-stream';
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json({ error: 'File type not allowed.' }, { status: 415 });
  }

  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');

  const asset = await uploadLabAsset({
    labId,
    actor,
    fileName: safeFileName,
    mimeType,
    content: await file.arrayBuffer(),
    entityType: (formData.get('entityType') as 'rubric' | 'worksheet' | 'question' | 'syllabus' | null) || 'rubric',
    entityId: formData.get('entityId') ? String(formData.get('entityId')) : null,
    metadata: formData.get('metadata') ? JSON.parse(String(formData.get('metadata'))) : {},
  });

  return NextResponse.json({ asset }, { status: 201 });
}
