/** Contrato comum dos motores. Estados são JSON puro; motores não conhecem rede, banco nem interface. */
export type Sorteio = (max: number) => number; // inteiro em [0, max)

export type Resultado =
  | { tipo: 'vitoria'; vencedores: number[]; motivo: string; placar?: string }
  | { tipo: 'empate'; motivo: string; placar?: string };

export type Evento = { assento: number | null; texto: string };
export type Saida<E> = { estado: E; eventos: Evento[]; animacao?: unknown };

export class JogadaInvalida extends Error {}
export function exigir(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new JogadaInvalida(msg);
}

export type IdJogo = 'sueca' | 'dama' | 'cores' | 'sinuca' | 'naval';

export interface Motor<E = any> {
  id: IdJogo;
  versao: string;
  minJogadores: number;
  maxJogadores: number;
  segundosPorTurno: number;
  criar(jogadores: number, sorteio: Sorteio): E;
  /** Assentos que podem agir agora (o relógio corre para eles). */
  vez(e: E): number[];
  aplicar(e: E, assento: number, acao: unknown, sorteio: Sorteio): Saida<E>;
  resultado(e: E): Resultado | null;
  /** Só o que aquele assento pode saber. */
  visao(e: E, assento: number): unknown;
  /** Desistência, abandono ou tempo esgotado definitivo. */
  retirar(e: E, assento: number, motivo: string, sorteio: Sorteio): Saida<E>;
  /** Tempo do turno esgotado. Sem este método, equivale a retirar(). */
  tempoEsgotado?(e: E, assento: number, sorteio: Sorteio): Saida<E>;
  /** Ações que não dependem da versão do estado (ex.: posicionar frota ao mesmo tempo que o rival). */
  semVersao?(e: E, acao: unknown): boolean;
}

export function objeto(a: unknown): Record<string, unknown> {
  exigir(a && typeof a === 'object' && !Array.isArray(a), 'Formato de ação inválido.');
  return a as Record<string, unknown>;
}
export const inteiro = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export function embaralhar<T>(lista: readonly T[], sorteio: Sorteio): T[] {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = sorteio(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
