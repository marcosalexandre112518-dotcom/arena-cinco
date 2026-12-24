import { useEffect, useState } from 'react';
import { casaEscura, nomeCasa } from '../../../motores/dama.ts';
import { Pedra } from '../arte.tsx';
import type { PropsJogo } from './index.tsx';

export function Dama({ p, minhaVez, jogar }: PropsJogo) {
  const e = p.estado, brancas = e.meuLado === 1, [cam, setCam] = useState<number[]>([]);
  useEffect(() => setCam([]), [p.versao]);
  const legais: { caminho: number[]; capturadas: number[] }[] = minhaVez ? e.legais : [];
  const comeca = (l: { caminho: number[] }, c: number[]) => c.every((x, i) => l.caminho[i] === x);
  const moveis = new Set(legais.map((l) => l.caminho[0])), destinos = new Set(cam.length ? legais.filter((l) => comeca(l, cam)).map((l) => l.caminho[cam.length]) : []);
  const tocar = (i: number) => {
    if (destinos.has(i)) {
      const c = [...cam, i], alvo = legais.find((l) => comeca(l, c) && l.caminho.length === c.length);
      setCam(c);
      if (alvo) void jogar({ tipo: 'mover', caminho: c }).then((ok) => { if (!ok) setCam([]); });
    } else setCam(moveis.has(i) && cam[0] !== i ? [i] : []);
  };
  const casas = Array.from({ length: 64 }, (_, k) => (brancas ? (7 - (k >> 3)) * 8 + (k & 7) : (k >> 3) * 8 + 7 - (k & 7)));
  const outro = e.proposta !== null && e.proposta !== p.assento;
  return (
    <>
      <div className="tab-dama" role="group" aria-label="Tabuleiro de damas">
        {casas.map((i) => {
          if (!casaEscura(i)) return <div key={i} className="clara" />;
          const x = i === cam.at(-1) && cam.length > 1 ? e.tab[cam[0]] : cam.length > 1 && i === cam[0] ? 0 : e.tab[i];
          const cls = ['escura', moveis.has(i) && !cam.length && 'movel', cam.at(-1) === i && 'sel', destinos.has(i) && 'destino', (e.ultimo?.caminho[0] === i || e.ultimo?.caminho.at(-1) === i) && 'ultimo'].filter(Boolean).join(' ');
          const nome = `${nomeCasa(i)}: ${x ? `${Math.abs(x) === 2 ? 'dama' : 'pedra'} ${x > 0 ? 'branca' : 'preta'}` : 'vazia'}${destinos.has(i) ? ', destino possível' : moveis.has(i) ? ', pode mover' : ''}`;
          return <button key={i} className={cls} aria-label={nome} data-casa={i} tabIndex={moveis.has(i) || destinos.has(i) ? 0 : -1} onClick={() => tocar(i)}>{x !== 0 && <Pedra clara={x > 0} dama={Math.abs(x) === 2} />}<small aria-hidden>{nomeCasa(i)}</small></button>;
        })}
      </div>
      {p.status === 'ativa' && <div className="linha">
        <span className="peq fraco">Você joga com as {brancas ? 'brancas' : 'pretas'}.{legais[0]?.capturadas.length ? ' Captura obrigatória.' : ''}</span>
        {outro ? <div className="linha"><b>Empate proposto pelo adversário.</b><button className="botao prim" onClick={() => void jogar({ tipo: 'responder-empate', aceitar: true })}>Aceitar empate</button><button className="botao" onClick={() => void jogar({ tipo: 'responder-empate', aceitar: false })}>Recusar</button></div>
          : e.proposta === p.assento ? <span className="etiqueta">Empate proposto, aguardando resposta</span>
          : <button className="botao" disabled={!e.podeProporEmpate} onClick={() => void jogar({ tipo: 'propor-empate' })}>Propor empate</button>}
      </div>}
    </>
  );
}
