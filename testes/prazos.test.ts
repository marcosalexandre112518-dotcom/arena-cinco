import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Banco } from '../server/banco.ts';
import { conferirRazao } from '../server/carteira.ts';
import { ate, bancoDeTeste, comecar, jogadores, subir } from './servidor-util.ts';
const FATOR = 0.02; // 60 s viram 1,2 s
let b0: Banco; // um banco para o arquivo; cada teste usa contas próprias
before(async () => { b0 = await bancoDeTeste(); });
after(() => b0.fechar());

test('abandono: vencido o prazo de reconexão, o ausente perde', async () => {
  const s = await subir({ fatorTempo: FATOR }, b0), [a, b] = await jogadores(s.url, ['ana1', 'bia1']);
  await comecar('naval', [a, b], { modo: 'competitiva', entrada: 100 });
  b.s.close();
  await ate(() => a.visao.status === 'concluida');
  assert.match(a.visao.resultado.motivo, /abandono/);
  assert.deepEqual(a.visao.resultado.vencedores, [a.visao.assento]);
  assert.deepEqual([await a.saldo(), await b.saldo()], [1080, 900]);
  a.s.close(); await s.fechar();
});
test('todos ausentes: cancelamento com devolução integral e sem comissão', async () => {
  const s = await subir({ fatorTempo: FATOR }, b0), [a, b] = await jogadores(s.url, ['ana2', 'bia2']);
  await comecar('dama', [a, b], { modo: 'competitiva', entrada: 200 });
  a.s.close(); b.s.close();
  await ate(() => s.arena.vivas.size === 0);
  assert.deepEqual([await a.saldo(), await b.saldo()], [1000, 1000]);
  assert.equal((await a.api('/historico'))[0].status, 'cancelada');
  assert.equal((await conferirRazao(s.b)).ok, true);
  await s.fechar();
});
test('tempo da vez: derrota na Dama; em Cartas de Cores os demais continuam', async () => {
  const s = await subir({ fatorTempo: FATOR }, b0), cs = await jogadores(s.url, ['ana3', 'bia3', 'caio3']);
  await comecar('dama', cs.slice(0, 2));
  const lento = cs[0].visao.vez[0];
  await ate(() => cs[0].visao.status === 'concluida');
  assert.deepEqual(cs[0].visao.resultado.vencedores, [1 - lento]);
  await comecar('cores', cs);
  await ate(() => cs[0].visao.jogadores.filter((j: any) => j.saiu).length === 1);
  assert.equal(cs[0].visao.status, 'ativa');
  await ate(() => cs[0].visao.status === 'concluida');
  cs.forEach((c) => c.s.close()); await s.fechar();
});
test('posicionamento naval esgotado coloca as duas frotas automaticamente', async () => {
  const s = await subir({ fatorTempo: FATOR }, b0), cs = await jogadores(s.url, ['ana4', 'bia4']);
  await comecar('naval', cs);
  await ate(() => cs[0].visao.estado.fase === 'batalha');
  assert.equal(cs[0].visao.status, 'ativa');
  assert.equal(cs[0].visao.estado.minhaFrota.length, 5);
  await cs[0].api(`/partidas/${cs[0].visao.id}/desistir`, 'POST', { confirmo: true });
  cs.forEach((c) => c.s.close()); await s.fechar();
});
test('reinício do servidor: a partida volta do mesmo ponto', async () => {
  const b = b0, s1 = await subir({}, b), cs = await jogadores(s1.url, ['ana5', 'bia5']);
  const id = await comecar('dama', cs, { modo: 'competitiva', entrada: 50 });
  const vez = cs.find((c) => c.visao.vez.includes(c.visao.assento))!;
  await vez.enviar({ tipo: 'mover', caminho: vez.visao.estado.legais[0].caminho });
  const tab = s1.arena.vivas.get(id)!.estado.tab;
  cs.forEach((c) => c.s.close());
  await s1.fechar();
  const s2 = await subir({}, b);
  assert.equal(await s2.arena.restaurar(), 1);
  for (const c of cs) { c.url = s2.url; await c.conectar(); c.visao = await c.api(`/partidas/${id}`); }
  assert.deepEqual(cs[0].visao.estado.tab, tab);
  const agora = cs.find((c) => c.visao.vez.includes(c.visao.assento))!;
  assert.notEqual(agora, vez);
  assert.equal((await agora.enviar({ tipo: 'mover', caminho: agora.visao.estado.legais[0].caminho })).ok, true);
  await cs[0].api(`/partidas/${id}/desistir`, 'POST', { confirmo: true });
  assert.equal((await conferirRazao(b)).ok, true);
  cs.forEach((c) => c.s.close()); await s2.fechar();
});
