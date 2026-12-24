import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarServidor } from './app.ts';
import { abrirBanco } from './banco.ts';
import { lerConfig } from './config.ts';
import { criarContasTeste } from './contas.ts';
import { envioDeEmail } from './email.ts';

const cfg = lerConfig();
const b = await abrirBanco({ url: cfg.databaseUrl, pasta: cfg.dados });
const s = await criarServidor(b, cfg, envioDeEmail(cfg));
const [{ n }] = await b.q('select count(*)::int as n from usuarios');
if (!n && cfg.contasTeste) {
  const arq = join(cfg.dados, 'contas-teste.txt');
  writeFileSync(arq, await criarContasTeste(b, s.contas), { mode: 0o600 });
  console.log(`Contas fictícias criadas. Usuários e senhas em ${arq}`);
}
// Hospedagem sem acesso a arquivos: a senha inicial da administração vem do ambiente. Só vale na criação da conta.
if (cfg.adminSenha && !(await b.q("select 1 from usuarios where papel = 'admin'")).length) {
  await s.contas.cadastrar({ nome: 'Administração', usuario: 'administracao', email: 'administracao@exemplo.invalid', senha: cfg.adminSenha }, { papel: 'admin', teste: true });
  console.log('Conta administracao criada com a senha de ADMIN_SENHA.');
}
s.http.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `A porta ${cfg.porta} está ocupada. Defina outra em PORTA no arquivo .env.` : e);
  void b.fechar().finally(() => process.exit(1));
});
s.http.listen(cfg.porta, async () => {
  const retomadas = await s.arena.restaurar();
  console.log(`${cfg.marca} (demonstração) em http://localhost:${cfg.porta} · ${b.tipo}${retomadas ? ` · ${retomadas} partida(s) retomada(s)` : ''}`);
});
let saindo = false;
for (const sinal of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.on(sinal, async () => {
  if (saindo) return;
  saindo = true;
  await s.fechar();
  await b.fechar();
  process.exit(0);
});
