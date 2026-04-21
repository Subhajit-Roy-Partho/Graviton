import type { Metadata } from 'next';
import './globals.css';
import '@excalidraw/excalidraw/index.css';
import StoreInitializer from '@/components/StoreInitializer';
import Navbar from '@/components/Navbar';
import AppShellMain from '@/components/AppShellMain';
import { AuthProvider } from '@/lib/AuthContext';
import { ThemeProvider } from '@/lib/ThemeContext';
import { AuthSyncObserver } from '@/components/AuthSyncObserver';

export const metadata: Metadata = {
  title: 'Graviton | Physics Labs',
  description: 'Next-gen platform for physics lab submissions',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <StoreInitializer />
        <AuthProvider>
          <ThemeProvider>
            <AuthSyncObserver />
            <Navbar />
            <AppShellMain>{children}</AppShellMain>
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
