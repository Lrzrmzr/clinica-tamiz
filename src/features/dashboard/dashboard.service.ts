import type { Db } from '@/core/db/adapter';
import { addDays, DIAS_SEMANA, monthOf, parseIsoDate, today } from '@/core/utils/dates';
import { weekOf, type ClinicWeek, type WeekOptions } from '@/core/utils/weeks';
import { contarPendientes } from '@/features/pendientes/pendientes.service';

export interface Dashboard {
  hoy: number;
  semana: number;
  mes: number;
  pendientes: number;
  week: ClinicWeek;
  porDia: { fecha: string; dia: string; n: number }[];
}

/** Resumen de Inicio (§8): hoy, semana y mes de la clínica, pendientes y la semana por día. */
export async function loadDashboard(db: Db, opts: WeekOptions): Promise<Dashboard> {
  const hoy = today();
  const week = weekOf(hoy, opts);
  const mes = monthOf(hoy);
  const rows = await db.all<{ fecha: string; n: number }>(
    `SELECT fecha, COUNT(*) AS n FROM atenciones
      WHERE deleted_at IS NULL AND fecha BETWEEN ? AND ? GROUP BY fecha`,
    [`${mes}-01`, hoy],
  );
  const byDate = new Map(rows.map((r) => [r.fecha, r.n]));
  const sum = (from: string, to: string) =>
    rows.filter((r) => r.fecha >= from && r.fecha <= to).reduce((s, r) => s + r.n, 0);

  const porDia: Dashboard['porDia'] = [];
  for (let d = week.from; d <= week.to; d = addDays(d, 1)) {
    const name = DIAS_SEMANA[parseIsoDate(d).getDay()]!;
    porDia.push({ fecha: d, dia: name.slice(0, 3), n: byDate.get(d) ?? 0 });
  }
  return {
    hoy: byDate.get(hoy) ?? 0,
    semana: sum(week.from, week.to),
    mes: sum(`${mes}-01`, hoy),
    pendientes: await contarPendientes(db),
    week,
    porDia,
  };
}
