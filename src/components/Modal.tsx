import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface DeleteConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  isLoading?: boolean;
}

export default function DeleteConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  isLoading = false
}: DeleteConfirmModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  // Focus trap and keyboard control (Escape key) in modal
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        const focusableElements = [cancelBtnRef.current, confirmBtnRef.current].filter(Boolean) as HTMLElement[];
        if (focusableElements.length === 0) return;

        const first = focusableElements[0];
        const last = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) { // Shift + Tab
          if (document.activeElement === first) {
            last.focus();
            e.preventDefault();
          }
        } else { // Tab
          if (document.activeElement === last) {
            first.focus();
            e.preventDefault();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    // Autofocus cancel button on mount
    setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 50);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Check if we can extract or format employee name in bold text primary
  const formatMessage = (msg: string) => {
    // If we have a pattern like "delete X's account"
    if (msg.includes("delete ") && msg.includes("'s account")) {
      const parts = msg.split("delete ");
      const subparts = parts[1].split("'s account");
      const name = subparts[0];
      return (
        <span>
          {parts[0]}delete <strong className="font-bold text-text-primary">{name}</strong>'s account{subparts.slice(1).join("'s account")}
        </span>
      );
    }
    return msg;
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 w-screen h-screen min-w-full min-h-full z-[999999] flex items-center justify-center p-4 overflow-hidden">
          {/* Backdrop overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={isLoading ? undefined : onClose}
            className="fixed inset-0 w-screen h-screen min-w-full min-h-full bg-slate-950/70 backdrop-blur-xs cursor-pointer z-0"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ 
              duration: 0.15,
              ease: [0, 0, 0.2, 1] // Easing decelerate
            }}
            ref={modalRef}
            aria-modal="true"
            role="dialog"
            className="relative bg-white w-full max-w-[480px] rounded-[16px] shadow-[0_20px_50px_rgba(0,0,0,0.3)] overflow-hidden border border-border-color p-6 z-10 text-center flex flex-col items-center"
          >
            {/* Warning Icon Phosphor WarningCircle styled inline */}
            <div className="text-danger-crimson mb-2 shrink-0 flex items-center justify-center">
              <AlertCircle size={48} strokeWidth={1.5} />
            </div>

            <h3 className="font-serif text-[20px] font-bold text-text-primary mt-[12px] leading-tight mb-2 text-center">
              {title}
            </h3>
            
            <p className="font-sans text-[14px] text-text-muted leading-relaxed max-w-sm mb-6 text-center">
              {formatMessage(message)}
            </p>

            <div className="flex items-center gap-3 w-full mt-6">
              <button
                ref={cancelBtnRef}
                type="button"
                disabled={isLoading}
                onClick={onClose}
                className="w-1/2 py-2.5 px-4 bg-white border border-border-color text-[14px] font-semibold text-primary-navy rounded-[6px] transition-all hover:bg-surface-blue hover:border-text-muted focus:outline-none focus:ring-2 focus:ring-secondary-blue/50 cursor-pointer min-h-[42px]"
              >
                Cancel
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                disabled={isLoading}
                onClick={onConfirm}
                className={`w-1/2 py-2.5 px-4 bg-danger-crimson text-[14px] font-semibold text-white rounded-[6px] border border-transparent transition-all shrink-0 flex items-center justify-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-danger-crimson/50 cursor-pointer min-h-[42px] ${
                  isLoading ? 'opacity-70 bg-danger-crimson/80 cursor-not-allowed' : 'hover:bg-opacity-90 active:scale-[98%]'
                }`}
              >
                {isLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                  </>
                ) : (
                  'Yes, Delete'
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
