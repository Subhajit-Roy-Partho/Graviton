'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('dark'); // Default to dark as per original design
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // 1. Check local storage
    const stored = localStorage.getItem('graviton_theme') as Theme | null;
    if (stored) {
      setTheme(stored);
    } else {
      // 2. Or check system preference if no storage (optional, defaulting to dark for now from variable init)
      // if (window.matchMedia('(prefers-color-scheme: light)').matches) {
      //   setTheme('light');
      // }
    }
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    
    // Update HTML attribute
    document.documentElement.setAttribute('data-theme', theme);
    
    // Save to local storage
    localStorage.setItem('graviton_theme', theme);
  }, [theme, mounted]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  // Prevent hydration mismatch by rendering nothing until mounted? 
  // Or just render children. If we render nothing, we get a flash. 
  // Better to render children, just theme might be wrong for a split second.
  // We'll accept the potential slight flash of wrong theme on first load vs blank page.
  
  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
