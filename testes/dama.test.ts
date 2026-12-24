import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dama, executar, lancesLegais, nomeCasa, type EstadoDama, type Peca } from '../motores/dama.ts';
import { partidaCompleta, semente } from './util.ts';

const casa = (s: string) => 'abcdefgh'.indexOf(s[0]) + (Number(s[1]) - 1) * 8;
function posicao(p: Record<string, Peca>, turno: 1 | -1 = 1): EstadoDama {
  const e = dama.criar(2, () => 0);
  e.tab = Array<Peca>(64).fill(0);
  for (const [c, x] of Object.entries(p)) e.tab[casa(c)] = x;
  e.turno = turno; e.brancas = 0; e.posicoes = [];
  return e;
}
const mover = (e: EstadoDama, s: string) =>
  dama.aplicar(e, e.turno === 1 ? 0 : 1, { tipo: 'mover', caminho: s.split(/[-:]/).map(casa) }, semente(1)).estado;
const lista = (e: EstadoDama) => lancesLegais(e.tab, e.turno).map((l) => l.caminho.map(nomeCasa).join(l.capturadas.length ? ':' : '-')).sort();

test('perft da variante brasileira', () => {
  const perft = (t: Peca[], l: 1 | -1, p: number): number => {
    const ls = lancesLegais(t, l);
    return p === 1 ? ls.length : ls.reduce((s, x) => s + perft(executar(t, x), -l as 1 | -1, p - 1), 0);
  };
  const e = dama.criar(2, () => 0);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((p) => perft(e.tab, 1, p)), [7, 49, 302, 1469, 7473, 37628, 187302]);
});
test('arrumação inicial conforme 9.4', () => {
  const e = dama.criar(2, () => 0);
  const de = (p: Peca) => e.tab.flatMap((x, i) => (x === p ? [nomeCasa(i)] : [])).sort().join(' ');
  assert.equal(de(1), 'a1 a3 b2 c1 c3 d2 e1 e3 f2 g1 g3 h2');
  assert.equal(de(-1), 'a7 b6 b8 c7 d6 d8 e7 f6 f8 g7 h6 h8');
});
test('pedra captura para trás e a captura é obrigatória', () => {
  const e = posicao({ e5: 1, d4: -1, a1: 1, h8: -1 });
  assert.deepEqual(lista(e), ['e5:c3']);
  assert.throws(() => mover(e, 'a1-b2'), /Captura obrigatória/);
});
test('lei da maioria: vale a quantidade, não a qualidade', () => {
  // Uma opção captura uma dama; a outra captura duas pedras.
  const e = posicao({ c3: 1, b4: -2, d4: -1, d6: -1, h8: -1 });
  assert.ok(lista(e).every((x) => x.split(':').length === 3), lista(e).join());
});
test('mesma quantidade: escolha livre entre pedra e dama', () => {
  const e = posicao({ c3: 1, b4: -2, d4: -1 });
  assert.deepEqual(lista(e), ['c3:a5', 'c3:e5']);
});
test('pedra que passa pela última linha capturando continua pedra (5.2)', () => {
  const e = posicao({ b6: 1, c7: -1, e7: -1, h2: -1 });
  assert.deepEqual(lista(e), ['b6:d8:f6']);
  assert.equal(mover(e, 'b6:d8:f6').tab[casa('f6')], 1);
});
test('pedra que só poderia continuar como dama para e é promovida (5.3)', () => {
  const e = posicao({ b6: 1, c7: -1, g5: -1, h2: -1 });
  assert.deepEqual(lista(e), ['b6:d8']);
  assert.equal(mover(e, 'b6:d8').tab[casa('d8')], 2);
});
test('dama voa e captura à distância escolhendo a casa de chegada', () => {
  const e = posicao({ a1: 2, d4: -1, h2: -1 });
  assert.deepEqual(lista(e), ['a1:e5', 'a1:f6', 'a1:g7', 'a1:h8']);
});
test('não salta a mesma peça duas vezes e as capturadas só saem no fim (4.8, 4.11)', () => {
  const e = posicao({ c1: 2, d2: -1, d6: -1, g5: -1, f8: -2 });
  for (const l of lancesLegais(e.tab, 1)) assert.equal(new Set(l.capturadas).size, l.capturadas.length);
  // Duas peças coladas na diagonal bloqueiam a dama.
  assert.ok(lista(posicao({ a1: 2, c3: -1, d4: -1 })).every((x) => x.includes('-')));
});
test('vitória por bloqueio e por captura total', () => {
  assert.equal(mover(posicao({ c3: 1, d4: -1 }), 'c3:e5').fim?.tipo, 'vitoria');
  const e = mover(posicao({ b4: 1, c5: 1, d6: 1, c3: 1, a7: -1, b6: 1 , a5: 1}), 'c3-d4');
  // a7 captura b6? c5 está ocupada; sem lances.
  assert.deepEqual(e.fim, { tipo: 'vitoria', vencedores: [0], motivo: 'adversário sem movimentos' });
});
test('empate por tripla repetição', () => {
  let e = posicao({ a1: 2, a3: 1, c1: 1, h8: 0, g1: 0, f8: -2, h6: -1, b8: -1 });
  const ida = ['a1-b2', 'f8-e7', 'b2-a1', 'e7-f8'];
  for (let i = 0; i < 12 && !e.fim; i++) e = mover(e, ida[i % 4]);
  assert.match(e.fim!.motivo, /três vezes/);
});
test('final de duas damas contra uma empata em 5 lances de cada lado (8.7)', () => {
  let e = posicao({ a3: 2, a1: 2, h4: -2 });
  const seq = ['a3-c1', 'h4-e1', 'c1-a3', 'e1-h4'];
  let n = 0;
  e.posicoes = [];
  while (!e.fim && n < 20) { e.posicoes = []; e = mover(e, seq[n % 4]); n++; }
  assert.equal(n, 10);
  assert.match(e.fim!.motivo, /até duas peças/);
});
test('três damas contra uma: 5 lances se ela ocupa a grande diagonal, 15 se não (8.3 e 8.6)', () => {
  const jogar = (ini: Record<string, Peca>, seq: string[]) => {
    let e = posicao(ini), n = 0;
    while (!e.fim && n < 40) { e.posicoes = []; e = mover(e, seq[n % 4]); n++; }
    return { n, motivo: e.fim!.motivo };
  };
  const na = jogar({ h2: 2, a5: 2, b8: 2, a1: -2 }, ['h2-g1', 'a1-h8', 'g1-h2', 'h8-a1']);
  assert.equal(na.n, 10);
  assert.match(na.motivo, /grande diagonal/);
  assert.equal(jogar({ a3: 2, a7: 2, b8: 2, h4: -2 }, ['a3-c1', 'h4-e1', 'c1-a3', 'e1-h4']).n, 30);
});
test('propostas de empate: limite e resposta', () => {
  let e = dama.criar(2, () => 0);
  e = dama.aplicar(e, 1, { tipo: 'propor-empate' }, semente(1)).estado;
  assert.throws(() => dama.aplicar(e, 1, { tipo: 'responder-empate', aceitar: true }, semente(1)), /Não há proposta/);
  const r = dama.aplicar(e, 0, { tipo: 'responder-empate', aceitar: false }, semente(1)).estado;
  assert.throws(() => dama.aplicar(r, 1, { tipo: 'propor-empate' }, semente(1)), /Aguarde/);
  assert.equal(dama.aplicar(e, 0, { tipo: 'responder-empate', aceitar: true }, semente(1)).estado.fim?.tipo, 'empate');
});
test('recusa formato inválido e jogada fora de turno', () => {
  const e = dama.criar(2, () => 0);
  for (const a of [null, 1, {}, { tipo: 'mover' }, { tipo: 'mover', caminho: ['a', 'b'] }, { tipo: 'mover', caminho: [18, 99] }])
    assert.throws(() => dama.aplicar(e, 0, a, semente(1)));
  assert.throws(() => dama.aplicar(e, 1, { tipo: 'mover', caminho: [40, 33] }, semente(1)), /Não é a sua vez/);
});
test('partidas completas entre robôs terminam', () => {
  for (let s = 1; s <= 3; s++) partidaCompleta(dama, 2, s);
});
