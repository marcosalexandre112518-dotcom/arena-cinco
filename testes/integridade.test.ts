import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ate, Cliente, comecar, jogadores, subir, type Srv } from './servidor-util.ts';

let s: Srv, cs: Cliente[];
before(async () => { s = await subir(); cs = await jogadores(s.url, ['ana', 'bia', 'caio', 'davi']); });
after(async () => { cs.forEach((c) => c.s.close()); await s.fechar(); await s.b.fechar(); });

test('nenhum dado oculto do adversário chega ao navegador', async () => {
  const [a, b] = cs;
  a.recebido = [];
  await comecar('naval', [a, b]);
  await b.enviar({ tipo: 'posicionar', frota: [0, 2, 4, 6, 8].map((l) => ({ l, c: 0, v: false })) });
  await a.enviar({ tipo: 'posicionar', frota: [1, 3, 5, 7, 9].map((l) => ({ l, c: 5 - (l > 1 ? 0 : 0), v: false })) });
  await ate(() => a.visao.estado.fase === 'batalha');
  for (const r of a.recebido) { const e = JSON.parse(r).estado; assert.equal(e.frotaRival, null); assert.equal('frotas' in e, false); }
  await a.api(`/partidas/${a.visao.id}/desistir`, 'POST', { confirmo: true });
  await ate(() => b.visao.status === 'concluida');
  cs.forEach((c) => (c.recebido = []));
  await comecar('sueca', cs);
  const estado = s.arena.vivas.get(a.visao.id)!.estado;
  for (const r of a.recebido) for (const i of [1, 2, 3]) for (const carta of estado.maos[i]) if (carta !== estado.trunfo) assert.ok(!r.includes(`"${carta}"`), 'carta vazou');
  await a.api(`/partidas/${a.visao.id}/desistir`, 'POST', { confirmo: true });
  await ate(() => cs.every((c) => c.visao.status === 'concluida'));
});

test('recusa jogada inválida, fora de turno, repetida, desatualizada e de quem não participa', async () => {
  const [a, b, c] = cs;
  await comecar('dama', [a, b]);
  const vez = a.visao.vez.includes(a.visao.assento) ? a : b, outro = vez === a ? b : a, caminho = vez.visao.estado.legais[0].caminho;
  assert.equal((await outro.enviar({ tipo: 'mover', caminho })).codigo, 'jogada');
  assert.equal((await vez.enviar({ tipo: 'mover', caminho: [0, 63] })).codigo, 'jogada');
  assert.equal((await vez.enviar({ tipo: 'vencer' })).codigo, 'jogada');
  assert.equal((await c.enviar({ tipo: 'mover', caminho }, 0, randomUUID(), vez.visao.id)).ok, false);
  const id = randomUUID(), v = vez.visao.versao;
  const rs = await Promise.all([1, 2, 3].map(() => vez.enviar({ tipo: 'mover', caminho }, v, id)));
  assert.equal(rs.filter((r) => r.ok && !r.repetida).length, 1);
  assert.equal(rs.filter((r) => r.repetida).length, 2);
  assert.equal((await vez.enviar({ tipo: 'mover', caminho }, v)).codigo, 'desatualizada');
  assert.equal(vez.visao.versao, v + 1);
});

test('desconectar e reconectar mantém o estado e não duplica a jogada', async () => {
  const [a, b] = cs, vez = a.visao.vez.includes(a.visao.assento) ? a : b, outro = vez === a ? b : a;
  const id = randomUUID(), v = vez.visao.versao, caminho = vez.visao.estado.legais[0].caminho;
  await vez.enviar({ tipo: 'mover', caminho }, v, id);
  vez.s.close();
  await ate(() => outro.visao.jogadores.some((j: any) => j.voltaEm !== null));
  await vez.conectar();
  await ate(() => outro.visao.jogadores.every((j: any) => j.voltaEm === null));
  assert.equal((await vez.enviar({ tipo: 'mover', caminho }, v, id)).repetida, true); // reenvio após queda
  const r = await vez.api(`/partidas/${vez.visao.id}`);
  assert.equal(r.versao, v + 1);
  assert.deepEqual(r.estado.tab, outro.visao.estado.tab);
  await a.api(`/partidas/${a.visao.id}/desistir`, 'POST', { confirmo: true });
  await ate(() => b.visao.status === 'concluida');
  assert.equal((await vez.enviar({ tipo: 'mover', caminho }, v, id)).repetida, true); // mesmo depois do fim
});

test('sala exige lugares cheios e aceite da versão das regras; uma sala por pessoa', async () => {
  const [a, b, c] = cs;
  const sala = await a.api('/salas', 'POST', { jogo: 'dama', publica: true, modo: 'amistosa', entrada: 0 });
  await assert.rejects(a.api(`/salas/${sala.id}/pronto`, 'POST', { pronto: true, regras: 'outra' }), /regulamento/);
  await a.api(`/salas/${sala.id}/pronto`, 'POST', { pronto: true, regras: sala.regras });
  assert.equal(s.arena.vivas.size, 0);
  await assert.rejects(a.api('/salas', 'POST', { jogo: 'naval', publica: true, modo: 'amistosa', entrada: 0 }), /já está em uma sala/);
  await b.api('/salas/encontrar', 'POST', { jogo: 'dama', modo: 'amistosa', entrada: 0 });
  await assert.rejects(c.api(`/salas/${sala.id}/entrar`, 'POST', {}), /cheia/);
  await b.api(`/salas/${sala.id}/sair`, 'POST', {});
  await a.api(`/salas/${sala.id}/sair`, 'POST', {});
  assert.equal(s.arena.salas.size, 0);
});

test('a última vaga não é ocupada por duas pessoas ao mesmo tempo', async () => {
  const [a, b, c, d] = cs, sala = await a.api('/salas', 'POST', { jogo: 'dama', publica: true, modo: 'amistosa', entrada: 0 });
  const rs = await Promise.allSettled([b, c, d].map((x) => x.api(`/salas/${sala.id}/entrar`, 'POST', {})));
  assert.equal(rs.filter((r) => r.status === 'fulfilled').length, 1);
  for (const x of cs) await x.api(`/salas/${sala.id}/sair`, 'POST', {}).catch(() => {});
});

