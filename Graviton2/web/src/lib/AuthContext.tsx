'use client';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from './types';
import { Store } from './store';
import { useRouter } from 'next/navigation';
import { useSession, signIn, signOut } from "next-auth/react";
import { SessionProvider } from "next-auth/react";

interface AuthContextType {
  user: User | null;
  login: (username: string, password?: string) => Promise<void>;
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
      <PasswordAuthContent>{children}</PasswordAuthContent>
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
// Password Authentication Implementation (NextAuth with Credentials)
// ----------------------------------------------------------------------
function PasswordAuthContent({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const [user, setUser] = useState<User | null>(null);
  const router = useRouter();
  
  const isLoading = status === "loading";

  // Memoize the user object from session
  const memoizedUser = React.useMemo(() => {
    if (session?.user) {
      const appUser: User = {
        id: (session.user as any).id || session.user.email || 'unknown',
        username: (session.user as any).username || session.user.email || 'unknown',
        name: session.user.name || 'User',
        role: (session.user as any).role || 'student', 
        section: (session.user as any).section,
      };
      return appUser;
    }
    return null;
  }, [session]);

  useEffect(() => {
    setUser(memoizedUser);
  }, [memoizedUser]);

  const login = async (username: string, password?: string) => {
    // Handle guest login via NextAuth with special guest credential
    if (username === 'guest') {
      const result = await signIn('credentials', {
        username: 'guest',
        password: 'guest', // Special guest password
        redirect: false,
      });

      if (result?.error) {
        throw new Error(result.error);
      }
      return;
    }

    // Regular password authentication
    if (!password) {
      throw new Error("Password is required");
    }

    const result = await signIn('credentials', {
      username,
      password,
      redirect: false,
    });

    if (result?.error) {
      throw new Error(result.error);
    }
  };

  const logout = async () => {
    await signOut({ redirect: false });
    router.push('/');
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, isLoading, isMockAuth: false }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
