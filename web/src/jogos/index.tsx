import type { FC } from 'react';
import type { IdJogo } from '../../../motores/tipos.ts';
import type { Partida } from '../nucleo.tsx';
import { Cores, extraCores } from './Cores.tsx';
import { Dama } from './Dama.tsx';
import { Naval } from './Naval.tsx';
import { extraSinuca, Sinuca } from './Sinuca.tsx';
import { Sueca } from './Sueca.tsx';

export type PropsJogo = { p: Partida; minhaVez: boolean; jogar(a: unknown): Promise<boolean>; aoAnimar?(v: boolean): void };
export const TELAS: Record<IdJogo, FC<PropsJogo>> = { dama: Dama, naval: Naval, sueca: Sueca, cores: Cores, sinuca: Sinuca };
export const EXTRA: Partial<Record<IdJogo, (p: Partida, s: number) => string>> = {
  cores: extraCores, sinuca: extraSinuca, sueca: (p, s) => (s % 2 === p.assento % 2 ? 'Sua dupla' : 'Dupla rival'), dama: (p, s) => (s === p.estado.brancas ? 'Brancas' : 'Pretas'),
};
