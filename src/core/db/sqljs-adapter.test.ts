import { createMemoryDb } from './sqljs-node';
import { migrate } from './migrator';

describe('SqlJsAdapter', () => {
  it('ejecuta consultas parametrizadas', async () => {
    const db = await createMemoryDb();
    await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, nombre TEXT)');
    const r = await db.run('INSERT INTO t (nombre) VALUES (?), (?)', ['a', 'b']);
    expect(r.changes).toBe(2);
    expect(await db.all('SELECT nombre FROM t ORDER BY id')).toEqual([{ nombre: 'a' }, { nombre: 'b' }]);
    expect(await db.get('SELECT nombre FROM t WHERE id = ?', [2])).toEqual({ nombre: 'b' });
  });

  it('hace rollback si la transacción falla', async () => {
    const db = await createMemoryDb();
    await db.exec('CREATE TABLE t (v INTEGER)');
    await expect(
      db.transaction(async (tx) => {
        await tx.run('INSERT INTO t VALUES (1)');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await db.all('SELECT * FROM t')).toEqual([]);
  });

  it('serializa transacciones concurrentes', async () => {
    const db = await createMemoryDb();
    await db.exec('CREATE TABLE t (v INTEGER)');
    await Promise.all(
      [1, 2, 3].map((v) =>
        db.transaction(async (tx) => {
          await tx.run('INSERT INTO t VALUES (?)', [v]);
          await new Promise((r) => setTimeout(r, 5));
          await tx.run('INSERT INTO t VALUES (?)', [v * 10]);
        }),
      ),
    );
    expect((await db.all<{ v: number }>('SELECT v FROM t')).map((r) => r.v)).toEqual([1, 10, 2, 20, 3, 30]);
  });

  it('activa las llaves foráneas', async () => {
    const db = await createMemoryDb();
    await db.exec('CREATE TABLE p (id TEXT PRIMARY KEY); CREATE TABLE h (p TEXT REFERENCES p(id))');
    await expect(db.run("INSERT INTO h VALUES ('x')")).rejects.toThrow(/FOREIGN KEY/);
  });

  it('exporta e importa la imagen binaria', async () => {
    const db = await createMemoryDb();
    await db.exec("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('hola')");
    const bin = await db.exportBinary();
    const other = await createMemoryDb();
    await other.importBinary(bin);
    expect(await other.get('SELECT v FROM t')).toEqual({ v: 'hola' });
  });
});

describe('migrate', () => {
  const migrations = [
    { version: 1, name: 'a', up: 'CREATE TABLE a (x INTEGER);' },
    { version: 2, name: 'b', up: 'CREATE TABLE b (x INTEGER);' },
  ];

  it('aplica solo las pendientes y es idempotente', async () => {
    const db = await createMemoryDb();
    expect(await migrate(db, migrations.slice(0, 1))).toEqual({ applied: [1], current: 1 });
    expect(await migrate(db, migrations)).toEqual({ applied: [2], current: 2 });
    expect(await migrate(db, migrations)).toEqual({ applied: [], current: 2 });
  });

  it('no registra una migración fallida', async () => {
    const db = await createMemoryDb();
    await expect(migrate(db, [{ version: 1, name: 'mala', up: 'CREATE TABLE (' }])).rejects.toThrow();
    expect(await db.get('SELECT COUNT(*) AS n FROM schema_migrations')).toEqual({ n: 0 });
  });

  it('rechaza versiones duplicadas', async () => {
    const db = await createMemoryDb();
    await expect(migrate(db, [migrations[0]!, { ...migrations[1]!, version: 1 }])).rejects.toThrow(
      /duplicada/,
    );
  });
});
