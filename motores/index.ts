import { cores } from './cores.ts';
import { dama } from './dama.ts';
import { naval } from './naval.ts';
import { sinuca } from './sinuca.ts';
import { sueca } from './sueca.ts';
import type { IdJogo, Motor } from './tipos.ts';

export const MOTORES: Record<IdJogo, Motor> = { sueca, dama, cores, sinuca, naval };
export const JOGOS = Object.keys(MOTORES) as IdJogo[];
export const ehJogo = (x: unknown): x is IdJogo => typeof x === 'string' && Object.hasOwn(MOTORES, x);
