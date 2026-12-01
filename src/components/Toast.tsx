/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastContextType {
  toast: {
    success: (msg: string) => void;
    error: (msg: string) => void;
    warning: (msg: string) => void;
    info: (msg: string) => void;
    dismiss: () => void;
  };
}

const TOAST_DURATION_MS = 3200;
const DUPLICATE_SUPPRESSION_MS = 1200;

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentToast, setCurrentToast] = useState<ToastMessage | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentToastRef = useRef<ToastMessage | null>(null);
  const lastToastRef = useRef<{ type: string; message: string; timestamp: number } | null>(null);
  const seqRef = useRef(0);

  const clearDismissTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const removeToast = useCallback(() => {
    clearDismissTimer();
    currentToastRef.current = null;
    setCurrentToast(null);
  }, [clearDismissTimer]);

  const scheduleDismiss = useCallback((duration: number) => {
    clearDismissTimer();
    timerRef.current = setTimeout(() => {
      currentToastRef.current = null;
      setCurrentToast(null);
      timerRef.current = null;
    }, duration);
  }, [clearDismissTimer]);

  useEffect(() => {
    return () => clearDismissTimer();
  }, [clearDismissTimer]);

  const addToast = useCallback(
    (type: ToastMessage['type'], message: string) => {
      const normalized = message?.trim();
      if (!normalized) return;
      const now = Date.now();

      const active = currentToastRef.current;
      const last = lastToastRef.current;

      // Prevent duplicate notifications caused by repeated events or component re-renders
      if (
        (active && active.type === type && active.message === normalized) ||
        (last &&
          last.type === type &&
          last.message === normalized &&
          now - last.timestamp < DUPLICATE_SUPPRESSION_MS)
      ) {
        lastToastRef.current = { type, message: normalized, timestamp: now };
        if (active) {
          scheduleDismiss(TOAST_DURATION_MS);
        }
        return;
      }

      lastToastRef.current = { type, message: normalized, timestamp: now };

      seqRef.current += 1;
      const nextToast: ToastMessage = {
        id: `toast-${seqRef.current}`,
        type,
        message: normalized,
        duration: TOAST_DURATION_MS,
      };

      // Immediately replace the single active toast in the reused container
      currentToastRef.current = nextToast;
      setCurrentToast(nextToast);
      scheduleDismiss(TOAST_DURATION_MS);
    },
    [scheduleDismiss]
  );

  const toast = useMemo(
    () => ({
      success: (msg: string) => addToast('success', msg),
      error: (msg: string) => addToast('error', msg),
      warning: (msg: string) => addToast('warning', msg),
      info: (msg: string) => addToast('info', msg),
      dismiss: removeToast,
    }),
    [addToast, removeToast]
  );

  const visual = currentToast
    ? (() => {
        switch (currentToast.type) {
          case 'success':
            return {
              container: 'bg-[#0F172A] text-white border-[#38D4FC]/40',
              icon: <CheckCircle2 className="w-4 h-4 text-[#38D4FC] shrink-0" />,
              bar: 'bg-[#38D4FC]',
            };
          case 'error':
            return {
              container: 'bg-[#9F1239] text-white border-[#F41F71]/60',
              icon: <XCircle className="w-4 h-4 text-rose-100 shrink-0" />,
              bar: 'bg-[#F41F71]',
            };
          case 'warning':
            return {
              container: 'bg-[#0F172A] text-white border-[#FCC302]/60',
              icon: <AlertTriangle className="w-4 h-4 text-[#FCC302] shrink-0" />,
              bar: 'bg-[#FCC302]',
            };
          default:
            return {
              container: 'bg-[#0F172A] text-white border-[#CBD5E1]/25',
              icon: <Info className="w-4 h-4 text-[#FCC302] shrink-0" />,
              bar: 'jkm-spectrum-bar',
            };
        }
      })()
    : null;

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}

      {/* Reused Single-Instance Toast Notification Container */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed top-4 right-4 z-[100] max-w-sm w-[calc(100vw-2rem)] sm:w-full pointer-events-none"
      >
        <AnimatePresence>
          {currentToast && visual && (
            <motion.div
              key="singleton-toast-container"
              initial={{ opacity: 0, y: -14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96, transition: { duration: 0.16, ease: 'easeOut' } }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="status"
              className={`pointer-events-auto relative flex flex-col p-3.5 rounded-xl border shadow-xl backdrop-blur-md overflow-hidden transition-colors duration-200 ${visual.container}`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={currentToast.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.11, ease: 'easeOut' }}
                  className="flex items-start gap-3"
                >
                  <div className="mt-0.5">{visual.icon}</div>
                  <div className="flex-1 text-xs font-medium leading-relaxed pr-1 text-white">
                    {currentToast.message}
                  </div>
                  <button
                    type="button"
                    onClick={removeToast}
                    className="p-1 rounded-md hover:bg-white/15 text-white/70 hover:text-white transition-colors cursor-pointer shrink-0"
                    title="Dismiss notification"
                    aria-label="Dismiss notification"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              </AnimatePresence>

              {/* Progress Bar */}
              <motion.div
                key={`bar-${currentToast.id}`}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: TOAST_DURATION_MS / 1000, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className={`absolute bottom-0 left-0 right-0 h-0.5 ${visual.bar}`}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};
