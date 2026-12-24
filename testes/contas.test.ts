import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { calcularAcerto } from '../motores/acerto.ts';
import { deltasElo } from '../server/arena.ts';
import { conferirRazao, transferir } from '../server/carteira.ts';
import { ate, Cliente, comecar, jogadores, SENHA, subir, type Srv } from './servidor-util.ts';

let s: Srv, a: Cliente, b: Cliente;
const enviados: Record<string, string> = {};
before(async () => { s = await subir({}, undefined, async (para, link) => { enviados[para] = link; }); [a, b] = await jogadores(s.url, ['ana', 'bia']); });
after(async () => { a.s.close(); b.s.close(); await s.fechar(); await s.b.fechar(); });
const novo = (u: string, x = {}) => new Cliente(s.url, u).bruto('/cadastro', 'POST', { nome: 'Teste', usuario: u, email: `${u}@x.invalid`, senha: SENHA, aceite: true, ...x });

test('cadastro: unicidade, senha fraca, aceite e nada de senha exposta', async () => {
  assert.equal((await novo('ANA')).status, 409);
  assert.equal((await novo('zeca', { senha: '123' })).status, 400);
  assert.equal((await novo('zeca', { senha: 'zeca-zeca-1' })).status, 400);
  assert.equal((await novo('zeca', { aceite: false })).status, 400);
  assert.equal((await novo('josé')).status, 400);
  const eu = JSON.stringify(await a.api('/eu'));
  assert.ok(!/scrypt|senha/i.test(eu));
  assert.match((await s.b.q('select senha from usuarios limit 1'))[0].senha, /^scrypt\$/);
});
test('login, sessão obrigatória e bloqueio de origem externa', async () => {
  const c = new Cliente(s.url, 'ana');
  assert.equal((await c.bruto('/carteira')).status, 401);
  assert.equal((await c.bruto('/entrar', 'POST', { login: 'ana', senha: 'errada-errada' })).status, 401);
  assert.equal((await c.bruto('/entrar', 'POST', { login: 'ana', senha: SENHA })).status, 200);
  assert.equal((await c.bruto('/carteira/restaurar', 'POST', { confirmo: true }, { origin: 'http://malicioso.invalid' })).status, 403);
  const x = new Cliente(s.url, 'x');
  await assert.rejects(x.conectar(), /sessao/);
});
test('encerrar outras sessões derruba a conexão e trocar a senha exige a atual', async () => {
  const c = new Cliente(s.url, 'bia');
  await c.api('/entrar', 'POST', { login: 'bia', senha: SENHA });
  await c.conectar();
  await b.api('/sessoes/outras', 'DELETE');
  await ate(() => !c.s.connected);
  assert.equal((await c.bruto('/eu')).status, 401);
  await assert.rejects(b.api('/senha', 'PUT', { atual: 'nao-e-essa', nova: 'outra-senha-forte' }), /incorreta/);
});
test('verificação de e-mail por link de uso único', async () => {
  const t = new URL(enviados['ana@exemplo.invalid']).searchParams.get('token');
  await a.api('/verificar-email', 'POST', { token: t });
  assert.equal((await a.api('/eu')).emailVerificado, true);
  await assert.rejects(a.api('/verificar-email', 'POST', { token: t }), /inválido/);
});
test('acerto: inteiros, soma exata e arredondamento a favor de quem vence', () => {
  assert.deepEqual(calcularAcerto(50, 2, 1, 10), { total: 100, premio: 90, comissao: 10 });
  assert.deepEqual(calcularAcerto(50, 4, 2, 10), { total: 200, premio: 90, comissao: 20 });
  assert.deepEqual(calcularAcerto(5, 4, 2, 15), { total: 20, premio: 9, comissao: 2 });
  for (let e = 1; e < 60; e++) for (const [n, v] of [[2, 1], [3, 1], [4, 1], [4, 2]]) for (const p of [0, 3, 10, 50]) {
    const r = calcularAcerto(e, n, v, p);
    assert.ok(Number.isInteger(r.premio) && r.premio * v + r.comissao === e * n && r.comissao >= 0 && r.comissao <= (e * n * p) / 100);
  }
});
test('Elo: soma zero e favorito ganha menos', () => {
  assert.deepEqual(deltasElo([1200, 1200], [0], false, false), [16, -16]);
  assert.ok(deltasElo([1600, 1200], [0], false, false)[0] < 5);
  assert.deepEqual(deltasElo([1200, 1200, 1200, 1200], [0, 2], false, true), [16, -16, 16, -16]);
});
test('carteira: concorrência, chave única e saldo nunca negativo', async () => {
  const mov = (v: number) => [{ conta: `u:${a.id}`, valor: -v }, { conta: 'plataforma', valor: v }], antes = await a.saldo();
  const mesma = await Promise.all(Array.from({ length: 10 }, () => s.b.tx((c) => transferir(c, 'teste:unica', 'entrada', mov(100)))));
  assert.equal(mesma.filter(Boolean).length, 1);
  assert.equal(await a.saldo(), antes - 100);
  const rs = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => s.b.tx((c) => transferir(c, `teste:${i}`, 'entrada', mov(100)))));
  assert.equal(rs.filter((r) => r.status === 'fulfilled').length, 9);
  assert.equal(await a.saldo(), 0);
  await assert.rejects(s.b.tx((c) => transferir(c, 'torta', 'entrada', [{ conta: 'plataforma', valor: 5 }])), /desequilibrada/);
  await assert.rejects(s.b.tx((c) => transferir(c, 'fracao', 'entrada', mov(0.5))), /inteiro/);
  assert.equal((await conferirRazao(s.b)).ok, true);
});
test('restauração explícita, só abaixo do saldo inicial, sem duplicar em cliques simultâneos', async () => {
  await assert.rejects(a.api('/carteira/restaurar', 'POST', {}), /Confirme/);
  await assert.rejects(a.api('/salas', 'POST', { jogo: 'dama', publica: true, modo: 'competitiva', entrada: 50 }), /insuficiente/);
  await Promise.allSettled([1, 2, 3].map(() => a.api('/carteira/restaurar', 'POST', { confirmo: true })));
  assert.equal(await a.saldo(), 1000);
  await assert.rejects(a.api('/carteira/restaurar', 'POST', { confirmo: true }), /abaixo/);
});
test('registros são imutáveis no próprio banco', async () => {
  const id = await comecar('dama', [a, b]);
  await a.api(`/partidas/${id}/desistir`, 'POST', { confirmo: true });
  await assert.rejects(s.b.q(`update partidas set resultado = '{}'::jsonb where id = $1`, [id]), /encerrada/);
  await assert.rejects(s.b.q('delete from eventos where partida_id = $1', [id]), /imutável/);
  await assert.rejects(s.b.q('update lancamentos set valor = 9'), /imutável/);
  await assert.rejects(s.b.q('delete from auditoria').then(() => s.b.q(`insert into auditoria(acao) values ('x')`)).then(() => s.b.q('delete from auditoria')), /imutável/);
});
test('limites: reduzir vale na hora, aumentar espera 24 h; pausa impede entrar em sala', async () => {
  await b.api('/limites', 'PUT', { limitePartidas: 1, lembreteMin: 30 });
  await assert.rejects(b.api('/treino', 'POST', { jogo: 'dama', participantes: 2 }), /limite de 1 partida/);
  assert.equal((await b.api('/limites', 'PUT', { limitePartidas: 50, lembreteMin: 30 })).agendado, true);
  assert.equal((await b.api('/eu')).limitePartidas, 1);
  await a.api('/pausa', 'POST', { dias: 2, confirmo: true });
  await a.api('/pausa', 'POST', { dias: 1, confirmo: true });
  assert.ok(+new Date((await a.api('/eu')).pausaAte) > Date.now() + 1.9 * 86400_000, 'pausa não encurta');
  await assert.rejects(a.api('/salas', 'POST', { jogo: 'dama', publica: true, modo: 'amistosa', entrada: 0 }), /pausa/);
});
test('administração: acesso separado, permissões por função e trilha', async () => {
  assert.equal((await a.bruto('/admin/painel')).status, 401);
  assert.equal((await a.bruto('/admin/entrar', 'POST', { login: 'ana', senha: SENHA })).status, 401);
  await s.contas.cadastrar({ nome: 'Adm', usuario: 'chefe', email: 'chefe@x.invalid', senha: SENHA }, { papel: 'admin', teste: true });
  await s.contas.cadastrar({ nome: 'Mod', usuario: 'modera', email: 'mod@x.invalid', senha: SENHA }, { papel: 'moderador', teste: true });
  const adm = new Cliente(s.url, 'chefe'), mod = new Cliente(s.url, 'modera');
  await adm.api('/admin/entrar', 'POST', { login: 'chefe', senha: SENHA });
  await mod.api('/admin/entrar', 'POST', { login: 'modera', senha: SENHA });
  assert.equal((await adm.bruto('/entrar', 'POST', { login: 'chefe', senha: SENHA })).status, 403);
  assert.equal((await adm.api('/admin/painel')).razao.ok, true);
  assert.equal((await mod.bruto('/admin/auditoria')).status, 403);
  const [p] = await b.api('/historico');
  await b.api(`/historico/${p.id}/denuncia`, 'POST', { motivo: 'conduta', detalhe: 'Desistiu logo no começo.' });
  const [d] = await mod.api('/admin/denuncias');
  await mod.api(`/admin/denuncias/${d.id}`, 'POST', { status: 'improcedente', parecer: 'Desistência é permitida.' });
  assert.equal((await b.api(`/historico/${p.id}`)).denuncia.status, 'improcedente');
  await assert.rejects(mod.api(`/admin/usuarios/${b.id}/suspensao`, 'POST', { suspender: true }), /Fundamento/);
  await mod.api(`/admin/usuarios/${b.id}/suspensao`, 'POST', { suspender: true, fundamento: 'Teste de suspensão auditada.' });
  await assert.rejects(b.api('/treino', 'POST', { jogo: 'dama', participantes: 2 }), /suspensa/);
  const { id } = await b.api('/chamados', 'POST', { assunto: 'Contestação', texto: 'Quero contestar a suspensão.' });
  await mod.api(`/admin/chamados/${id}`, 'POST', { texto: 'Vamos rever.' });
  assert.equal((await b.api(`/chamados/${id}`)).mensagens.length, 2);
  assert.ok((await adm.api('/admin/auditoria')).some((x: any) => x.acao === 'suspendeu conta' && x.autor === 'modera'));
  for (const m of ['PUT', 'POST', 'PATCH', 'DELETE']) assert.equal((await adm.bruto(`/admin/partidas/${p.id}`, m, { resultado: 'x' })).status, 404);
});
test('partida em andamento: a equipe não vê cartas nem frotas', async () => {
  const c = await jogadores(s.url, ['caio', 'davi']), id = await comecar('naval', c);
  await c[0].enviar({ tipo: 'posicionar', frota: [0, 2, 4, 6, 8].map((l) => ({ l, c: 0, v: false })) });
  const adm = new Cliente(s.url, 'chefe');
  await adm.api('/admin/entrar', 'POST', { login: 'chefe', senha: SENHA });
  const p = await adm.api(`/admin/partidas/${id}`);
  assert.equal(p.estadoFinal, null);
  assert.ok(p.eventos.every((e: any) => e.acao === null));
  c.forEach((x) => x.s.close());
});
