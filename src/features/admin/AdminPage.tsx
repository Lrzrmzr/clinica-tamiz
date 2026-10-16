import { useNavigate } from 'react-router-dom';
import type { Permission } from '@/core/auth/permissions';
import { useActor } from '@/core/auth/session-context';
import type { IconName } from '@/shared/ui/icons';
import { Card, ListLink, Page, PageHeader } from '@/shared/ui/layout';

const SECCIONES: {
  grupo: string;
  items: { to: string; icon: IconName; title: string; desc: string; perm: Permission }[];
}[] = [
  {
    grupo: 'Catálogos',
    items: [
      {
        to: 'catalogos',
        icon: 'list',
        title: 'Catálogos de sistema',
        desc: 'Género, edades, escolaridad, institución',
        perm: 'catalogos.ver',
      },
      {
        to: 'paquetes',
        icon: 'file',
        title: 'Paquetes',
        desc: 'Composición de estudios, orden y etiquetas',
        perm: 'catalogos.ver',
      },
      {
        to: 'estudios',
        icon: 'check',
        title: 'Estudios',
        desc: 'Grupo excluyente y columna de Excel',
        perm: 'catalogos.ver',
      },
      {
        to: 'medios',
        icon: 'share',
        title: 'Medios de referencia',
        desc: 'Canales y textos de "Otro"',
        perm: 'catalogos.ver',
      },
      {
        to: 'pediatras',
        icon: 'user',
        title: 'Pediatras',
        desc: 'Búsqueda, edición y fusión de duplicados',
        perm: 'catalogos.ver',
      },
      {
        to: 'texto-libre',
        icon: 'edit',
        title: 'Valores de texto libre',
        desc: 'Unificar variantes de zona y "Otro"',
        perm: 'catalogos.ver',
      },
      {
        to: 'alias',
        icon: 'merge',
        title: 'Alias de importación',
        desc: 'Textos de Excel reconocidos',
        perm: 'catalogos.ver',
      },
    ],
  },
  {
    grupo: 'Configuración',
    items: [
      {
        to: 'parametros',
        icon: 'settings',
        title: 'Parámetros',
        desc: 'Semana, folio y validaciones',
        perm: 'parametros.editar',
      },
      {
        to: 'formato',
        icon: 'printer',
        title: 'Formato de reportes',
        desc: 'Clínica, logo y Excel compatible',
        perm: 'parametros.editar',
      },
      {
        to: 'perfil',
        icon: 'user',
        title: 'Perfil',
        desc: 'Nombre que aparece en los reportes',
        perm: 'catalogos.ver',
      },
    ],
  },
  {
    grupo: 'Datos y seguridad',
    items: [
      {
        to: 'datos',
        icon: 'database',
        title: 'Datos',
        desc: 'Respaldos, configuración y purga',
        perm: 'respaldos.crear',
      },
      {
        to: 'seguridad',
        icon: 'lock',
        title: 'Seguridad',
        desc: 'PIN de bloqueo',
        perm: 'parametros.editar',
      },
      {
        to: 'bitacora',
        icon: 'history',
        title: 'Bitácora',
        desc: 'Historial de cambios',
        perm: 'bitacora.ver',
      },
    ],
  },
];

/** Administración (§9.6). El menú se arma con los permisos del actor (§9.4). */
export default function AdminPage() {
  const navigate = useNavigate();
  const actor = useActor();
  return (
    <>
      <PageHeader back="/mas" title="Administración" />
      <Page>
        {SECCIONES.map((s) => {
          const items = s.items.filter((i) => actor.permisos.has(i.perm));
          if (!items.length) return null;
          return (
            <section key={s.grupo} className="space-y-2">
              <h2 className="px-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">{s.grupo}</h2>
              <Card className="divide-y divide-slate-100 p-0">
                {items.map((i) => (
                  <ListLink
                    key={i.to}
                    icon={i.icon}
                    title={i.title}
                    description={i.desc}
                    onClick={() => navigate(`/admin/${i.to}`)}
                  />
                ))}
              </Card>
            </section>
          );
        })}
      </Page>
    </>
  );
}
