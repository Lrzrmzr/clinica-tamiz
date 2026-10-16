import * as XLSX from 'xlsx';
import { fullActor } from '@/core/auth/actor';
import type { ServiceContext } from '@/core/services/context';
import { createTestDb, type TestDb } from '@/test-utils/db';
import { esCombinacion } from './mapper';
import {
  analizarArchivo,
  asignarAlias,
  crearPediatraDesdeAlias,
  estadoFila,
  importar,
} from './importacion.service';

const HEADER_SEP = [
  'FECHA ',
  'NUMERO ',
  'FOLIO ',
  'GENERO  ',
  'EDAD',
  'PAQUETE ',
  'CONTEO',
  'PENDIENTE ',
  'FECHA DE CONT',
  'META ',
  'CARDIO',
  'AUDI',
  'VISUAL ',
  'CADERA ',
  ' MAMA ',
  'ESCOLARIDAD ',
  'PAPA',
  'ESCOLARDAD 2',
  'INSTITUCION ',
  'REFERIDO ',
  'PEDIATRA ',
  'ZONA ',
  'CONTACTO',
];

// Fila base: FECHA, NUMERO, FOLIO, GENERO, EDAD, PAQUETE, CONTEO, PENDIENTE, FECHA DE CONT, META, CARDIO, AUDI, VISUAL, CADERA, MAMA, ESC, PAPA, ESC2, INST, REF, PED, ZONA, CONTACTO
const fila = (folio: number, overrides: Record<number, unknown> = {}) => {
  const base: unknown[] = [
    46296,
    1,
    folio,
    'M',
    '1-3 MESES ',
    'PAQUETE 4 ',
    4,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    '>30',
    'LICENCIATURA ',
    '>30',
    'PREPARATORIA',
    'PRIV',
    'FACEBOOK',
    null,
    null,
    null,
  ];
  for (const [i, v] of Object.entries(overrides)) base[Number(i)] = v;
  return base;
};

function libro(sheets: Record<string, unknown[][]>): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

let t: TestDb;
let ctx: ServiceContext;
beforeEach(async () => {
  t = await createTestDb();
  ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
});

describe('importador (§7, §1.4)', () => {
  it('detecta encabezados con espacios, ignora tablas dinámicas y filas vacías o incompletas', async () => {
    const data = libro({
      Hoja2: [['Etiquetas de fila', 'Cuenta de PEDIATRA']],
      'SEPT 1 ': [[], HEADER_SEP, fila(1), [], [46296, 2, 2], [null, null, 3]],
    });
    const a = await analizarArchivo(t.db, data, 'x.xlsx');
    expect(a.ignoradas).toEqual(['Hoja2']);
    expect(a.hojas).toEqual([{ nombre: 'SEPT 1', filas: 1, formato: 23 }]);
    expect(a.incompletas.map((i) => i.folio)).toEqual(['2', '3']);
    expect(a.filas[0]!.fecha).toBe('2026-10-01');
  });

  it('normaliza alias, abreviaturas y "0" del padre (§1.4 #1, #2, #10)', async () => {
    const a = await analizarArchivo(
      t.db,
      libro({ S: [HEADER_SEP, fila(1, { 16: 0, 17: 0, 18: 'PUB ' })] }),
      'x',
    );
    expect(estadoFila(a.filas[0]!)).toBe('ok');
    const nd = await t.db.get<{ id: string }>(
      "SELECT id FROM catalogo_items WHERE catalogo = 'rango_edad_padres' AND code = 'ND'",
    );
    expect(a.filas[0]!.valores.padreRangoEdadId).toBe(nd!.id);
  });

  it('reconstruye pendientes con PENDIENTE > 0 y completa paquetes sin indicadores (§1.4 #5)', async () => {
    const a = await analizarArchivo(
      t.db,
      libro({
        S: [
          HEADER_SEP,
          fila(1, { 6: 2, 7: 2, 12: 0, 13: 0 }),
          fila(2, { 10: 0, 11: 0, 12: 0, 13: 0 }),
          fila(3, { 5: 'TAMIZ AUDITIVO + T CADERA', 10: 0, 11: 0, 12: 0, 13: 0 }),
        ],
      }),
      'x',
    );
    const estados = (i: number) => a.filas[i]!.estudios.map((e) => e.estado);
    expect(estados(0)).toEqual(['realizado', 'realizado', 'pendiente', 'pendiente']);
    expect(estados(1)).toEqual(['realizado', 'realizado', 'realizado', 'realizado']);
    expect(a.filas[1]!.problemas[0]!.campo).toBe('ESTUDIOS');
    expect(a.filas[2]!.estudios).toHaveLength(2);
  });

  it('tolera indicadores tipográficos como "0\'" (§1.4 #6)', async () => {
    const a = await analizarArchivo(t.db, libro({ S: [HEADER_SEP, fila(1, { 10: "0'" })] }), 'x');
    expect(a.filas[0]!.estudios).toHaveLength(3);
  });

  it('pediatra omitido con medio Pediatra → "No recuerda" con advertencia (§1.4 #7)', async () => {
    const a = await analizarArchivo(t.db, libro({ S: [HEADER_SEP, fila(1, { 19: 'PEDIATRA ' })] }), 'x');
    expect(estadoFila(a.filas[0]!)).toBe('advertencia');
    expect(a.filas[0]!.valores.pediatraId).toBeTruthy();
  });

  it('agrupa valores desconocidos y los resuelve con alias persistentes', async () => {
    const data = libro({
      S: [
        HEADER_SEP,
        fila(1, { 19: 'PEDIATRA', 20: 'DR NUEVO APELLIDO' }),
        fila(2, { 19: 'PEDIATRA', 20: 'DR NUEVO APELLIDO ' }),
        fila(3, { 19: 'RADIO' }),
      ],
    });
    let a = await analizarArchivo(t.db, data, 'x');
    expect(a.desconocidos.map((d) => [d.campo, d.valorNorm, d.veces])).toEqual([
      ['medio', 'RADIO', 1],
      ['pediatra', 'DR NUEVO APELLIDO', 2],
    ]);
    const otro = await t.db.get<{ id: string }>("SELECT id FROM medios_referencia WHERE code = 'OTRO'");
    await asignarAlias(ctx, 'medio', 'RADIO', otro!.id);
    await crearPediatraDesdeAlias(ctx, 'DR NUEVO APELLIDO', 'Dr', 'Nuevo Apellido');
    a = await analizarArchivo(t.db, data, 'x');
    expect(a.desconocidos).toEqual([]);
    expect(a.resumen.validas).toBe(3);
  });

  it('folio repetido en el archivo es error; reimportar no duplica (§1.4 #4)', async () => {
    const data = libro({ S: [HEADER_SEP, fila(10), fila(11), fila(10)] });
    const a = await analizarArchivo(t.db, data, 'x');
    expect(a.resumen.conErrores).toBe(1);
    expect(await importar(ctx, a, { existentes: 'omitir' })).toEqual({
      insertados: 2,
      actualizados: 0,
      omitidos: 0,
      rechazados: 1,
    });
    const b = await analizarArchivo(t.db, data, 'x');
    expect(await importar(ctx, b, { existentes: 'actualizar' })).toMatchObject({
      insertados: 0,
      actualizados: 2,
    });
    expect((await t.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones'))!.n).toBe(2);
  });

  it('advierte fechas fuera del mes del archivo (§1.4 #3)', async () => {
    const junio = 46187; // 2026-06-14
    const a = await analizarArchivo(
      t.db,
      libro({ S: [HEADER_SEP, fila(1), fila(2), fila(3, { 0: junio })] }),
      'x',
    );
    expect(a.filas[2]!.problemas[0]!.mensaje).toMatch(/fuera del mes/);
  });

  it('archivo sin hojas reconocibles', async () => {
    await expect(analizarArchivo(t.db, libro({ Hoja1: [['A', 'B']] }), 'x')).rejects.toThrow(/FECHA y FOLIO/);
  });

  it('esCombinacion reconoce combinaciones de estudios', () => {
    expect(esCombinacion('TAMIZ VISUAL + CADERA')).toBe(true);
    expect(esCombinacion('T CARDIOLOGICO T CADERA')).toBe(true);
    expect(esCombinacion('PAQUETE 7')).toBe(false);
    expect(esCombinacion('TAMIZ CADERA Y GLUCOSA')).toBe(false);
  });
});
