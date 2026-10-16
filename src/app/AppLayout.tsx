import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router-dom';
import { contarPendientes } from '@/features/pendientes/pendientes.service';
import { cx } from '@/shared/ui/cx';
import { Icon, type IconName } from '@/shared/ui/icons';
import { qk } from './query-keys';
import { useServices } from './services-context';

const NAV: { to: string; label: string; icon: IconName; primary?: boolean }[] = [
  { to: '/', label: 'Inicio', icon: 'home' },
  { to: '/atenciones', label: 'Atenciones', icon: 'list' },
  { to: '/nueva', label: 'Nueva', icon: 'plus', primary: true },
  { to: '/reportes', label: 'Reportes', icon: 'chart' },
  { to: '/mas', label: 'Más', icon: 'more' },
];

/** Navegación inferior (§8): Inicio · Atenciones · Nueva · Reportes · Más. */
export function AppLayout() {
  const { db } = useServices();
  const pendientes = useQuery({ queryKey: [...qk.pendientes, 'count'], queryFn: () => contarPendientes(db) });

  return (
    <div className="flex min-h-full flex-col">
      <main className="flex-1">
        <Outlet />
      </main>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] print:hidden"
      >
        <ul className="mx-auto grid max-w-3xl grid-cols-5">
          {NAV.map((item) => (
            <li key={item.to} className="flex justify-center">
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cx(
                    'relative flex w-full flex-col items-center gap-0.5 py-2 text-xs',
                    isActive ? 'text-brand-700' : 'text-slate-500',
                  )
                }
              >
                {item.primary ? (
                  <span className="-mt-6 rounded-full bg-brand-700 p-3 text-white shadow-lg ring-4 ring-white">
                    <Icon name={item.icon} size={24} />
                  </span>
                ) : (
                  <Icon name={item.icon} size={22} />
                )}
                <span>{item.label}</span>
                {item.to === '/mas' && !!pendientes.data && (
                  <span
                    aria-label={`${pendientes.data} pendientes`}
                    className="absolute top-1 right-[28%] rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white"
                  >
                    {pendientes.data}
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
