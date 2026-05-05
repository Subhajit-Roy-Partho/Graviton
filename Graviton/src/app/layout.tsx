import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from 'next/font/google';
import './globals.css';
import '@excalidraw/excalidraw/index.css';
import StoreInitializer from '@/components/StoreInitializer';
import Navbar from '@/components/Navbar';
import AppShellMain from '@/components/AppShellMain';
import { AuthProvider } from '@/lib/AuthContext';
import { ThemeProvider } from '@/lib/ThemeContext';
import { AuthSyncObserver } from '@/components/AuthSyncObserver';

export const metadata: Metadata = {
  title: 'Graviton | ASU Physics Labs',
  description: 'Internal tool for Arizona State University physics lab worksheets, submissions, grading, and lab authoring.',
};

const uiSans = IBM_Plex_Sans({
  subsets: ['latin'],
  variable: '--font-ui-sans',
  weight: ['400', '500', '600', '700'],
});

const uiMono = IBM_Plex_Mono({
  subsets: ['latin'],
  variable: '--font-ui-mono',
  weight: ['400', '500', '600'],
});

const displaySerif = Newsreader({
  subsets: ['latin'],
  variable: '--font-display',
  weight: ['500', '600', '700'],
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${uiSans.variable} ${uiMono.variable} ${displaySerif.variable}`}>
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
