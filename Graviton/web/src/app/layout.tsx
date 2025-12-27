import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import StoreInitializer from '@/components/StoreInitializer';
import Navbar from '@/components/Navbar';
import { AuthProvider } from '@/lib/AuthContext';

const inter = Inter({ subsets: ['latin'] });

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
      <body className={inter.className}>
        <StoreInitializer />
        <AuthProvider>
          <Navbar />
          <main className="container">
            {children}
          </main>
        </AuthProvider>
      </body>
    </html>
  );
}
