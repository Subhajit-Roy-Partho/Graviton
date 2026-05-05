import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/admin/auth';
import { uploadLabSyllabus } from '@/lib/admin/service';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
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
    return NextResponse.json({ error: 'File type not allowed. Only PDF and Word documents are accepted.' }, { status: 415 });
  }

  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');

  const syllabus = await uploadLabSyllabus({
    labId,
    actor,
    fileName: safeFileName,
    mimeType,
    content: await file.arrayBuffer(),
  });

  return NextResponse.json({ syllabus }, { status: 201 });
}
