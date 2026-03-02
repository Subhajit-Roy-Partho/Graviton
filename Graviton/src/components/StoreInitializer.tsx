'use client';
import { useEffect } from 'react';
import { Store } from '@/lib/store';

export default function StoreInitializer() {
  useEffect(() => {
    Store.init();
  }, []);
  return null;
}
