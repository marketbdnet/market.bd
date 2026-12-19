import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

interface ContentProtectionGuardProps {
  language?: 'bn' | 'en';
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.closest('input, textarea, select, [contenteditable="true"], .allow-select')) {
    return true;
  }
  return false;
}

/**
 * Global anti-copy, anti-drag, anti-context-menu, and screenshot-shortcut deterrent.
 * Keeps form inputs/textareas/selects fully usable for typing, OTP autofill, and editing.
 * On Android native app this pairs with unconditional WindowManager.LayoutParams.FLAG_SECURE.
 */
export const ContentProtectionGuard: React.FC<ContentProtectionGuardProps> = ({ language = 'bn' }) => {
  const [showShield, setShowShield] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const flashShield = () => {
      setShowShield(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setShowShield(false), 1800);
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      try {
        e.clipboardData?.setData('text/plain', '');
      } catch {
        // Ignore clipboard write restriction
      }
      flashShield();
    };

    const handleDragStart = (e: DragEvent) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
    };

    const handleSelectStart = (e: Event) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      if (e.key === 'PrintScreen') {
        e.preventDefault();
        try {
          navigator.clipboard?.writeText?.('').catch(() => {});
        } catch {
          // Ignore permission errors
        }
        flashShield();
        return;
      }

      if (isCtrlOrMeta && (key === 'p' || key === 's' || key === 'u')) {
        e.preventDefault();
        flashShield();
        return;
      }

      if (isCtrlOrMeta && e.shiftKey && (key === 's' || key === 'i' || key === 'j' || key === 'c')) {
        e.preventDefault();
        flashShield();
        return;
      }

      if (isCtrlOrMeta && (key === 'c' || key === 'x') && !isEditableElement(e.target)) {
        e.preventDefault();
        flashShield();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        try {
          navigator.clipboard?.writeText?.('').catch(() => {});
        } catch {
          // Ignore
        }
        flashShield();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('copy', handleCopyOrCut, true);
    document.addEventListener('cut', handleCopyOrCut, true);
    document.addEventListener('dragstart', handleDragStart, true);
    document.addEventListener('selectstart', handleSelectStart, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('copy', handleCopyOrCut, true);
      document.removeEventListener('cut', handleCopyOrCut, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      document.removeEventListener('selectstart', handleSelectStart, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!showShield) return null;

  return (
    <div
      className="fixed inset-0 z-[10050] bg-slate-950/90 backdrop-blur-xl flex items-center justify-center p-4 pointer-events-none"
      role="alert"
    >
      <div className="bg-slate-900 border border-red-500/60 rounded-2xl px-6 py-5 max-w-sm w-full text-center shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-400 flex items-center justify-center mx-auto mb-3">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-black text-white">
          {language === 'bn' ? 'কনটেন্ট সুরক্ষা সক্রিয়' : 'Content Protection Active'}
        </h3>
        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
          {language === 'bn'
            ? 'MarketBD.Net-এর ছবি ও তথ্য কপি, ডাউনলোড বা স্ক্রিনশট নেওয়া অনুমোদিত নয়।'
            : 'Copying, downloading, printing, or taking screenshots of MarketBD.Net content is restricted.'}
        </p>
      </div>
    </div>
  );
};
