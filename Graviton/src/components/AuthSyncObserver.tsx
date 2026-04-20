'use client';

import { useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';

export function AuthSyncObserver() {
  const { user, isMockAuth } = useAuth();

  useEffect(() => {
    if (!isMockAuth && user) {
      // Set cookie to expire in 7 days
      const date = new Date();
      date.setTime(date.getTime() + (7 * 24 * 60 * 60 * 1000));
      document.cookie = `graviton_jit_synced_v2=true; expires=${date.toUTCString()}; path=/; SameSite=Lax`;
      console.log("[AuthSync] Sync Cookie Set (v2). Future DB syncs will be skipped.");
    }
  }, [isMockAuth, user]);

  return null; // Invisible component
}
