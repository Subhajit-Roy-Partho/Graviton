'use client';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from './types';
import { Store } from './store';
import { useRouter } from 'next/navigation';
import { useSession, signIn, signOut } from "next-auth/react";
import { SessionProvider } from "next-auth/react";

interface AuthContextType {
  user: User | null;
  login: (username: string) => Promise<void>;
  logout: () => void;
  isLoading: boolean;
  isMockAuth: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  login: async () => {},
  logout: () => {},
  isLoading: true,
  isMockAuth: false,
});

const USE_MOCK_AUTH = process.env.NEXT_PUBLIC_USE_MOCK_AUTH === 'true';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  if (USE_MOCK_AUTH) {
    return <MockAuthContent>{children}</MockAuthContent>;
  }
  return (
    <SessionProvider>
      <OIDCAuthContent>{children}</OIDCAuthContent>
    </SessionProvider>
  );
}

// ----------------------------------------------------------------------
// Mock Authentication Implementation (Original Logic)
// ----------------------------------------------------------------------
function MockAuthContent({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const currentUser = Store.getCurrentUser();
    setUser(currentUser);
    setIsLoading(false);
  }, []);

  const login = async (username: string) => {
    setIsLoading(true);
    const user = await Store.login(username);
    if (user) {
      setUser(user);
    } else {
      alert('User not found (try: student1, ta1, prof)');
    }
    setIsLoading(false);
  };

  const logout = () => {
    Store.logout();
    setUser(null);
    router.push('/');
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, isLoading, isMockAuth: true }}>
      {children}
    </AuthContext.Provider>
  );
}

// ----------------------------------------------------------------------
// OIDC Authentication Implementation (NextAuth)
// ----------------------------------------------------------------------
function OIDCAuthContent({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const [user, setUser] = useState<User | null>(null);
  const router = useRouter();
  const isLoading = status === "loading";

  useEffect(() => {
    if (session?.user) {
      const appUser: User = {
        id: (session.user as any).id || session.user.email || 'unknown',
        username: session.user.email || 'unknown',
        name: session.user.name || (session.user as any).given_name || (session.user as any).preferred_username || session.user.email || 'User',
        role: (session.user as any).role || 'student', 
        section: (session.user as any).section,
      };
      // Keep local store in sync
      Store.login(appUser.username).catch(() => {});
      setUser(appUser);
    } else {
      setUser(null);
    }
  }, [session]);

  const login = async () => {
    await signIn('oci');
  };

  const logout = async () => {
    // 1. Get ID Token from session (if available) before it's cleared
    const idToken = (session as any)?.id_token;
    
    // 2. Clear local session tokens
    await signOut({ redirect: false });
    
    // 3. Redirect to Server-Side Route for OCI Logout, passing the token
    let logoutUrl = '/api/auth/federated-logout';
    if (idToken) {
      logoutUrl += `?id_token_hint=${encodeURIComponent(idToken)}`;
    }
    window.location.href = logoutUrl;
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, isLoading, isMockAuth: false }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
