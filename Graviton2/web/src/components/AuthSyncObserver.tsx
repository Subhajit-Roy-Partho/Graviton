'use client';

import { useSession } from "next-auth/react";
import { useEffect } from "react";

export function AuthSyncObserver() {
  const { status } = useSession();

  useEffect(() => {
    if (status === 'authenticated') {
      // Set cookie to expire in 7 days
      const date = new Date();
      date.setTime(date.getTime() + (7 * 24 * 60 * 60 * 1000));
      document.cookie = `graviton_jit_synced_v2=true; expires=${date.toUTCString()}; path=/; SameSite=Lax`;
      console.log("[AuthSync] Sync Cookie Set (v2). Future DB syncs will be skipped.");
    }
  }, [status]);

  return null; // Invisible component
}
