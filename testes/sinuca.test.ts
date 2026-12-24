import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CACAPAS, COMP, LARG, R, simular, X_COZINHA, X_MARCA, type Bola } from '../motores/sinuca-fisica.ts';
import { armar, sinuca, type EstadoSinuca } from '../motores/sinuca.ts';
import { partidaCompleta, semente } from './util.ts';
const r = semente(7);
const T = { angulo: 0, forca: 0.4, efeito: 0 }, RECUO = { efeito: -0.8 };
const bolas = (p: Record<number, [number, number]>): Bola[] =>
  Array.from({ length: 16 }, (_, n) => ({ n, x: p[n]?.[0] ?? -1, y: p[n]?.[1] ?? -1, ativa: !!p[n] }));
function jogo(p: Record<number, [number, number]>, x: Partial<EstadoSinuca> = {}): EstadoSinuca {
  return { ...sinuca.criar(2, () => 0), bolas: bolas(p), fase: 'jogo', vez: 0, mao: null, ...x };
}
const tacar = (e: EstadoSinuca, a: object) => sinuca.aplicar(e, e.vez, { tipo: 'tacada', ...T, ...a }, r).estado as EstadoSinuca;
const LISAS: Partial<EstadoSinuca> = { grupos: ['lisas', 'listradas'] };
// Branca e bola alinhadas com a caçapa do canto inferior direito (5).
const reta = (n: number, resto: Record<number, [number, number]> = {}) => {
  const p = CACAPAS[5], u = Math.SQRT1_2;
  return { p: { 0: [p.x - 0.8 * u, p.y - 0.8 * u], [n]: [p.x - 0.35 * u, p.y - 0.35 * u], ...resto } as Record<number, [number, number]>, angulo: Math.PI / 4 };
};

test('física: colisão frontal transfere a velocidade e efeito muda a branca', () => {
  const b = bolas({ 0: [0.6, 0.6], 1: [1, 0.6] });
  const fim = (efeito: number) => simular(b, { angulo: 0, forca: 0.35, efeito }, false).bolas[0].x;
  assert.ok(fim(-1) < fim(0) && fim(0) < fim(1), 'recuo < centro < avanço');
  assert.equal(simular(b, T).primeira, 1);
});
test('física: energia só diminui, bolas não se atravessam nem saem da mesa', () => {
  for (let s = 0; s < 25; s++) {
    const q = semente(s), b = armar(q);
    const sim = simular(b, { angulo: (q(1000) - 500) / 3000, forca: 0.6 + q(400) / 1000, efeito: 0 }, false);
    const v = sim.bolas.filter((x) => x.ativa);
    for (const x of v) assert.ok(x.x > -0.02 && x.x < COMP + 0.02 && x.y > -0.02 && x.y < LARG + 0.02);
    for (const x of v) for (const y of v) if (x.n < y.n) assert.ok(Math.hypot(x.x - y.x, x.y - y.y) > 2 * R - 0.0015, `sobreposição ${x.n}-${y.n}`);
    assert.ok(sim.duracao < 40);
  }
});
test('física: reflexão na tabela e determinismo', () => {
  const b = bolas({ 0: [1, 0.6] });
  const s = simular(b, { angulo: -0.9, forca: 0.3, efeito: 1 });
  assert.ok(s.bolas[0].x > 1);
  assert.deepEqual(simular(b, { angulo: -0.9, forca: 0.3, efeito: 1 }), s);
  assert.ok(simular(b, { ...T, forca: 0.1 }).bolas[0].x < simular(b, { ...T, forca: 0.25 }).bolas[0].x);
});
test('física: as seis caçapas aceitam bolas; correr colado à tabela não cai no meio', () => {
  CACAPAS.forEach((p, i) => {
    const a = Math.atan2(p.y - LARG / 2, p.x - COMP / 2), s = simular(bolas({ 0: [COMP / 2, LARG / 2] }), { angulo: a, forca: 0.3, efeito: 0 });
    assert.equal(s.encacapadas[0]?.cacapa, i);
  });
  const s = simular(bolas({ 0: [0.4, R] }), { angulo: 0, forca: 0.4, efeito: 0 });
  assert.notEqual(s.encacapadas[0]?.cacapa, 1);
});
test('triângulo: bola 8 no centro, uma de cada grupo nos cantos, ápice na marca', () => {
  for (let s = 0; s < 30; s++) {
    const b = armar(semente(s));
    const naUltima = b.filter((x) => x.n && x.x > X_MARCA + 0.19).sort((p, q) => p.y - q.y);
    assert.equal(naUltima.length, 5);
    assert.notEqual(naUltima[0].n < 8, naUltima[4].n < 8);
    assert.ok(Math.abs(b[8].x - (X_MARCA + 2 * R * Math.sqrt(3))) < 0.001 && Math.abs(b[8].y - LARG / 2) < 0.001);
  }
});
test('saída: exige a branca na cozinha; saída fraca dá opções ao adversário (4.3d)', () => {
  const e = sinuca.criar(2, () => 0) as EstadoSinuca;
  assert.throws(() => tacar(e, { branca: { x: 1, y: 0.6 } }), /atrás da linha/);
  // A interface envia a posição mostrada; a inicial tem de ser aceita sem arrastar a bola.
  assert.equal(tacar(e, { branca: { x: e.bolas[0].x, y: e.bolas[0].y }, forca: 1 }).tacadas, 1);
  const f = tacar(e, { branca: { x: 0.5, y: LARG / 2 }, forca: 0.15 });
  assert.equal(f.fase, 'escolha');
  assert.equal(f.vez, 1 - e.vez);
  assert.ok(f.opcoes.includes('rearmar-eu') && f.opcoes.includes('rearmar-rival'));
  const g = sinuca.aplicar(f, f.vez, { tipo: 'escolher', opcao: 'rearmar-rival' }, r).estado;
  assert.equal(g.vez, e.vez);
  assert.equal(g.fase, 'saida');
});
test('mesa aberta: bola cantada e encaçapada define os grupos e mantém a vez (4.4, 4.5)', () => {
  const { p, angulo } = reta(9, { 1: [0.3, 0.3], 8: [0.3, 0.9] });
  const e = tacar(jogo(p), { ...RECUO, angulo, bola: 9, cacapa: 5 });
  assert.deepEqual(e.grupos, ['listradas', 'lisas']);
  assert.equal(e.vez, 0);
  const f = tacar(jogo(p), { ...RECUO, angulo, bola: 9, cacapa: 2 }); // caiu em outra caçapa
  assert.deepEqual(f.grupos, [null, null]);
  assert.equal(f.vez, 1);
  assert.equal(f.mao, null);
});
test('defesa passa a vez e a bola permanece encaçapada', () => {
  const { p, angulo } = reta(1, { 2: [0.3, 0.3], 8: [0.3, 0.9], 9: [1, 0.2] });
  const e = tacar(jogo(p, LISAS), { ...RECUO, angulo, seguranca: true });
  assert.equal(e.vez, 1);
  assert.equal(e.bolas[1].ativa, false);
  assert.deepEqual(e.ultima!.faltas, []);
});
test('faltas: bola errada, nenhuma bola, sem tabela, branca encaçapada → branca livre ao rival', () => {
  const base = { 0: [1, 0.6], 8: [0.3, 0.9] } as Record<number, [number, number]>;
  const casos: [Record<number, [number, number]>, object, RegExp][] = [
    [{ ...base, 9: [1.3, 0.6], 1: [0.3, 0.3] }, { bola: 1 }, /tocou primeiro a bola 9/],
    [{ ...base, 1: [0.3, 0.3] }, { bola: 1, angulo: 0.2, forca: 0.2 }, /nenhuma bola tocada/],
    [{ ...base, 1: [1.1, 0.6] }, { bola: 1, forca: 0.05 }, /tabela após o contato/],
  ];
  for (const [p, a, falta] of casos) {
    const e = tacar(jogo(p, LISAS), { cacapa: 0, ...a });
    assert.match(e.ultima!.faltas.join(), falta);
    assert.equal(e.vez, 1);
    assert.equal(e.mao, 'livre');
  }
  const p5 = CACAPAS[5];
  const e = tacar(jogo({ 0: [COMP - 0.4, LARG - 0.4], 1: [0.3, 0.3], 8: [0.3, 0.9] }, LISAS), { angulo: Math.atan2(p5.y - LARG + 0.4, p5.x - COMP + 0.4), bola: 1, cacapa: 0 });
  assert.match(e.ultima!.faltas.join(), /branca encaçapada/);
  assert.equal(e.bolas[0].ativa, true);
});
test('bola 8: vitória legal e as derrotas de 4.8', () => {
  const r8 = reta(8, { 9: [0.3, 0.3] });
  let e = tacar(jogo(r8.p, LISAS), { ...RECUO, angulo: r8.angulo, bola: 8, cacapa: 5 });
  assert.deepEqual(e.fim?.tipo === 'vitoria' && e.fim.vencedores, [0]);
  e = tacar(jogo(r8.p, LISAS), { ...RECUO, angulo: r8.angulo, bola: 8, cacapa: 4 });
  assert.match(e.fim!.motivo, /não cantada/);
  const cedo = reta(8, { 1: [0.3, 0.3] });
  assert.throws(() => tacar(jogo(cedo.p, LISAS), { angulo: cedo.angulo, bola: 8, cacapa: 5 }), /não pode ser cantada/);
  e = tacar(jogo(cedo.p, LISAS), { angulo: cedo.angulo, bola: 1, cacapa: 5 });
  assert.deepEqual(e.fim?.tipo === 'vitoria' && e.fim.vencedores, [1]);
});
test('mira inválida, branca fora da mão e bola do rival são recusadas', () => {
  const e = jogo({ 0: [1, 0.6], 1: [0.3, 0.3], 9: [2, 1], 8: [0.3, 0.9] }, LISAS);
  assert.throws(() => tacar(e, { angulo: NaN, bola: 1, cacapa: 0 }));
  assert.throws(() => tacar(e, { forca: 9, bola: 1, cacapa: 0 }));
  assert.throws(() => tacar(e, { bola: 9, cacapa: 0 }), /não pode ser cantada/);
  assert.throws(() => tacar(e, { bola: 1, cacapa: 0, branca: { x: 1, y: 1 } }), /não está na mão/);
  assert.throws(() => tacar({ ...e, mao: 'livre' }, { bola: 1, cacapa: 0, branca: { x: 0.3, y: 0.3 } }), /ocupada/);
});
test('branca na cozinha: bola atrás da linha é falta e pode ser recolocada (1.6 e 3.11)', () => {
  const e = jogo({ 0: [0.3, 0.6], 1: [0.5, 0.6], 8: [2, 1], 9: [2, 0.3] }, { ...LISAS, mao: 'cozinha' });
  assert.match(tacar(e, { bola: 1, cacapa: 0 }).ultima!.faltas.join(), /atrás da linha/);
  const f = sinuca.aplicar(e, 0, { tipo: 'reposicionar' }, r).estado;
  assert.ok(Math.abs(f.bolas[1].x - X_MARCA) < 0.001 && X_COZINHA < f.bolas[1].x);
});
test('tempo: primeiro estouro é falta, segundo seguido é derrota; impasse rearma com o mesmo quebrador', () => {
  let e = jogo({ 0: [1, 0.6], 1: [0.3, 0.3], 8: [0.3, 0.9] }, { ...LISAS, quebrador: 1 });
  const i = sinuca.aplicar(sinuca.aplicar(e, 1, { tipo: 'propor-impasse' }, r).estado, 0, { tipo: 'responder-impasse', aceitar: true }, r).estado;
  assert.deepEqual([i.fase, i.vez], ['saida', 1]);
  e = sinuca.tempoEsgotado!(e, 0, r).estado;
  assert.deepEqual([e.vez, e.mao, e.fim], [1, 'livre', null]);
  e = sinuca.tempoEsgotado!({ ...e, vez: 0 }, 0, r).estado;
  assert.equal(e.fim?.tipo, 'vitoria');
});
test('partidas completas entre robôs terminam com vencedor', () => {
  for (let s = 0; s < 4; s++) {
    const p = partidaCompleta(sinuca, 2, s, undefined, 400);
    assert.equal(p.resultado.tipo, 'vitoria');
  }
});
