import { CORES, NOME_ACAO } from './cores.ts';
import { contar, executar, lancesLegais, type Lance, type Peca } from './dama.ts';
import { FROTA, frotaAleatoria } from './naval.ts';
import { CACAPAS, LARG, R, simular, X_COZINHA, type Bola } from './sinuca-fisica.ts';
import { apurarFaltas } from './sinuca.ts';
import { ORDEM, PONTOS, vencedorDaVaza } from './sueca.ts';
import type { IdJogo, Sorteio } from './tipos.ts';

/** Robôs do modo treino. Recebem SOMENTE a visão do próprio assento, igual a uma pessoa. */
type Robo = (v: any, assento: number, sorteio: Sorteio) => unknown;

function avaliar(tab: Peca[], lado: number) {
  const m = contar(tab, lado), r = contar(tab, -lado);
  let s = (m.pedras - r.pedras) * 100 + (m.damas - r.damas) * 280;
  tab.forEach((p, i) => { if (Math.abs(p) === 1) s += Math.sign(p) * lado * (p > 0 ? i >> 3 : 7 - (i >> 3)) * 2; });
  return s;
}
function busca(tab: Peca[], lado: 1 | -1, prof: number, a: number, b: number): number {
  const ls = lancesLegais(tab, lado);
  if (!ls.length) return -10000 - prof;
  if (prof <= 0 && !ls[0].capturadas.length) return avaliar(tab, lado);
  if (prof <= -6) return avaliar(tab, lado);
  for (const l of ls) {
    a = Math.max(a, -busca(executar(tab, l), -lado as 1 | -1, prof - 1, -b, -a));
    if (a >= b) break;
  }
  return a;
}
const dama: Robo = (v, assento, sorteio) => {
  if (v.proposta !== null && v.proposta !== assento) return { tipo: 'responder-empate', aceitar: avaliar(v.tab, v.meuLado) <= 0 };
  let melhor: Lance = v.legais[0], nota = -Infinity;
  for (const l of v.legais as Lance[]) {
    const s = -busca(executar(v.tab, l), -v.meuLado as 1 | -1, 3, -Infinity, Infinity) + sorteio(5);
    if (s > nota) { nota = s; melhor = l; }
  }
  return { tipo: 'mover', caminho: melhor.caminho };
};

const naval: Robo = (v, _a, sorteio) => {
  if (v.fase === 'posicionar') return { tipo: 'posicionar', frota: frotaAleatoria(sorteio) };
  const res = new Map<number, number | null>(v.meusTiros.map((t: any) => [t.casa, t.navio]));
  const peso = Array(100).fill(0);
  FROTA.forEach(({ tam }, n) => { // conta as posições possíveis de cada navio, dado o que já se sabe
    if (v.afundeiDele[n]) return;
    const acertos = [...res].filter(([, x]) => x === n).map(([c]) => c);
    for (let l = 0; l < 10; l++) for (let c = 0; c < 10; c++) for (const passo of [1, 10]) {
      if ((passo === 1 ? c : l) + tam > 10) continue;
      const casas = Array.from({ length: tam }, (_, i) => l * 10 + c + i * passo);
      if (!acertos.every((x) => casas.includes(x)) || casas.some((x) => res.has(x) && res.get(x) !== n)) continue;
      for (const x of casas) if (!res.has(x)) peso[x] += acertos.length ? 50 : 1;
    }
  });
  const max = Math.max(...peso), bons = peso.flatMap((p, i) => (p === max && !res.has(i) ? [i] : []));
  return { tipo: 'atirar', casa: bons[sorteio(bons.length)] };
};

const sueca: Robo = (v, assento) => {
  const ops: string[] = v.jogaveis, trunfo = v.trunfo[0];
  const custo = (c: string) => (PONTOS[c[1]] ?? 0) * 3 + (c[0] === trunfo ? 12 : 0) - ORDEM.indexOf(c[1] as any);
  const barata = [...ops].sort((x, y) => custo(x) - custo(y))[0];
  if (!v.mesa.length) {
    const as = ops.find((c) => c[1] === 'A' && c[0] !== trunfo);
    return { tipo: 'jogar', carta: as ?? barata };
  }
  const parceiroVence = vencedorDaVaza(v.mesa, trunfo) % 2 === assento % 2;
  if (parceiroVence && v.mesa.length === 3) {
    const semTrunfo = ops.filter((c) => c[0] !== trunfo);
    return { tipo: 'jogar', carta: [...(semTrunfo.length ? semTrunfo : ops)].sort((x, y) => (PONTOS[y[1]] ?? 0) - (PONTOS[x[1]] ?? 0))[0] };
  }
  const naMesa = v.mesa.reduce((s: number, m: any) => s + (PONTOS[m.carta[1]] ?? 0), 0);
  const ganham = ops.filter((c) => vencedorDaVaza([...v.mesa, { assento, carta: c }], trunfo) === assento).sort((x, y) => custo(x) - custo(y));
  return { tipo: 'jogar', carta: !parceiroVence && ganham.length && (naMesa >= 4 || ganham[0][0] !== trunfo) ? ganham[0] : barata };
};

const cores: Robo = (v) => {
  if (!v.jogaveis.length) return { tipo: v.comprada ? 'passar' : 'comprar' };
  const nota = (c: string) => (c[0] === 'X' ? 0 : NOME_ACAO[c[1]] ? 2 : 1);
  const carta = [...v.jogaveis].sort((a: string, b: string) => nota(b) - nota(a))[0];
  const resto: string[] = v.mao.filter((c: string) => c !== carta);
  const qtd = (cor: string) => resto.filter((c) => c[0] === cor).length;
  return { tipo: 'jogar', carta, aviso: v.mao.length === 2, ...(carta[0] === 'X' && { cor: [...CORES].sort((a, b) => qtd(b) - qtd(a))[0] }) };
};

/** Mira geométrica (bola fantasma) nas melhores combinações e conferência por simulação, com erro humano. */
const sinuca: Robo = (v, assento, sorteio) => {
  const erro = () => (sorteio(2001) - 1000) / 1000;
  if (v.propostaImpasse !== null && v.propostaImpasse !== assento) return { tipo: 'responder-impasse', aceitar: true };
  if (v.fase === 'escolha') return { tipo: 'escolher', opcao: v.opcoes[0] };
  if (v.fase === 'saida') return { tipo: 'tacada', branca: { x: X_COZINHA - 0.05, y: LARG / 2 }, angulo: erro() * 0.004, forca: 0.95, efeito: 0 };
  const bolas: Bola[] = v.bolas, branca = bolas[0];
  const lances: { nota: number; bola: number; cacapa: number; angulo: number; dist: number }[] = [];
  for (const n of v.cantaveis as number[]) CACAPAS.forEach((p, cacapa) => {
    const b = bolas[n], dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy);
    const gx = b.x - (dx / d) * 2 * R, gy = b.y - (dy / d) * 2 * R; // centro da branca no contato
    const ax = gx - branca.x, ay = gy - branca.y, da = Math.hypot(ax, ay) || 1e-6;
    const corte = (ax * dx + ay * dy) / (da * d);
    if (corte > 0.15) lances.push({ nota: corte / (0.4 + d + da * 0.5), bola: n, cacapa, angulo: Math.atan2(ay, ax), dist: d + da });
  });
  lances.sort((x, y) => y.nota - x.nota);
  for (const l of lances.slice(0, 8)) {
    const forca = Math.min(0.75, 0.28 + l.dist * 0.13);
    const s = simular(bolas, { angulo: l.angulo, forca, efeito: 0 }, false);
    if (s.encacapadas.some((x) => x.n === l.bola && x.cacapa === l.cacapa) && !apurarFaltas(v, assento, s, l.bola).length)
      return { tipo: 'tacada', angulo: l.angulo + erro() * 0.006, forca, efeito: 0, bola: l.bola, cacapa: l.cacapa };
  }
  const alvo = bolas[v.cantaveis[0]];
  return { tipo: 'tacada', angulo: Math.atan2(alvo.y - branca.y, alvo.x - branca.x), forca: 0.45, efeito: 0, seguranca: true };
};

export const ROBOS: Record<IdJogo, Robo> = { dama, naval, sueca, cores, sinuca };
