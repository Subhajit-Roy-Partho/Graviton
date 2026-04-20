'use client';

import { use } from 'react';
import { AdminLabEditor } from '@/components/admin/AdminLabEditor';

interface PageProps {
  params: Promise<{ labId: string }>;
}

export default function AdminLabPage({ params }: PageProps) {
  const { labId } = use(params);
  return <AdminLabEditor labId={labId} />;
}
