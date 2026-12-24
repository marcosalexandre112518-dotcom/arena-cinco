import type { Motor, Sorteio } from '../motores/tipos.ts';
import { ROBOS } from '../motores/robos.ts';
export function semente(s: number): Sorteio { // mulberry32
  return (max) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * max);
  };
}
/** Joga uma partida inteira com robôs e confere invariantes a cada passo. */
export function partidaCompleta(m: Motor, n: number, s: number, conferir?: (e: any) => void, limite = 5000) {
  const r = semente(s);
  let e = m.criar(n, r), passos = 0;
  while (!m.resultado(e)) {
    const a = m.vez(e)[0];
    const antes = JSON.stringify(e);
    const nova = m.aplicar(e, a, ROBOS[m.id](m.visao(e, a), a, r), r).estado;
    if (JSON.stringify(e) !== antes) throw new Error('o motor alterou o estado recebido');
    e = nova;
    conferir?.(e);
    if (++passos > limite) throw new Error('partida não termina');
  }
  return { e, passos, resultado: m.resultado(e)! };
}
