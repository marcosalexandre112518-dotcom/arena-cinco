import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { IdJogo } from '../motores/tipos.ts';
import { ate, Cliente, jogadores, jogarAteOFim, subir, type Srv } from './servidor-util.ts';

let s: Srv, cs: Cliente[];
before(async () => { s = await subir(); cs = await jogadores(s.url, ['ana', 'bia', 'caio', 'davi']); });
after(async () => { cs.forEach((c) => c.s.close()); await s.fechar(); await s.b.fechar(); });

const casos: [IdJogo, number, number][] = [['dama', 2, 1], ['naval', 2, 1], ['sueca', 4, 2], ['cores', 3, 1], ['sinuca', 2, 1]];
test('treino com robô funciona nos cinco jogos e não mexe em créditos nem no ranking', async () => {
  const [a] = cs, saldo = await a.saldo(), rk = await a.api('/ranking');
  for (const [jogo, n] of casos) {
    const { partidaId } = await a.api('/treino', 'POST', { jogo, participantes: n });
    await ate(() => a.visao.id === partidaId);
    assert.ok(a.visao.jogadores.filter((j: any) => j.robo).length === n - 1);
    if (jogo !== 'naval') await jogarAteOFim([a], 2, 60000);
    else await a.api(`/partidas/${partidaId}/desistir`, 'POST', { confirmo: true });
    await ate(() => !s.arena.vivas.has(partidaId));
  }
  assert.equal(await a.saldo(), saldo);
  assert.deepEqual(await a.api('/ranking'), rk);
});

