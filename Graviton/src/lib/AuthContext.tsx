'use client';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from './types';
import { Store } from './store';
import { useRouter } from 'next/navigation';
import { getSession, signIn, signOut } from 'next-auth/react';
import { encodeMockAuthUser, MOCK_AUTH_COOKIE } from './mockAuth';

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
  return <PasswordAuthContent>{children}</PasswordAuthContent>;
}

// ----------------------------------------------------------------------
// Mock Authentication Implementation (Original Logic)
// ----------------------------------------------------------------------
function MockAuthContent({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const writeMockCookie = (nextUser: User | null) => {
    if (typeof document === 'undefined') {
      return;
    }

    if (!nextUser) {
      document.cookie = `${MOCK_AUTH_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
      return;
    }

    const expires = new Date();
    expires.setTime(expires.getTime() + 7 * 24 * 60 * 60 * 1000);
    document.cookie = `${MOCK_AUTH_COOKIE}=${encodeMockAuthUser({
      id: nextUser.id,
      username: nextUser.username,
      name: nextUser.name,
      role: nextUser.role,
      section: nextUser.section,
    })}; expires=${expires.toUTCString()}; path=/; SameSite=Lax`;
  };

  useEffect(() => {
    const currentUser = Store.getCurrentUser();
    setUser(currentUser);
    writeMockCookie(currentUser);
    setIsLoading(false);
  }, []);

  const login = async (username: string) => {
    setIsLoading(true);
    const user = await Store.login(username);
    if (user) {
      setUser(user);
      writeMockCookie(user);
    } else {
      alert('User not found (try: student1, ta1, prof)');
    }
    setIsLoading(false);
  };

  const logout = () => {
    Store.logout();
    setUser(null);
    writeMockCookie(null);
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
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    let isActive = true;

    async function loadSession() {
      try {
        const session = await getSession();
        if (!isActive) {
          return;
        }

        const sessionUser = session?.user as
          | {
              id?: string;
              email?: string | null;
              name?: string | null;
              role?: User['role'];
              section?: string;
              username?: string;
            }
          | undefined;

        if (!sessionUser) {
          setUser(null);
          setIsLoading(false);
          return;
        }

        setUser({
          id: sessionUser.id || sessionUser.email || 'unknown',
          username: sessionUser.username || sessionUser.email || 'unknown',
          name: sessionUser.name || 'User',
          role: sessionUser.role || 'student',
          section: sessionUser.section,
        });
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    loadSession();

    return () => {
      isActive = false;
    };
  }, []);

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

    const session = await getSession();
    const sessionUser = session?.user as
      | {
          id?: string;
          email?: string | null;
          name?: string | null;
          role?: User['role'];
          section?: string;
          username?: string;
        }
      | undefined;

    if (sessionUser) {
      setUser({
        id: sessionUser.id || sessionUser.email || 'unknown',
        username: sessionUser.username || sessionUser.email || 'unknown',
        name: sessionUser.name || 'User',
        role: sessionUser.role || 'student',
        section: sessionUser.section,
      });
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
