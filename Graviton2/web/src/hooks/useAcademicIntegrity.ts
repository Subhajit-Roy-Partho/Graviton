'use client';
import { useEffect } from 'react';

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

    // 3. Disable Paste
    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      alert('Pasting is disabled for this assessment to maintain academic integrity.');
      return false;
    };

    // 4. Disable Copy & Cut
    const handleCopyCut = (e: ClipboardEvent) => {
      e.preventDefault();
      alert('Copying and Cutting are disabled for this assessment.');
      return false;
    };

    // 5. Disable Drag & Drop
    const handleDrag = (e: DragEvent) => {
      e.preventDefault();
      return false;
    };

    // 6. Disable Text Selection (CSS handled mostly, but JS enforcement)
    const handleSelection = (e: Event) => {
      // Allow selection in input/textarea, disable elsewhere
      const target = e.target as HTMLElement;
      if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        return false;
      }
    };

    // Attach listeners
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('paste', handlePaste);
    document.addEventListener('copy', handleCopyCut);
    document.addEventListener('cut', handleCopyCut);
    document.addEventListener('dragstart', handleDrag);
    document.addEventListener('selectstart', handleSelection);

    return () => {
      // Cleanup
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('paste', handlePaste);
      document.removeEventListener('copy', handleCopyCut);
      document.removeEventListener('cut', handleCopyCut);
      document.removeEventListener('dragstart', handleDrag);
      document.removeEventListener('selectstart', handleSelection);
    };
  }, []);
}
