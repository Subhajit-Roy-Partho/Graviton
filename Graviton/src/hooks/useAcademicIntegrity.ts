'use client';
import { useEffect } from 'react';

const COPY_PASTE_ENABLED = process.env.NEXT_PUBLIC_COPY_PASTE_ENABLED !== 'false';

export function useAcademicIntegrity() {
  useEffect(() => {
    // 1. Disable Right Click
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      return false;
    };

    // 2. Disable Developer Tools Shortcuts & View Source
    const handleKeyDown = (e: KeyboardEvent) => {
      // F12
      if (e.key === 'F12') {
        e.preventDefault();
        return false;
      }

      // Ctrl+Shift+I (DevTools), Ctrl+Shift+J (Console), Ctrl+Shift+C (Inspect)
      // Mac: Cmd+Option+I, Cmd+Option+J, Cmd+Option+C
      if (
        (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(e.key.toUpperCase())) ||
        (e.metaKey && e.altKey && ['I', 'J', 'C'].includes(e.key.toUpperCase()))
      ) {
        e.preventDefault();
        return false;
      }

      // Ctrl+U (View Source)
      if ((e.ctrlKey || e.metaKey) && e.key.toUpperCase() === 'U') {
        e.preventDefault();
        return false;
      }
    };

    // 3. Disable Drag & Drop
    const handleDrag = (e: DragEvent) => {
      e.preventDefault();
      return false;
    };

    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      alert('Pasting is disabled for this assessment to maintain academic integrity.');
      return false;
    };

    const handleCopyCut = (e: ClipboardEvent) => {
      e.preventDefault();
      alert('Copying and cutting are disabled for this assessment.');
      return false;
    };

    const handleSelection = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        return false;
      }
    };

    // Attach listeners
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('dragstart', handleDrag);
    if (!COPY_PASTE_ENABLED) {
      document.addEventListener('paste', handlePaste);
      document.addEventListener('copy', handleCopyCut);
      document.addEventListener('cut', handleCopyCut);
      document.addEventListener('selectstart', handleSelection);
    }

    return () => {
      // Cleanup
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('dragstart', handleDrag);
      if (!COPY_PASTE_ENABLED) {
        document.removeEventListener('paste', handlePaste);
        document.removeEventListener('copy', handleCopyCut);
        document.removeEventListener('cut', handleCopyCut);
        document.removeEventListener('selectstart', handleSelection);
      }
    };
  }, []);
}
