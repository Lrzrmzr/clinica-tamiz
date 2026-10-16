import { consultarBitacora } from '@/core/audit/bitacora';
import { fullActor } from '@/core/auth/actor';
import { AppError } from '@/core/errors/app-error';
import type { ServiceContext } from '@/core/services/context';
import { getSetting } from '@/core/settings/settings';
import { clock } from '@/core/utils/clock';
import { loadCatalogSnapshot, type CatalogSnapshot } from '@/features/catalogos/snapshot';
import { setActivo } from '@/features/catalogos/operacion.service';
import { listPediatras } from '@/features/pediatras/pediatras.service';
import { createTestDb, type TestDb } from '@/test-utils/db';
import type { AtencionInput } from './atencion.schema';
import { listAtenciones } from './atenciones.repository';
import {
  actualizarAtencion,
  crearAtencion,
  eliminarAtencion,
  estudiosSugeridos,
  getAtencion,
  restaurarAtencion,
  sugerirFolio,
} from './atenciones.service';

let t: TestDb;
let ctx: ServiceContext;
let s: CatalogSnapshot;

const item = (cat: keyof CatalogSnapshot['porCatalogo'], code: string) =>
  s.porCatalogo[cat].find((i) => i.code === code)!.id;
const paquete = (code: string) => s.paquetes.find((p) => p.code === code)!;
const estudio = (code: string) => s.estudios.find((e) => e.code === code)!.id;
const medio = (code: string) => s.medios.find((m) => m.code === code)!.id;

function valid(overrides: Partial<AtencionInput> = {}): AtencionInput {
  const p = paquete('PAQ4');
  return {
    folio: 3359,
    fecha: '2026-10-15',
    generoId: item('genero', 'F'),
    rangoEdadId: item('rango_edad_paciente', '1_3M'),
    madreRangoEdadId: item('rango_edad_padres', 'GT30'),
    madreEscolaridadId: item('escolaridad', 'LIC'),
    padreRangoEdadId: item('rango_edad_padres', '26_30'),
    padreEscolaridadId: item('escolaridad', 'PREP'),
    institucionId: item('institucion', 'PRIV'),
    paqueteId: p.id,
    estudios: p.estudioIds.map((estudioId) => ({ estudioId, estado: 'realizado' as const })),
    medioReferenciaId: medio('FB'),
    ...overrides,
  };
}

async function issuesOf(p: Promise<unknown>, code: AppError['code']) {
  try {
    await p;
  } catch (e) {
    if (AppError.is(e, code)) return e.issues;
    throw e;
  }
  throw new Error(`Se esperaba ${code}`);
}

beforeEach(async () => {
  clock.set(() => new Date(2026, 9, 15, 12, 0));
  t = await createTestDb();
  ctx = { db: t.db, actor: fullActor(t.adminId, t.deviceId) };
  s = await loadCatalogSnapshot(t.db);
});
afterEach(() => clock.reset());

describe('crear atención', () => {
  it('guarda la atención con sus estudios, auditoría y bitácora', async () => {
    const id = await crearAtencion(ctx, valid());
    const a = await getAtencion(t.db, id);
    expect(a).toMatchObject({ folio: 3359, fecha: '2026-10-15', origen: 'captura' });
    expect(a.estudios.map((e) => e.code)).toEqual(['CARDIO', 'AUDI', 'VISUAL', 'CADERA']);
    const row = await t.db.get<{ created_by: string; device_id: string }>(
      'SELECT created_by, device_id FROM atenciones WHERE id = ?',
      [id],
    );
    expect(row).toEqual({ created_by: t.adminId, device_id: t.deviceId });
    expect(await consultarBitacora(t.db, { entidad: 'atencion', entidadId: id })).toHaveLength(1);
  });

  it('avanza folio.siguiente y sugiere el siguiente', async () => {
    await crearAtencion(ctx, valid());
    expect(await getSetting(t.db, 'folio.siguiente')).toBe('3360');
    expect(await sugerirFolio(t.db)).toBe(3360);
  });

  it('valida forma con zod (sin estudios, contacto inválido)', async () => {
    const issues = await issuesOf(crearAtencion(ctx, valid({ estudios: [], contacto: '123' })), 'VALIDATION');
    expect(issues.map((i) => i.field).sort()).toEqual(['contacto', 'estudios']);
  });
});

describe('reglas de negocio (§5.2): errores', () => {
  it('folio único', async () => {
    await crearAtencion(ctx, valid());
    const issues = await issuesOf(crearAtencion(ctx, valid()), 'VALIDATION');
    expect(issues).toContainEqual({ field: 'folio', message: 'El folio 3359 ya existe' });
  });

  it('ítem del catálogo equivocado', async () => {
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ generoId: item('escolaridad', 'LIC') })),
      'VALIDATION',
    );
    expect(issues[0]!.field).toBe('generoId');
  });

  it('valor solo histórico no se ofrece en captura nueva', async () => {
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ madreEscolaridadId: item('escolaridad', 'POS') })),
      'VALIDATION',
    );
    expect(issues[0]!.field).toBe('madreEscolaridadId');
  });

  it('medio Pediatra exige pediatra', async () => {
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ medioReferenciaId: medio('PED') })),
      'VALIDATION',
    );
    expect(issues[0]!.field).toBe('pediatraId');
    const [p] = await listPediatras(t.db);
    await expect(
      crearAtencion(ctx, valid({ medioReferenciaId: medio('PED'), pediatraId: p!.id })),
    ).resolves.toBeTypeOf('string');
  });

  it('medio Otro exige texto', async () => {
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ medioReferenciaId: medio('OTRO') })),
      'VALIDATION',
    );
    expect(issues[0]!.field).toBe('medioReferenciaOtro');
  });

  it('máximo un estudio metabólico', async () => {
    const ind = paquete('IND');
    const issues = await issuesOf(
      crearAtencion(
        ctx,
        valid({
          paqueteId: ind.id,
          estudios: [
            { estudioId: estudio('MB'), estado: 'realizado' },
            { estudioId: estudio('MA'), estado: 'realizado' },
          ],
        }),
      ),
      'VALIDATION',
    );
    expect(issues[0]!.message).toMatch(/metabólico/);
  });

  it('fecha futura', async () => {
    const issues = await issuesOf(crearAtencion(ctx, valid({ fecha: '2026-10-16' })), 'VALIDATION');
    expect(issues[0]!.field).toBe('fecha');
  });

  it('descarta el pediatra si el medio no lo requiere', async () => {
    const [p] = await listPediatras(t.db);
    const id = await crearAtencion(ctx, valid({ pediatraId: p!.id }));
    expect((await getAtencion(t.db, id)).pediatraId).toBeNull();
  });
});

describe('reglas de negocio (§5.2): advertencias', () => {
  it('fecha con más de 7 días pide confirmación', async () => {
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ fecha: '2026-10-01' })),
      'CONFIRMATION_REQUIRED',
    );
    expect(issues[0]!.field).toBe('fecha');
    await expect(
      crearAtencion(ctx, valid({ fecha: '2026-10-01' }), { confirmarAdvertencias: true }),
    ).resolves.toBeTypeOf('string');
  });

  it('fecha de otro mes', async () => {
    clock.set(() => new Date(2026, 10, 2, 12));
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ fecha: '2026-10-30' })),
      'CONFIRMATION_REQUIRED',
    );
    expect(issues[0]!.message).toMatch(/mes distinto/);
  });

  it('estudios distintos a la composición del paquete', async () => {
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ estudios: [{ estudioId: estudio('CARDIO'), estado: 'realizado' }] })),
      'CONFIRMATION_REQUIRED',
    );
    expect(issues[0]!.message).toBe(
      'Paquete 4 sin Tamiz auditivo, Tamiz visual, Tamiz de cadera, ¿correcto?',
    );
  });

  it('folio no consecutivo', async () => {
    await crearAtencion(ctx, valid());
    const issues = await issuesOf(crearAtencion(ctx, valid({ folio: 3365 })), 'CONFIRMATION_REQUIRED');
    expect(issues[0]!.message).toBe('El folio salta de 3359 a 3365');
  });

  it('padre "No proporcionado" incompleto', async () => {
    const issues = await issuesOf(
      crearAtencion(ctx, valid({ padreRangoEdadId: item('rango_edad_padres', 'ND') })),
      'CONFIRMATION_REQUIRED',
    );
    expect(issues[0]!.field).toBe('padreEscolaridadId');
  });
});

describe('sugerencias del formulario', () => {
  it('en < 1 mes sugiere visual y cadera como pendientes', () => {
    const r = estudiosSugeridos(s, paquete('PAQ4').id, item('rango_edad_paciente', 'LT1M'), true);
    expect(r.map((e) => e.estado)).toEqual(['realizado', 'realizado', 'pendiente', 'pendiente']);
    const r2 = estudiosSugeridos(s, paquete('PAQ4').id, item('rango_edad_paciente', '1_3M'), true);
    expect(r2.every((e) => e.estado === 'realizado')).toBe(true);
  });
});

describe('edición y borrado', () => {
  it('editar conserva el valor inactivo que ya tenía y registra el diff', async () => {
    const id = await crearAtencion(ctx, valid());
    await setActivo(ctx, 'medios_referencia', medio('FB'), false);
    await actualizarAtencion(ctx, id, valid({ notas: 'Revisado' }));
    const [log] = await consultarBitacora(t.db, { entidad: 'atencion', entidadId: id, accion: 'editar' });
    expect(log!.despues).toEqual({ notas: 'Revisado' });
    // Un registro nuevo ya no puede usar el medio inactivo
    const issues = await issuesOf(crearAtencion(ctx, valid({ folio: 3360 })), 'VALIDATION');
    expect(issues[0]!.field).toBe('medioReferenciaId');
  });

  it('un pendiente que pasa a realizado al editar guarda la fecha de completado', async () => {
    const p = paquete('PAQ4');
    const estudios = p.estudioIds.map((estudioId, i) => ({
      estudioId,
      estado: (i < 2 ? 'realizado' : 'pendiente') as 'realizado' | 'pendiente',
    }));
    const id = await crearAtencion(ctx, valid({ estudios }));
    await actualizarAtencion(
      ctx,
      id,
      valid({ estudios: estudios.map((e) => ({ ...e, estado: 'realizado' as const })) }),
    );
    const a = await getAtencion(t.db, id);
    expect(a.estudios.filter((e) => e.fechaRealizado === '2026-10-15')).toHaveLength(2);
  });

  it('borrado lógico con deshacer; NUMERO se recalcula', async () => {
    const a1 = await crearAtencion(ctx, valid({ fecha: '2026-10-14' }));
    await crearAtencion(ctx, valid({ folio: 3360 }));
    const rango = { desde: '2026-10-01', hasta: '2026-10-31' };
    expect((await listAtenciones(t.db, rango)).map((r) => r.numero)).toEqual([2, 1]);

    await eliminarAtencion(ctx, a1, 'Duplicado');
    const after = await listAtenciones(t.db, rango);
    expect(after.map((r) => [r.folio, r.numero])).toEqual([[3360, 1]]);

    await restaurarAtencion(ctx, a1);
    expect(await listAtenciones(t.db, rango)).toHaveLength(2);
  });
});
