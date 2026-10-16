import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx } from './cx';
import { ToastContext, type ToastApi, type ToastOptions } from './toast-context';

interface ToastItem extends ToastOptions {
  id: number;
  message: string;
}

/** Notificaciones breves; admiten una acción ("Deshacer", §5.4). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (message: string, opts: ToastOptions = {}) => {
      const id = ++seq.current;
      setItems((list) => [...list.slice(-2), { id, message, ...opts }]);
      setTimeout(() => dismiss(id), opts.durationMs ?? (opts.action ? 6000 : 3500));
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (m, o) => show(m, { ...o, tone: 'success' }),
      error: (m) => show(m, { tone: 'error', durationMs: 6000 }),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={cx(
              'pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg px-4 py-3 text-sm text-white shadow-lg',
              t.tone === 'error' ? 'bg-red-700' : t.tone === 'success' ? 'bg-brand-800' : 'bg-slate-800',
            )}
          >
            <span className="flex-1">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="font-semibold uppercase tracking-wide text-brand-100 hover:text-white"
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
