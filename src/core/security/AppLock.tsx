import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useServices } from '@/app/services-context';
import { getNumberSetting } from '@/core/settings/settings';
import { Icon } from '@/shared/ui/icons';
import { pinActivo, verificarPin } from './pin';

type State = 'checking' | 'locked' | 'unlocked';

/**
 * Bloqueo con PIN al abrir y al volver de segundo plano tras N minutos (§10).
 * Protege el dispositivo; no identifica usuarios (§9.1).
 */
export function AppLock({ children }: { children: ReactNode }) {
  const { db } = useServices();
  const [state, setState] = useState<State>('checking');
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    void pinActivo(db).then((on) => alive && setState(on ? 'locked' : 'unlocked'));
    const onVisibility = async () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      if (hiddenAt.current === null) return;
      const away = Date.now() - hiddenAt.current;
      hiddenAt.current = null;
      const minutes = await getNumberSetting(db, 'seguridad.bloqueo_minutos', 5);
      if (away >= minutes * 60_000 && (await pinActivo(db))) setState('locked');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [db]);

  if (state === 'checking') return null;
  if (state === 'locked') return <LockScreen onUnlock={() => setState('unlocked')} />;
  return <>{children}</>;
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { db } = useServices();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const press = async (d: string) => {
    if (busy) return;
    const next = (pin + d).slice(0, 8);
    setPin(next);
    setError(false);
    if (next.length >= 4) {
      setBusy(true);
      const ok = await verificarPin(db, next);
      setBusy(false);
      if (ok) onUnlock();
      else if (next.length === 8) {
        setError(true);
        setPin('');
      }
    }
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 bg-brand-800 p-6 text-white">
      <Icon name="lock" size={40} />
      <h1 className="text-lg font-semibold">Ingresa tu PIN</h1>
      <div className="flex gap-3" aria-live="polite" aria-label={`${pin.length} dígitos`}>
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
          <span key={i} className={`h-3 w-3 rounded-full ${i < pin.length ? 'bg-white' : 'bg-white/30'}`} />
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-200">
          PIN incorrecto
        </p>
      )}
      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) =>
          k === '' ? (
            <span key="empty" />
          ) : (
            <button
              key={k}
              type="button"
              aria-label={k === '⌫' ? 'Borrar' : k}
              onClick={() => (k === '⌫' ? setPin((p) => p.slice(0, -1)) : void press(k))}
              className="h-16 w-16 rounded-full bg-white/10 text-2xl font-medium hover:bg-white/20 active:bg-white/30"
            >
              {k}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
