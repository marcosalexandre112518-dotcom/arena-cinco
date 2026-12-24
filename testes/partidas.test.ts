import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { IdJogo } from '../motores/tipos.ts';
import { conferirRazao } from '../server/carteira.ts';
import { Cliente, comecar, jogadores, jogarAteOFim, subir, type Srv } from './servidor-util.ts';

let s: Srv, cs: Cliente[];
before(async () => { s = await subir(); cs = await jogadores(s.url, ['ana', 'bia', 'caio', 'davi']); });
after(async () => { cs.forEach((c) => c.s.close()); await s.fechar(); await s.b.fechar(); });

const casos: [IdJogo, number, number][] = [['dama', 2, 1], ['naval', 2, 1], ['sueca', 4, 2], ['cores', 3, 1], ['sinuca', 2, 1]];
for (const [jogo, n, nVenc] of casos) test(`${jogo}: ${n} contas jogam pela rede até o fim, com créditos e histórico coerentes`, async () => {
  const js = cs.slice(0, n), antes = await Promise.all(js.map((c) => c.saldo()));
  const id = await comecar(jogo, js, { modo: 'competitiva', entrada: 50 });
  assert.deepEqual(await Promise.all(js.map((c) => c.saldo())), antes.map((x) => x - 50));
  const fim = await jogarAteOFim(js, n);
  assert.equal(fim.status, 'concluida');
  const venc: number[] = fim.resultado.tipo === 'vitoria' ? fim.resultado.vencedores : [];
  const premio = Math.ceil((50 * n - Math.floor(5 * n)) / nVenc);
  for (const [i, c] of js.entries()) {
    const ganho = venc.length ? (venc.includes(i) ? premio : 0) : 50;
    assert.equal(await c.saldo(), antes[i] - 50 + ganho);
    const h = await c.api(`/historico/${id}`);
    assert.equal(h.premio, ganho);
    assert.equal(h.resultado, venc.length ? (venc.includes(i) ? 'vitoria' : 'derrota') : 'empate');
    assert.equal(h.creditos.reduce((t: number, x: any) => t + x.valor, 0), ganho - 50);
    assert.ok(h.eventos.length > 2);
  }
  assert.equal((await conferirRazao(s.b)).ok, true);
});

