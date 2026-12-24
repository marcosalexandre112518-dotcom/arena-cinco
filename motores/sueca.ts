import { embaralhar, exigir, objeto, type Evento, type Motor, type Resultado, type Sorteio } from './tipos.ts';

/** Sueca de 40 cartas, melhor de quatro pontos (61–90 = 1, 91–119 = 2, 120 = 4). Carta = naipe + valor, ex.: "OA". */
export const NAIPES = ['O', 'E', 'C', 'P'] as const; // ouros, espadas, copas, paus
export const NOME_NAIPE: Record<string, string> = { O: 'ouros', E: 'espadas', C: 'copas', P: 'paus' };
export const ORDEM = ['A', '7', 'R', 'V', 'D', '6', '5', '4', '3', '2'] as const; // da mais forte à mais fraca
export const NOME_VALOR: Record<string, string> = { A: 'Ás', R: 'Rei', V: 'Valete', D: 'Dama' };
export const PONTOS: Record<string, number> = { A: 11, '7': 10, R: 4, V: 3, D: 2 };
export const nomeCarta = (c: string) => `${NOME_VALOR[c[1]] ?? c[1]} de ${NOME_NAIPE[c[0]]}`;
export const pontosDe = (cartas: string[]) => cartas.reduce((s, c) => s + (PONTOS[c[1]] ?? 0), 0);

type Mesa = { assento: number; carta: string }[];
export interface EstadoSueca {
  maos: string[][];
  distribuidor: number;
  trunfo: string; // carta virada: a última do distribuidor
  mesa: Mesa;
  turno: number;
  pontos: [number, number]; // da mão atual, por dupla (assentos 0/2 e 1/3)
  vazas: [number, number];
  jogos: [number, number]; // placar até 4
  numeroMao: number;
  ultimaVaza: { cartas: Mesa; vencedor: number } | null;
  ultimaMao: { pontos: [number, number]; ganhos: number; dupla: number | null } | null;
  fim: Resultado | null;
}
export const ALVO = 4;

export function vencedorDaVaza(mesa: Mesa, naipeTrunfo: string): number {
  const forca = (c: string) =>
    (c[0] === naipeTrunfo ? 200 : c[0] === mesa[0].carta[0] ? 100 : 0) - ORDEM.indexOf(c[1] as any);
  return mesa.reduce((m, j) => (forca(j.carta) > forca(m.carta) ? j : m)).assento;
}
/** Pontos de jogo para quem fez `p` pontos na mão. */
export const valorDaMao = (p: number) => (p === 120 ? 4 : p >= 91 ? 2 : p >= 61 ? 1 : 0);
export const jogaveis = (mao: string[], mesa: Mesa) => {
  const doNaipe = mesa.length ? mao.filter((c) => c[0] === mesa[0].carta[0]) : [];
  return doNaipe.length ? doNaipe : mao;
};

function distribuir(e: EstadoSueca, sorteio: Sorteio) {
  const baralho = embaralhar(NAIPES.flatMap((n) => ORDEM.map((v) => n + v)), sorteio);
  e.maos = [[], [], [], []];
  baralho.forEach((c, i) => e.maos[(e.distribuidor + 1 + i) % 4].push(c)); // a 40ª cai no distribuidor
  e.trunfo = baralho[39];
  e.mesa = []; e.pontos = [0, 0]; e.vazas = [0, 0]; e.ultimaVaza = null;
  e.turno = (e.distribuidor + 1) % 4;
}

export const sueca: Motor<EstadoSueca> = {
  id: 'sueca', versao: 'sueca-4pontos-1.0', minJogadores: 4, maxJogadores: 4, segundosPorTurno: 45,

  criar(_n, sorteio) {
    const e = { distribuidor: sorteio(4), jogos: [0, 0], numeroMao: 1, ultimaMao: null, fim: null } as unknown as EstadoSueca;
    distribuir(e, sorteio);
    return e;
  },
  vez: (e) => (e.fim ? [] : [e.turno]),
  resultado: (e) => e.fim,

  aplicar(e0, assento, bruto, sorteio) {
    exigir(!e0.fim, 'A partida já terminou.');
    const a = objeto(bruto), e = structuredClone(e0), eventos: Evento[] = [];
    exigir(a.tipo === 'jogar' && typeof a.carta === 'string', 'Formato de ação inválido.');
    exigir(e.turno === assento, 'Não é a sua vez.');
    const mao = e.maos[assento], carta = a.carta;
    exigir(mao.includes(carta), 'Essa carta não está na sua mão.');
    exigir(jogaveis(mao, e.mesa).includes(carta), `É obrigatório acompanhar o naipe de ${NOME_NAIPE[e.mesa[0]?.carta[0]]}.`);
    mao.splice(mao.indexOf(carta), 1);
    e.mesa.push({ assento, carta });
    eventos.push({ assento, texto: nomeCarta(carta) });
    if (e.mesa.length < 4) {
      e.turno = (assento + 1) % 4;
      return { estado: e, eventos };
    }
    const v = vencedorDaVaza(e.mesa, e.trunfo[0]), dupla = v % 2, pts = pontosDe(e.mesa.map((m) => m.carta));
    e.pontos[dupla] += pts;
    e.vazas[dupla]++;
    e.ultimaVaza = { cartas: e.mesa, vencedor: v };
    e.mesa = [];
    e.turno = v;
    eventos.push({ assento: v, texto: `venceu a vaza (${pts} pontos)` });
    if (e.maos.some((m) => m.length)) return { estado: e, eventos };

    const vencedora = e.pontos[0] === e.pontos[1] ? null : e.pontos[0] > e.pontos[1] ? 0 : 1;
    const ganhos = vencedora === null ? 0 : valorDaMao(e.pontos[vencedora]);
    e.ultimaMao = { pontos: [...e.pontos], ganhos, dupla: vencedora };
    eventos.push({ assento: null, texto: vencedora === null
      ? `Mão ${e.numeroMao}: 60 a 60, ninguém pontua`
      : `Mão ${e.numeroMao}: ${e.pontos[0]} a ${e.pontos[1]}, dupla ${vencedora + 1} marca ${ganhos}` });
    if (vencedora !== null) e.jogos[vencedora] = Math.min(ALVO, e.jogos[vencedora] + ganhos);
    if (vencedora !== null && e.jogos[vencedora] >= ALVO) {
      e.fim = { tipo: 'vitoria', vencedores: [vencedora, vencedora + 2], motivo: 'dupla alcançou 4 pontos', placar: `${e.jogos[0]} a ${e.jogos[1]}` };
    } else {
      e.numeroMao++;
      e.distribuidor = (e.distribuidor + 1) % 4;
      const ultima = e.ultimaVaza;
      distribuir(e, sorteio);
      e.ultimaVaza = ultima;
    }
    return { estado: e, eventos };
  },

  visao(e, assento) {
    const { maos, ...publico } = e;
    return { ...publico, mao: maos[assento], quantidades: maos.map((m) => m.length),
      trunfoNaMao: maos[e.distribuidor].includes(e.trunfo),
      jogaveis: !e.fim && e.turno === assento ? jogaveis(maos[assento], e.mesa) : [] };
  },

  retirar(e0, assento, motivo) {
    const e = structuredClone(e0), outra = 1 - (assento % 2);
    e.fim = { tipo: 'vitoria', vencedores: [outra, outra + 2], motivo, placar: `${e.jogos[0]} a ${e.jogos[1]}` };
    return { estado: e, eventos: [{ assento, texto: `perdeu com a dupla: ${motivo}` }] };
  },
};
