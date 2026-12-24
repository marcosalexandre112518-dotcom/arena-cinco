/** Roda os testes de servidor contra um PostgreSQL de verdade, temporário, baixado pelo pacote embedded-postgres. */
import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const registro: string[] = [];
// O pacote encerra o processo com código 0 mesmo se a subida falhar: sem este aviso, a falha pareceria aprovação.
process.exitCode = 1;
const porta = await new Promise<number>((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)); }); });
const pasta = mkdtempSync(join(tmpdir(), 'arena-pg-'));
const pg = new EmbeddedPostgres({ databaseDir: pasta, user: 'teste', password: 'teste', port: porta, persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'max_connections=200'], onLog: (m) => registro.push(String(m)), onError: (m) => registro.push(String(m)) });
let codigo = 1;
try {
  await pg.initialise();
  await pg.start();
  const arquivos = ['partidas', 'integridade', 'prazos', 'contas', 'campeonato'].map((n) => `testes/${n}.test.ts`);
  codigo = await new Promise<number>((ok) => spawn(process.execPath, ['--no-warnings', '--test', '--test-force-exit', ...arquivos], { stdio: 'inherit',
    env: { ...process.env, TESTE_DATABASE_URL: `postgres://teste:teste@localhost:${porta}/postgres` } }).on('exit', (c) => ok(c ?? 1)));
} catch (e) {
  console.error('Falha ao rodar no PostgreSQL:', e, registro.slice(-15).join(''));
} finally {
  await pg.stop().catch(() => {});
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(codigo ? 'PostgreSQL: FALHOU' : 'PostgreSQL: testes aprovados');
process.exit(codigo);
