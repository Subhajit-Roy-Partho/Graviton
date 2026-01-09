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
  guestLogin: (name: string, id: string) => void;
  logout: () => void;
  isLoading: boolean;
  isMockAuth: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  login: async () => {},
  guestLogin: () => {},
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

  const guestLogin = (name: string, id: string) => {
    const guest: User = {
      id,
      username: id,
      name,
      role: 'student',
      section: 'Guest'
    };
    Store.login(id).catch(() => {}); // Attempt to sync if store supports it
    setUser(guest);
  };

  const logout = () => {
    Store.logout();
    setUser(null);
    router.push('/');
  };

  return (
    <AuthContext.Provider value={{ user, login, guestLogin, logout, isLoading, isMockAuth: true }}>
      {children}
    </AuthContext.Provider>
  );
}

// ----------------------------------------------------------------------
// OIDC Authentication Implementation (NextAuth) -> Adjusted for Guest Support
// ----------------------------------------------------------------------
function OIDCAuthContent({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const [guestUser, setGuestUser] = useState<User | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const router = useRouter();
  
  // Loading if session is loading AND we don't have a guest user
  const isLoading = status === "loading" && !guestUser;

  // Restore guest user from localStorage on mount
  useEffect(() => {
    const storedGuest = localStorage.getItem('graviton_guest_user');
    if (storedGuest) {
      try {
        const parsedGuest = JSON.parse(storedGuest);
        setGuestUser(parsedGuest);
      } catch (e) {
        console.error('Failed to parse guest user from localStorage', e);
        localStorage.removeItem('graviton_guest_user');
      }
    }
  }, []);

  // Memoize the user object to prevent effect loops in consumers
  const memoizedUser = React.useMemo(() => {
    if (session?.user) {
      const appUser: User = {
        id: (session.user as any).id || session.user.email || 'unknown',
        username: session.user.email || 'unknown',
        name: session.user.name || (session.user as any).given_name || (session.user as any).preferred_username || session.user.email || 'User',
        role: (session.user as any).role || 'student', 
        section: (session.user as any).section,
      };
      // Side effect in render is generally bad, but keeping for now as per original logic
      // Ideally this should be in a separate useEffect, but we'll leave it to minimize changes
      Store.login(appUser.username).catch(() => {});
      return appUser;
    } else if (guestUser) {
      return guestUser;
    }
    return null;
  }, [session, guestUser]);

  useEffect(() => {
    // Sync local state with memoized result
    setUser(memoizedUser);
    
    if (session?.user) {
       setGuestUser(null); // Clear guest if real login occurs
       localStorage.removeItem('graviton_guest_user');
    }
  }, [memoizedUser, session]);

  const login = async () => {
    await signIn('oci'); // Actually 'canvas' now in authOptions but the ID might still be 'oci' or changed
  };

  const guestLogin = (name: string, id: string) => {
    const guest: User = {
      id,
      username: id,
      name,
      role: 'student',
      section: 'Guest'
    };
    // Persist guest to localStorage for refresh endurance
    localStorage.setItem('graviton_guest_user', JSON.stringify(guest));
    setGuestUser(guest);
  };

  const logout = async () => {
    if (guestUser) {
      setGuestUser(null);
      localStorage.removeItem('graviton_guest_user'); // Clear from storage
      router.push('/');
      return;
    }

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
    <AuthContext.Provider value={{ user, login, guestLogin, logout, isLoading, isMockAuth: false }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
