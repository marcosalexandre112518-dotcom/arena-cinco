import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARALHO, cores, type EstadoCores } from '../motores/cores.ts';
import { partidaCompleta, semente } from './util.ts';
const r = semente(4);
function mesa(maos: string[][], topo: string, cor = topo[0], extra: Partial<EstadoCores> = {}): EstadoCores {
  const usadas = new Set([...maos.flat(), topo]);
  return { ...cores.criar(maos.length, () => 0), maos, descarte: [topo], cor, turno: 0, monte: BARALHO.filter((c) => !usadas.has(c)), ...extra };
}
const jogar = (e: EstadoCores, a: number, carta: string, x = {}) => cores.aplicar(e, a, { tipo: 'jogar', carta, ...x }, r).estado as EstadoCores;
const M = ['M1a', 'M2a', 'M3a'], N = ['F1a', 'F2a', 'F3a'], O = ['S1a', 'S2a', 'S3a'];

test('composição do baralho: 104 cartas únicas', () => {
  assert.equal(new Set(BARALHO).size, 104);
  assert.equal(BARALHO.filter((c) => c[0] === 'B').length, 24);
  assert.equal(BARALHO.filter((c) => c[0] === 'X').length, 8);
});
test('preparação: 7 cartas e número na mesa', () => {
  for (let s = 0; s < 60; s++) for (const n of [2, 3, 4]) {
    const e = cores.criar(n, semente(s));
    assert.ok(e.maos.every((m: string[]) => m.length === 7));
    assert.match(e.descarte[0], /^[BMFS][1-9]/);
    assert.equal(e.monte.length + n * 7 + 1, 104);
  }
});
test('compatibilidade por cor, número, símbolo e curinga', () => {
  const e = mesa([['B2a', 'M7a', 'F9a', 'XPa'], M], 'B7a');
  assert.equal(jogar(e, 0, 'B2a').turno, 1);
  assert.equal(jogar(e, 0, 'M7a').cor, 'M');
  assert.throws(() => jogar(e, 0, 'F9a'), /incompatível/);
  assert.throws(() => jogar(e, 0, 'XPa'), /Escolha a próxima cor/);
  assert.equal(jogar(e, 0, 'XPa', { cor: 'S' }).cor, 'S');
  assert.equal(jogar(mesa([['FBa', 'M1b', 'M4a'], M, N], 'SBa'), 0, 'FBa').cor, 'F');
});
test('Bloqueio, Inversão e Compra 2 com 2, 3 e 4 jogadores', () => {
  const x = ['B9a', 'B8a'], maos = (n: number, c: string) => [[c, ...x], [...M], [...N], [...O]].slice(0, n);
  assert.deepEqual([2, 3, 4].map((n) => jogar(mesa(maos(n, 'BBa'), 'B7a'), 0, 'BBa').turno), [0, 2, 2]);
  assert.deepEqual([2, 3, 4].map((n) => jogar(mesa(maos(n, 'BIa'), 'B7a'), 0, 'BIa').turno), [0, 2, 3]);
  for (const n of [2, 3, 4]) {
    const e = jogar(mesa(maos(n, 'BCa'), 'B7a'), 0, 'BCa');
    assert.equal(e.maos[1].length, 5);
    assert.equal(e.turno, n === 2 ? 0 : 2);
  }
});
test('penalidades não acumulam: quem compra perde a vez', () => {
  const e = jogar(mesa([['BCa', 'B8a', 'B9a'], ['MCa', 'M1a'], N], 'B7a'), 0, 'BCa');
  assert.throws(() => jogar(e, 1, 'MCa'), /sua vez/);
});
test('Prisma +3 só sem carta da cor vigente', () => {
  assert.throws(() => jogar(mesa([['XTa', 'B1a', 'M4a'], M], 'B7a'), 0, 'XTa', { cor: 'M' }), /só pode ser jogado sem/);
  const e = jogar(mesa([['XTa', 'M7a', 'M4a'], N, O], 'B7a'), 0, 'XTa', { cor: 'M' });
  assert.equal(e.maos[1].length, 6);
  assert.equal(e.turno, 2);
});
test('compra: só sem jogada; carta compatível pode ser jogada ou passada', () => {
  assert.throws(() => cores.aplicar(mesa([['B1a', 'M4a'], M], 'B7a'), 0, { tipo: 'comprar' }, r), /tem carta/);
  const e = mesa([['M4a', 'F5a'], M], 'B7a');
  e.monte = ['S1b', 'B3a'];
  const c = cores.aplicar(e, 0, { tipo: 'comprar' }, r).estado;
  assert.equal(c.comprada, 'B3a');
  assert.throws(() => cores.aplicar(c, 0, { tipo: 'comprar' }, r), /já comprou/);
  assert.equal(cores.aplicar(c, 0, { tipo: 'passar' }, r).estado.turno, 1);
  assert.equal(jogar(c, 0, 'B3a').turno, 1);
  e.monte = ['B3a', 'S1b'];
  assert.equal(cores.aplicar(e, 0, { tipo: 'comprar' }, r).estado.turno, 1);
  assert.throws(() => cores.aplicar(e, 0, { tipo: 'passar' }, r), /depois de comprar/);
});
test('aviso de última carta e penalidade', () => {
  assert.equal(jogar(mesa([['B1a', 'M4a'], M], 'B7a'), 0, 'B1a').maos[0].length, 3);
  assert.equal(jogar(mesa([['B1a', 'M4a'], M], 'B7a'), 0, 'B1a', { aviso: true }).maos[0].length, 1);
  assert.throws(() => jogar(mesa([['B1a', 'M4a', 'M5a'], M], 'B7a'), 0, 'B1a', { aviso: true }), /penúltima/);
});
test('monte esgotado: reaproveita o descarte; sem cartas, a rodada travada se decide pela mão menor', () => {
  let e = mesa([['M4a'], ['F1a', 'F2a']], 'B7a', 'B', { monte: [], descarte: ['S1a', 'S2a', 'B7a'] });
  const c = cores.aplicar(e, 0, { tipo: 'comprar' }, r).estado;
  assert.equal(c.maos[0].length, 2);
  assert.deepEqual(c.descarte, ['B7a']);
  e = mesa([['M4a'], ['F1a', 'F2a']], 'B7a', 'B', { monte: [] });
  e = cores.aplicar(e, 0, { tipo: 'comprar' }, r).estado;
  e = cores.aplicar(e, 1, { tipo: 'comprar' }, r).estado;
  assert.deepEqual(e.fim?.tipo === 'vitoria' && e.fim.vencedores, [0]);
});
test('vitória imediata ao jogar a última carta, inclusive de ação', () => {
  const e = jogar(mesa([['BCa'], M], 'B7a'), 0, 'BCa');
  assert.equal(e.fim?.tipo, 'vitoria');
  assert.equal(e.maos[1].length, 3);
});
test('saída de um jogador: os demais seguem; o último na mesa vence', () => {
  let e: EstadoCores = mesa([[...M], [...N], [...O]], 'B7a');
  e = cores.retirar(e, 0, 'desistência', r).estado;
  assert.equal(e.turno, 1);
  assert.equal(e.fim, null);
  e = cores.retirar(e, 2, 'desistência', r).estado;
  assert.deepEqual(e.fim?.tipo === 'vitoria' && e.fim.vencedores, [1]);
});
test('partidas completas conservam as 104 cartas e não vazam mãos', () => {
  for (let s = 0; s < 60; s++) partidaCompleta(cores, 2 + (s % 3), s, (e: EstadoCores) => {
    assert.equal(new Set([...e.maos.flat(), ...e.monte, ...e.descarte]).size, 104);
    const v: any = cores.visao(e, 0);
    assert.equal('maos' in v || Array.isArray(v.monte), false);
  });
});
