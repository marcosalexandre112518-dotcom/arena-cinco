import { embaralhar, exigir, objeto, type Evento, type Motor, type Resultado, type Sorteio } from './tipos.ts';

/** Cartas de Cores: jogo autoral de descarte. Carta = cor + valor + cópia, ex.: "B7a", "MBa", "XTc". */
export const CORES = ['B', 'M', 'F', 'S'] as const;
export const NOME_COR: Record<string, string> = { B: 'Brasa', M: 'Maré', F: 'Folha', S: 'Sol' };
export const NOME_ACAO: Record<string, string> = { B: 'Bloqueio', I: 'Inversão', C: 'Compra 2', P: 'Prisma', T: 'Prisma +3' };
/** 104 cartas: por cor, 1 a 9 e três ações, duas de cada (24 x 4 = 96); 4 Prismas e 4 Prismas +3. */
export const BARALHO: string[] = [
  ...CORES.flatMap((c) => [...'123456789BIC'].flatMap((v) => [`${c}${v}a`, `${c}${v}b`])),
  ...[...'abcd'].flatMap((k) => [`XP${k}`, `XT${k}`]),
];
export const MAO_INICIAL = 7, PENALIDADE_AVISO = 2;
export const nomeCor = (c: string) =>
  c[0] === 'X' ? NOME_ACAO[c[1]] : `${NOME_ACAO[c[1]] ?? c[1]} ${NOME_COR[c[0]]}`;

export interface EstadoCores {
  maos: string[][];
  ativos: boolean[];
  monte: string[];
  descarte: string[];
  cor: string;
  sentido: 1 | -1;
  turno: number;
  comprada: string | null; // carta recém-comprada que ainda pode ser jogada
  passes: number; // passes seguidos sem haver carta para comprar
  fim: Resultado | null;
}

export function podeJogar(carta: string, mao: string[], cor: string, topo: string): boolean {
  if (carta[1] === 'P' && carta[0] === 'X') return true;
  if (carta[0] === 'X') return !mao.some((c) => c[0] === cor); // Prisma +3: só sem carta da cor vigente
  return carta[0] === cor || (topo[0] !== 'X' && carta[1] === topo[1]);
}
const topoDe = (e: EstadoCores) => e.descarte.at(-1)!;
export function jogaveisCores(e: EstadoCores, assento: number): string[] {
  if (e.fim || e.turno !== assento) return [];
  const mao = e.maos[assento];
  return (e.comprada ? [e.comprada] : mao).filter((c) => podeJogar(c, mao, e.cor, topoDe(e)));
}
function proximo(e: EstadoCores, de: number, passos = 1): number {
  const n = e.maos.length;
  let s = de;
  while (passos > 0) { s = (s + e.sentido + n) % n; if (e.ativos[s]) passos--; }
  return s;
}
function comprar(e: EstadoCores, assento: number, n: number, sorteio: Sorteio): string[] {
  const novas: string[] = [];
  while (novas.length < n) {
    if (!e.monte.length) {
      if (e.descarte.length <= 1) break;
      const topo = e.descarte.pop()!;
      e.monte = embaralhar(e.descarte, sorteio);
      e.descarte = [topo];
    }
    novas.push(e.monte.pop()!);
  }
  e.maos[assento].push(...novas);
  return novas;
}
const cartas = (n: number) => `${n} carta${n === 1 ? '' : 's'}`;

export const cores: Motor<EstadoCores> = {
  id: 'cores', versao: 'cores-arena-1.0', minJogadores: 2, maxJogadores: 4, segundosPorTurno: 40,

  criar(n, sorteio) {
    const monte = embaralhar(BARALHO, sorteio);
    const maos = Array.from({ length: n }, () => monte.splice(-MAO_INICIAL));
    let i = monte.length - 1;
    while (!/^[BMFS][1-9]/.test(monte[i])) i--; // a carta inicial é sempre um número
    const [inicial] = monte.splice(i, 1);
    return { maos, ativos: Array(n).fill(true), monte, descarte: [inicial], cor: inicial[0], sentido: 1,
      turno: sorteio(n), comprada: null, passes: 0, fim: null };
  },
  vez: (e) => (e.fim ? [] : [e.turno]),
  resultado: (e) => e.fim,

  aplicar(e0, assento, bruto, sorteio) {
    exigir(!e0.fim, 'A partida já terminou.');
    const a = objeto(bruto), e = structuredClone(e0), eventos: Evento[] = [];
    exigir(['jogar', 'comprar', 'passar'].includes(a.tipo as string), 'Formato de ação inválido.');
    exigir(e.turno === assento, 'Não é a sua vez.');
    const mao = e.maos[assento];

    if (a.tipo === 'comprar') {
      exigir(!e.comprada, 'Você já comprou nesta vez: jogue a carta comprada ou passe.');
      exigir(!jogaveisCores(e, assento).length, 'Você tem carta que pode ser jogada.');
      const [nova] = comprar(e, assento, 1, sorteio);
      if (!nova) {
        e.passes++;
        eventos.push({ assento, texto: 'passou: não há cartas para comprar' });
        e.turno = proximo(e, assento);
        if (e.passes >= e.ativos.filter(Boolean).length) encerrarTravada(e);
        return { estado: e, eventos };
      }
      eventos.push({ assento, texto: 'comprou 1 carta' });
      if (podeJogar(nova, e.maos[assento], e.cor, topoDe(e))) e.comprada = nova;
      else e.turno = proximo(e, assento);
      return { estado: e, eventos };
    }
    if (a.tipo === 'passar') {
      exigir(e.comprada, 'Só é possível passar depois de comprar.');
      e.comprada = null;
      e.turno = proximo(e, assento);
      return { estado: e, eventos: [{ assento, texto: 'passou a vez' }] };
    }

    const carta = a.carta;
    exigir(typeof carta === 'string' && (a.aviso === undefined || typeof a.aviso === 'boolean'), 'Formato de ação inválido.');
    exigir(mao.includes(carta), 'Essa carta não está na sua mão.');
    exigir(!e.comprada || carta === e.comprada, 'Depois de comprar, só a carta comprada pode ser jogada.');
    if (carta[0] === 'X' && carta[1] === 'T' && !podeJogar(carta, mao, e.cor, topoDe(e)))
      exigir(false, `Prisma +3 só pode ser jogado sem cartas ${NOME_COR[e.cor]} na mão.`);
    exigir(podeJogar(carta, mao, e.cor, topoDe(e)), 'Carta incompatível com a cor, o número ou o símbolo da mesa.');
    const curinga = carta[0] === 'X';
    exigir(!curinga || CORES.includes(a.cor as any), 'Escolha a próxima cor.');
    exigir(!a.aviso || mao.length === 2, 'O aviso só vale ao jogar a penúltima carta.');

    mao.splice(mao.indexOf(carta), 1);
    e.descarte.push(carta);
    e.cor = curinga ? (a.cor as string) : carta[0];
    e.comprada = null;
    e.passes = 0;
    eventos.push({ assento, texto: nomeCor(carta) + (curinga ? ` → ${NOME_COR[e.cor]}` : '') + (a.aviso ? ' · Última carta!' : '') });
    if (!mao.length) {
      e.fim = { tipo: 'vitoria', vencedores: [assento], motivo: 'jogou todas as cartas', placar: e.maos.map((m) => m.length).join(' · ') };
      return { estado: e, eventos };
    }
    if (mao.length === 1 && !a.aviso) {
      const n = comprar(e, assento, PENALIDADE_AVISO, sorteio).length;
      eventos.push({ assento, texto: `não avisou a última carta e comprou ${cartas(n)}` });
    }
    const vivos = e.ativos.filter(Boolean).length;
    let salto = 1;
    if (!curinga && carta[1] === 'B') salto = 2;
    if (!curinga && carta[1] === 'I') { e.sentido = -e.sentido as 1 | -1; if (vivos === 2) salto = 2; }
    if (carta[1] === 'C' || (curinga && carta[1] === 'T')) {
      const alvo = proximo(e, assento), n = comprar(e, alvo, carta[1] === 'C' ? 2 : 3, sorteio).length;
      eventos.push({ assento: alvo, texto: `comprou ${cartas(n)} e perdeu a vez` });
      salto = 2;
    }
    e.turno = proximo(e, assento, salto);
    return { estado: e, eventos };
  },

  visao(e, assento) {
    const { maos, monte, descarte, comprada, ...publico } = e;
    return { ...publico, mao: maos[assento], quantidades: maos.map((m) => m.length), monte: monte.length,
      topo: descarte.at(-1), descartadas: descarte.length, jogaveis: jogaveisCores(e, assento),
      comprada: e.turno === assento ? comprada : null };
  },

  retirar(e0, assento, motivo, sorteio) {
    const e = structuredClone(e0), eraVez = e.turno === assento;
    if (eraVez) { e.turno = proximo(e, assento); e.comprada = null; }
    e.ativos[assento] = false;
    e.monte = embaralhar([...e.monte, ...e.maos[assento]], sorteio);
    e.maos[assento] = [];
    const vivos = e.ativos.flatMap((v, i) => (v ? [i] : []));
    if (vivos.length === 1) e.fim = { tipo: 'vitoria', vencedores: vivos, motivo: `último na mesa (${motivo})` };
    return { estado: e, eventos: [{ assento, texto: `saiu da partida: ${motivo}` }] };
  },
};

function encerrarTravada(e: EstadoCores) {
  const vivos = e.ativos.flatMap((v, i) => (v ? [i] : []));
  const min = Math.min(...vivos.map((i) => e.maos[i].length));
  const v = vivos.filter((i) => e.maos[i].length === min);
  const placar = e.maos.map((m) => m.length).join(' · ');
  e.fim = v.length === 1
    ? { tipo: 'vitoria', vencedores: v, motivo: 'menos cartas com a rodada travada', placar }
    : { tipo: 'empate', motivo: 'rodada travada com o mesmo número de cartas', placar };
}
