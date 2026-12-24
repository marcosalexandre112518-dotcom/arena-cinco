import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESQUEMA } from './esquema.ts';

export interface Consulta { q<T = any>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Banco extends Consulta {
  tipo: string;
  tx<T>(fn: (c: Consulta) => Promise<T>): Promise<T>;
  fechar(): Promise<void>;
}

/** `pasta` vazia = banco em memória (testes). */
export async function abrirBanco(o: { url?: string; pasta?: string }): Promise<Banco> {
  const b = o.url ? await comPostgres(o.url) : await comPglite(o.pasta);
  await b.tx((c) => c.q('select pg_advisory_xact_lock(4600)').then(() => (c as any).exec(ESQUEMA)));
  return b;
}

async function comPglite(pasta?: string): Promise<Banco> {
  const { PGlite } = await import('@electric-sql/pglite');
  let trava = '';
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    trava = join(pasta, 'em-uso.pid'); // o banco embutido aceita um processo por vez
    if (existsSync(trava)) {
      const pid = Number(readFileSync(trava, 'utf8'));
      let vivo = false;
      try { process.kill(pid, 0); vivo = pid !== process.pid; } catch { /* processo já terminou */ }
      if (vivo) throw new Error(`O banco em ${pasta} já está em uso pelo processo ${pid}. Pare o servidor antes.`);
    }
    writeFileSync(trava, String(process.pid));
  }
  const db = await PGlite.create(pasta ? join(pasta, 'banco') : undefined);
  const env = (x: any): Consulta & { exec(s: string): Promise<unknown> } => ({
    q: async (s, p) => (await x.query(s, p)).rows, exec: (s) => x.exec(s),
  });
  return {
    tipo: 'PGlite (Postgres embutido)', ...env(db),
    tx: (fn) => db.transaction((t) => fn(env(t))) as any,
    fechar: async () => { await db.close(); if (trava) rmSync(trava, { force: true }); },
  };
}

async function comPostgres(url: string): Promise<Banco> {
  const pg = (await import('pg')).default;
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  pool.on('error', (e) => console.error('Conexão com o banco perdida:', e.message));
  const env = (x: any) => ({ q: async (s: string, p?: unknown[]) => (await x.query(s, p)).rows, exec: (s: string) => x.query(s) });
  return {
    tipo: 'PostgreSQL', ...env(pool),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const r = await fn(env(c));
        await c.query('commit');
        return r;
      } catch (e) {
        await c.query('rollback').catch(() => {});
        throw e;
      } finally { c.release(); }
    },
    fechar: () => pool.end(),
  };
}
