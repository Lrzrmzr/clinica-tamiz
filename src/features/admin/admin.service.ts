import { registrar } from '@/core/audit/bitacora';
import { assertCan } from '@/core/auth/actor';
import type { Db } from '@/core/db/adapter';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { clock } from '@/core/utils/clock';
import { normalizeText } from '@/core/utils/normalize';

// ── Valores de texto libre (§9.6) ───────────────────────────────────────────

export type CampoTexto = 'zona' | 'medio_referencia_otro';

export interface ValorTexto {
  valor: string;
  norm: string;
  veces: number;
}

/** Valores distintos con su conteo, agrupables por su forma normalizada. */
export async function valoresTexto(db: Db, campo: CampoTexto): Promise<ValorTexto[]> {
  const rows = await db.all<{ valor: string; veces: number }>(
    `SELECT ${campo} AS valor, COUNT(*) AS veces FROM atenciones
      WHERE ${campo} IS NOT NULL AND trim(${campo}) <> '' AND deleted_at IS NULL
      GROUP BY ${campo} ORDER BY veces DESC, valor`,
  );
  return rows.map((r) => ({ ...r, norm: normalizeText(r.valor) }));
}

/** Unifica variantes ("NEZA", "Nezahualcóyotl") en un solo texto. */
export async function unificarTexto(
  ctx: ServiceContext,
  campo: CampoTexto,
  variantes: string[],
  destino: string,
) {
  assertCan(ctx.actor, 'catalogos.editar');
  const final = destino.trim();
  if (!final || !variantes.length) throw new AppError('VALIDATION', 'Elige las variantes y el texto final');
  const max = campo === 'zona' ? 60 : 80;
  if (final.length > max) throw new AppError('VALIDATION', `Máximo ${max} caracteres`);
  return ctx.db.transaction(async (tx) => {
    const r = await tx.run(
      `UPDATE atenciones SET ${campo} = ?, updated_at = ?, updated_by = ?
        WHERE ${campo} IN (${variantes.map(() => '?').join(',')})`,
      [final, clock.nowIso(), ctx.actor.id, ...variantes],
    );
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'texto_libre',
      entidadId: campo,
      antes: { variantes },
      despues: { valor: final, registros: r.changes },
    });
    return r.changes;
  });
}

/**
 * "Convertir en medio": un texto capturado en "Otro" pasa a ser un medio del
 * catálogo y las atenciones con ese texto se reasignan al medio nuevo.
 */
export async function convertirOtroEnMedio(ctx: ServiceContext, textoNorm: string, medioId: string) {
  assertCan(ctx.actor, 'catalogos.editar');
  return ctx.db.transaction(async (tx) => {
    const otros = await tx.all<{ id: string; medio_referencia_otro: string }>(
      `SELECT a.id, a.medio_referencia_otro FROM atenciones a JOIN medios_referencia m ON m.id = a.medio_referencia_id
        WHERE m.requiere_texto = 1 AND a.medio_referencia_otro IS NOT NULL`,
    );
    const ids = otros.filter((o) => normalizeText(o.medio_referencia_otro) === textoNorm).map((o) => o.id);
    for (const id of ids) {
      await tx.run(
        'UPDATE atenciones SET medio_referencia_id = ?, medio_referencia_otro = NULL, updated_at = ?, updated_by = ? WHERE id = ?',
        [medioId, clock.nowIso(), ctx.actor.id, id],
      );
    }
    await tx.run(
      `INSERT INTO import_aliases (campo, alias_norm, valor_id) VALUES ('medio', ?, ?)
       ON CONFLICT(campo, alias_norm) DO UPDATE SET valor_id = excluded.valor_id`,
      [textoNorm, medioId],
    );
    await registrar(tx, ctx.actor, {
      accion: 'promover',
      entidad: 'texto_libre',
      entidadId: 'medio_referencia_otro',
      despues: { texto: textoNorm, medioId, registros: ids.length },
    });
    return ids.length;
  });
}

// ── Alias de importación ────────────────────────────────────────────────────

export interface AliasRow {
  campo: string;
  aliasNorm: string;
  valorId: string;
  valor: string;
}

export async function listAliases(db: Db): Promise<AliasRow[]> {
  return db.all<AliasRow>(
    `SELECT a.campo, a.alias_norm AS aliasNorm, a.valor_id AS valorId,
            COALESCE(ci.label, p.label, m.label, e.label,
                     CASE WHEN pd.titulo IS NULL THEN pd.nombre ELSE pd.titulo || '. ' || pd.nombre END,
                     CASE WHEN a.valor_id = '__DESCARTAR__' THEN '(descartar dato)' END, '?') AS valor
       FROM import_aliases a
       LEFT JOIN catalogo_items ci ON ci.id = a.valor_id
       LEFT JOIN paquetes p ON p.id = a.valor_id
       LEFT JOIN medios_referencia m ON m.id = a.valor_id
       LEFT JOIN estudios e ON e.id = a.valor_id
       LEFT JOIN pediatras pd ON pd.id = a.valor_id
      ORDER BY a.campo, a.alias_norm`,
  );
}

export async function borrarAlias(ctx: ServiceContext, campo: string, aliasNorm: string) {
  assertCan(ctx.actor, 'catalogos.editar');
  await ctx.db.transaction(async (tx) => {
    await tx.run('DELETE FROM import_aliases WHERE campo = ? AND alias_norm = ?', [campo, aliasNorm]);
    await registrar(tx, ctx.actor, {
      accion: 'borrar',
      entidad: 'import_alias',
      entidadId: `${campo}:${aliasNorm}`,
    });
  });
}

// ── Perfil ──────────────────────────────────────────────────────────────────

/** Nombre del administrador (aparece en "Generado por" de los PDF). */
export async function renombrarPerfil(ctx: ServiceContext, nombre: string) {
  const n = nombre.trim();
  if (n.length < 2 || n.length > 60)
    throw new AppError('VALIDATION', 'Escribe un nombre de 2 a 60 caracteres');
  await ctx.db.transaction(async (tx) => {
    const antes = await tx.get<{ nombre: string }>('SELECT nombre FROM usuarios WHERE id = ?', [
      ctx.actor.id,
    ]);
    await tx.run('UPDATE usuarios SET nombre = ?, updated_at = ? WHERE id = ?', [
      n,
      clock.nowIso(),
      ctx.actor.id,
    ]);
    await registrar(tx, ctx.actor, {
      accion: 'editar',
      entidad: 'usuario',
      entidadId: ctx.actor.id,
      antes,
      despues: { nombre: n },
    });
  });
}
