import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Field, TextArea } from './form';
import { Icon } from './icons';

/** Modal accesible sobre <dialog> nativo (foco atrapado y Escape incluidos). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal?.();
    if (!open && el.open) el.close?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${size === 'lg' ? 'max-w-2xl' : 'max-w-md'} rounded-xl p-0 shadow-xl backdrop:bg-slate-900/40`}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-base font-semibold">{title}</h2>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={onClose}
              className="rounded p-1 text-slate-500 hover:bg-slate-100"
            >
              <Icon name="x" />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm text-slate-700">{children}</div>
          {footer && (
            <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">{footer}</div>
          )}
        </div>
      )}
    </dialog>
  );
}

/**
 * Confirmación con impacto y, opcionalmente, motivo obligatorio (cambios en
 * catálogos protegidos, §9.7).
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = 'Confirmar',
  danger,
  requireMotivo,
  loading,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  requireMotivo?: boolean;
  loading?: boolean;
  onConfirm: (motivo?: string) => void;
  onCancel: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  useEffect(() => {
    if (open) setMotivo('');
  }, [open]);
  const disabled = requireMotivo && !motivo.trim();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={disabled}
            loading={loading}
            onClick={() => onConfirm(motivo.trim() || undefined)}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {requireMotivo && (
        <Field label="Motivo del cambio" required hint="Queda registrado en la bitácora">
          {(id) => (
            <TextArea id={id} value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} />
          )}
        </Field>
      )}
    </Dialog>
  );
}
