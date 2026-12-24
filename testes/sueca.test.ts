import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jogaveis, NAIPES, ORDEM, pontosDe, sueca, valorDaMao, vencedorDaVaza } from '../motores/sueca.ts';
import { partidaCompleta, semente } from './util.ts';
const r = semente(9);
test('baralho de 40 cartas e 120 pontos; 10 por pessoa; trunfo é a última do distribuidor', () => {
  for (let s = 0; s < 50; s++) {
    const e = sueca.criar(4, semente(s)), todas = e.maos.flat();
    assert.equal(new Set(todas).size, 40);
    assert.equal(pontosDe(todas), 120);
    assert.ok(e.maos.every((m) => m.length === 10));
    assert.equal(e.maos[e.distribuidor].at(-1), e.trunfo);
    assert.equal(e.turno, (e.distribuidor + 1) % 4);
  }
});
test('hierarquia A 7 R V D 6 5 4 3 2, trunfo e naipe da saída', () => {
  assert.equal(ORDEM.join(''), 'A7RVD65432');
  const v = (cs: string[], t: string) => vencedorDaVaza(cs.map((carta, assento) => ({ assento, carta })), t);
  assert.equal(v(['OR', 'O7', 'OA', 'O2'], 'P'), 2);
  assert.equal(v(['OD', 'OV', 'O6', 'O5'], 'P'), 1);
  assert.equal(v(['OA', 'P2', 'O7', 'P3'], 'P'), 3);
  assert.equal(v(['O2', 'EA', 'CA', 'E7'], 'P'), 0);
});
test('obrigação de acompanhar o naipe', () => {
  const mesa = [{ assento: 0, carta: 'O2' }];
  assert.deepEqual(jogaveis(['OA', 'P3', 'CA'], mesa), ['OA']);
  assert.deepEqual(jogaveis(['P3', 'CA'], mesa), ['P3', 'CA']);
  const e = sueca.criar(4, r);
  e.turno = 1; e.mesa = mesa; e.maos[1] = ['OA', 'P3'];
  assert.throws(() => sueca.aplicar(e, 1, { tipo: 'jogar', carta: 'P3' }, r), /acompanhar o naipe de ouros/);
  assert.throws(() => sueca.aplicar(e, 1, { tipo: 'jogar', carta: 'C7' }, r), /não está na sua mão/);
  assert.throws(() => sueca.aplicar(e, 2, { tipo: 'jogar', carta: 'OA' }, r), /sua vez/);
});
test('pontuação da mão', () => {
  assert.deepEqual([60, 61, 90, 91, 119, 120].map(valorDaMao), [0, 1, 1, 2, 2, 4]);
});
function ultimaVaza(pontos: [number, number], cartas: string[], jogos: [number, number] = [0, 0]) {
  let e = sueca.criar(4, semente(3));
  e.maos = cartas.map((c) => [c]); e.turno = 0; e.trunfo = 'P2'; e.pontos = pontos; e.jogos = jogos;
  for (let i = 0; i < 4; i++) e = sueca.aplicar(e, i, { tipo: 'jogar', carta: cartas[i] }, r).estado;
  return e;
}
test('60 a 60 não pontua e a partida segue com novo distribuidor', () => {
  const e = ultimaVaza([49, 60], ['OA', 'O2', 'O3', 'O4']);
  assert.deepEqual(e.jogos, [0, 0]);
  assert.equal(e.numeroMao, 2);
  assert.equal(e.fim, null);
});
test('61 vale 1, 91 vale 2, 120 encerra na hora', () => {
  assert.deepEqual(ultimaVaza([50, 59], ['OA', 'O2', 'O3', 'O4']).jogos, [1, 0]);
  assert.deepEqual(ultimaVaza([80, 29], ['OA', 'O2', 'O3', 'O4']).jogos, [2, 0]);
  const e = ultimaVaza([109, 0], ['OA', 'O2', 'O3', 'O4']);
  assert.deepEqual(e.fim?.tipo === 'vitoria' && e.fim.vencedores, [0, 2]);
});
test('a visão mostra só a própria mão', () => {
  const e = sueca.criar(4, r), v = JSON.stringify(sueca.visao(e, 0));
  for (const s of [1, 2, 3]) for (const c of e.maos[s]) if (c !== e.trunfo) assert.ok(!v.includes(`"${c}"`));
});
test('partidas completas conservam cartas e pontos', () => {
  for (let s = 0; s < 40; s++) {
    const { e, resultado } = partidaCompleta(sueca, 4, s, (x) => {
      const n = x.maos.flat().length + x.mesa.length + (x.vazas[0] + x.vazas[1]) * 4;
      if (!x.fim) assert.equal(n, 40);
    });
    assert.equal(resultado.tipo, 'vitoria');
    assert.ok(Math.max(...e.jogos) === 4 && Math.min(...e.jogos) < 4);
  }
  assert.equal(NAIPES.length, 4);
});
