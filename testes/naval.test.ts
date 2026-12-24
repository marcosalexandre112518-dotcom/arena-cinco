import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FROTA, frotaAleatoria, naval, validarFrota } from '../motores/naval.ts';
import { partidaCompleta, semente } from './util.ts';
const r = semente(5);
const linhas = FROTA.map((_, i) => ({ l: i * 2, c: 0, v: false }));
const pronta = () => {
  let e = naval.criar(2, () => 0);
  e = naval.aplicar(e, 0, { tipo: 'posicionar', frota: linhas }, r).estado;
  return naval.aplicar(e, 1, { tipo: 'posicionar', frota: linhas }, r).estado;
};
test('frota: tamanhos 5, 4, 3, 3 e 2; recusa sobreposição, saída da grade e diagonal', () => {
  assert.deepEqual(FROTA.map((f) => f.tam), [5, 4, 3, 3, 2]);
  assert.throws(() => validarFrota(linhas.map(() => ({ l: 0, c: 0, v: false }))), /sobrepor/);
  assert.throws(() => validarFrota([{ l: 0, c: 6, v: false }, ...linhas.slice(1)]), /fora da grade/);
  assert.throws(() => validarFrota([{ l: 0, c: 0, v: 'diagonal' }, ...linhas.slice(1)]));
  assert.throws(() => validarFrota(linhas.slice(1)));
  for (let i = 0; i < 300; i++) assert.equal(new Set(validarFrota(frotaAleatoria(r)).flat()).size, 17);
});
test('frota confirmada não muda e não se atira antes da hora', () => {
  let e = naval.criar(2, () => 0);
  e = naval.aplicar(e, 0, { tipo: 'posicionar', frota: linhas }, r).estado;
  assert.throws(() => naval.aplicar(e, 0, { tipo: 'posicionar', frota: linhas }, r), /não pode mudar/);
  assert.throws(() => naval.aplicar(e, 0, { tipo: 'atirar', casa: 0 }, r), /Aguarde/);
});
test('vez alterna inclusive no acerto; tiro repetido e fora de turno são recusados', () => {
  let e = naval.aplicar(pronta(), 0, { tipo: 'atirar', casa: 0 }, r).estado;
  assert.equal(e.turno, 1);
  assert.throws(() => naval.aplicar(e, 0, { tipo: 'atirar', casa: 1 }, r), /sua vez/);
  e = naval.aplicar(e, 1, { tipo: 'atirar', casa: 99 }, r).estado;
  assert.throws(() => naval.aplicar(e, 0, { tipo: 'atirar', casa: 0 }, r), /já atirou/);
  assert.throws(() => naval.aplicar(e, 0, { tipo: 'atirar', casa: 100 }, r));
});
test('navio só afunda com todas as casas atingidas e vence quem afunda os cinco', () => {
  let e = pronta(), i = 0;
  const alvos = e.frotas[1]!.flat();
  for (const casa of alvos) {
    const s = naval.aplicar(e, 0, { tipo: 'atirar', casa }, r);
    e = s.estado; i++;
    if (i === 4) assert.match(s.eventos[0].texto, /acertou/);
    if (i === 5) assert.match(s.eventos[0].texto, /afundou Porta-aviões/);
    if (i < 17) { assert.equal(e.fim, null); e = naval.aplicar(e, 1, { tipo: 'atirar', casa: 99 - i }, r).estado; }
  }
  assert.deepEqual(e.fim?.tipo === 'vitoria' && e.fim.vencedores, [0]);
});
test('a visão nunca expõe a frota rival durante a partida', () => {
  const e = pronta();
  const v: any = naval.visao(e, 0);
  assert.equal(v.frotaRival, null);
  assert.equal('frotas' in v, false);
});
test('tempo esgotado no posicionamento gera frota automática', () => {
  const e = naval.tempoEsgotado!(naval.criar(2, () => 0), 0, r).estado;
  assert.equal(e.frotas[0]!.flat().length, 17);
});
test('partidas completas', () => { for (let s = 0; s < 20; s++) assert.equal(partidaCompleta(naval, 2, s).resultado.tipo, 'vitoria'); });
