import { exigir, inteiro, objeto, type Motor, type Resultado, type Sorteio } from './tipos.ts';

/** Batalha Naval, jogo básico de um tiro por turno (manual Hasbro, edição retrô de 1967). */
export const FROTA = [
  { id: 'porta-avioes', nome: 'Porta-aviões', tam: 5 },
  { id: 'encouracado', nome: 'Encouraçado', tam: 4 },
  { id: 'cruzador', nome: 'Cruzador', tam: 3 },
  { id: 'submarino', nome: 'Submarino', tam: 3 },
  { id: 'contratorpedeiro', nome: 'Contratorpedeiro', tam: 2 },
] as const;
export type Posicao = { l: number; c: number; v: boolean }; // v = vertical
type Tiro = { casa: number; navio: number | null };
export interface EstadoNaval {
  fase: 'posicionar' | 'batalha';
  frotas: (number[][] | null)[]; // casas de cada navio, na ordem de FROTA
  tiros: [Tiro[], Tiro[]]; // tiros DISPARADOS por cada assento
  turno: number;
  fim: Resultado | null;
}

export const nomeCoord = (casa: number) => 'ABCDEFGHIJ'[Math.floor(casa / 10)] + ((casa % 10) + 1);
export const casasDoNavio = (p: Posicao, tam: number) =>
  Array.from({ length: tam }, (_, i) => (p.l + (p.v ? i : 0)) * 10 + p.c + (p.v ? 0 : i));

export function validarFrota(bruto: unknown): number[][] {
  exigir(Array.isArray(bruto) && bruto.length === FROTA.length, 'Posicione os cinco navios.');
  const usadas = new Set<number>();
  return bruto.map((x, i) => {
    const p = objeto(x), tam = FROTA[i].tam;
    exigir(inteiro(p.l, 0, 9) && inteiro(p.c, 0, 9) && typeof p.v === 'boolean', 'Formato de ação inválido.');
    exigir((p.v ? p.l : p.c) + tam <= 10, `${FROTA[i].nome} fora da grade.`);
    const casas = casasDoNavio(p as Posicao, tam);
    for (const c of casas) {
      exigir(!usadas.has(c), 'Os navios não podem se sobrepor.');
      usadas.add(c);
    }
    return casas;
  });
}

export function frotaAleatoria(sorteio: Sorteio): Posicao[] {
  for (;;) {
    const f = FROTA.map(({ tam }) => {
      const v = sorteio(2) === 1;
      return { v, l: sorteio(v ? 11 - tam : 10), c: sorteio(v ? 10 : 11 - tam) };
    });
    try { validarFrota(f); return f; } catch { /* sobrepôs: sorteia de novo */ }
  }
}

const afundados = (frota: number[][] | null, tiros: Tiro[]) =>
  FROTA.map((_, i) => !!frota && frota[i].every((c) => tiros.some((t) => t.casa === c)));

export const naval: Motor<EstadoNaval> = {
  id: 'naval', versao: 'naval-classica-1.0', minJogadores: 2, maxJogadores: 2, segundosPorTurno: 60,

  criar: (_n, sorteio) => ({ fase: 'posicionar', frotas: [null, null], tiros: [[], []], turno: sorteio(2), fim: null }),
  vez: (e) => (e.fim ? [] : e.fase === 'batalha' ? [e.turno] : [0, 1].filter((s) => !e.frotas[s])),
  resultado: (e) => e.fim,
  semVersao: (e, a) => e.fase === 'posicionar' && (a as any)?.tipo === 'posicionar',

  aplicar(e0, assento, bruto) {
    exigir(!e0.fim, 'A partida já terminou.');
    const a = objeto(bruto), e = structuredClone(e0);
    if (a.tipo === 'posicionar') {
      exigir(e.fase === 'posicionar' && !e.frotas[assento], 'A frota já foi confirmada e não pode mudar.');
      e.frotas[assento] = validarFrota(a.frota);
      if (e.frotas[0] && e.frotas[1]) e.fase = 'batalha';
      return { estado: e, eventos: [{ assento, texto: 'confirmou a frota' }] };
    }
    exigir(a.tipo === 'atirar' && inteiro(a.casa, 0, 99), 'Formato de ação inválido.');
    exigir(e.fase === 'batalha', 'Aguarde as duas frotas serem confirmadas.');
    exigir(e.turno === assento, 'Não é a sua vez.');
    const meus = e.tiros[assento], alvo = e.frotas[1 - assento]!;
    exigir(!meus.some((t) => t.casa === a.casa), 'Você já atirou nessa coordenada.');
    const n = alvo.findIndex((casas) => casas.includes(a.casa as number));
    meus.push({ casa: a.casa, navio: n < 0 ? null : n });
    const af = afundados(alvo, meus);
    let texto = `${nomeCoord(a.casa)}: água`;
    if (n >= 0) texto = `${nomeCoord(a.casa)}: ${af[n] ? 'afundou' : 'acertou'} ${FROTA[n].nome}`;
    if (af.every(Boolean)) e.fim = { tipo: 'vitoria', vencedores: [assento], motivo: 'afundou toda a frota adversária' };
    else e.turno = 1 - assento;
    return { estado: e, eventos: [{ assento, texto }] };
  },

  visao(e, assento) {
    const rival = 1 - assento;
    return {
      fase: e.fase, turno: e.turno, fim: e.fim,
      minhaFrota: e.frotas[assento],
      rivalPronto: !!e.frotas[rival],
      meusTiros: e.tiros[assento], tirosDoRival: e.tiros[rival],
      afundeiDele: afundados(e.frotas[rival], e.tiros[assento]),
      afundouMeus: afundados(e.frotas[assento], e.tiros[rival]),
      frotaRival: e.fim ? e.frotas[rival] : null, // só depois do fim
    };
  },

  retirar(e0, assento, motivo) {
    const e = structuredClone(e0);
    e.fim = { tipo: 'vitoria', vencedores: [1 - assento], motivo };
    return { estado: e, eventos: [{ assento, texto: `perdeu: ${motivo}` }] };
  },
  tempoEsgotado(e, assento, sorteio) {
    if (e.fase === 'posicionar') { // regra publicada: posicionamento automático
      const s = naval.aplicar(e, assento, { tipo: 'posicionar', frota: frotaAleatoria(sorteio) }, sorteio);
      return { ...s, eventos: [{ assento, texto: 'tempo esgotado: frota posicionada automaticamente' }] };
    }
    return naval.retirar(e, assento, 'tempo de jogada esgotado', sorteio);
  },
};
