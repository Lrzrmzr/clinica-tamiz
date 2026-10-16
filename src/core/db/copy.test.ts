import { createTestDb, insertAtencionRaw } from '@/test-utils/db';
import { dumpDatabase, restoreDump } from './copy';
import { createMemoryDb } from './sqljs-node';

describe('volcado y restauración genéricos', () => {
  it('copia esquema, datos, índices y triggers a otra base', async () => {
    const src = await createTestDb();
    await insertAtencionRaw(src, { folio: 1 }, { CARDIO: 'realizado' });
    const dump = await dumpDatabase(src.db);

    const dst = await createMemoryDb();
    await dst.exec('CREATE TABLE basura (x); INSERT INTO basura VALUES (1)');
    await restoreDump(dst, dump);

    const count = async (t: string) => (await dst.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))!.n;
    expect(await count('atenciones')).toBe(1);
    expect(await count('atencion_estudios')).toBe(1);
    expect(await count('pediatras')).toBe(63);
    expect(await dst.get("SELECT name FROM sqlite_master WHERE name = 'basura'")).toBeUndefined();
    // El trigger de código inmutable viaja con la copia
    await expect(dst.run("UPDATE paquetes SET code = 'X' WHERE code = 'PAQ4'")).rejects.toThrow(
      /CODIGO_INMUTABLE/,
    );
    // Las llaves foráneas vuelven a estar activas
    await expect(dst.run("INSERT INTO paquete_estudios VALUES ('no', 'existe')")).rejects.toThrow(
      /FOREIGN KEY/,
    );
  });

  it('si el volcado es inconsistente no cambia la base destino', async () => {
    const dst = await createMemoryDb();
    await dst.exec('CREATE TABLE t (v INTEGER); INSERT INTO t VALUES (7)');
    await expect(
      restoreDump(dst, {
        tables: [
          { name: 'p', sql: 'CREATE TABLE p (id TEXT PRIMARY KEY)', rows: [] },
          { name: 'h', sql: 'CREATE TABLE h (p TEXT REFERENCES p(id))', rows: [{ p: 'x' }] },
        ],
        extras: [],
      }),
    ).rejects.toThrow(/referencias inválidas/);
    expect(await dst.get('SELECT v FROM t')).toEqual({ v: 7 });
  });
});
