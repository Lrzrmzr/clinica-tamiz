import { createContext, useContext } from 'react';

export interface ToastOptions {
  tone?: 'success' | 'error' | 'info';
  action?: { label: string; onClick: () => void };
  durationMs?: number;
}

export interface ToastApi {
  show(message: string, opts?: ToastOptions): void;
  success(message: string, opts?: Omit<ToastOptions, 'tone'>): void;
  error(message: string): void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>');
  return ctx;
}
