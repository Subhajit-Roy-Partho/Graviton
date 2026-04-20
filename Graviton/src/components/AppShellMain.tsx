'use client';

import { usePathname } from 'next/navigation';

export default function AppShellMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith('/admin');

  return <main>{children}</main>;
}
