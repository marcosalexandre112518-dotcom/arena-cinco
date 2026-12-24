import { useState } from 'react';
import { NAIPES, NOME_NAIPE, nomeCarta, ORDEM } from '../../../motores/sueca.ts';
import { Naipe } from '../arte.tsx';
import type { PropsJogo } from './index.tsx';

const CartaB = ({ c, className = '', ...b }: { c: string; className?: string; onClick?(): void; disabled?: boolean }) => {
  const dentro = <><b>{c[1]}</b><Naipe n={c[0]} className="pq" /><Naipe n={c[0]} className="gr" /></>, cls = `carta ${'OC'.includes(c[0]) ? 'verm' : ''} ${className}`;
  return b.onClick ? <button className={cls} aria-label={nomeCarta(c)} data-carta={c} {...b}>{dentro}</button> : <div className={cls} role="img" aria-label={nomeCarta(c)}>{dentro}</div>;
};
export function Sueca({ p, minhaVez, jogar }: PropsJogo) {
  const e = p.estado, eu = p.assento, [env, setEnv] = useState(false), minha = eu % 2;
  const passada = !e.mesa.length && e.ultimaVaza, mesa: { assento: number; carta: string }[] = passada ? e.ultimaVaza.cartas : e.mesa;
  const mao = [...e.mao].sort((a: string, b: string) => NAIPES.indexOf(a[0] as any) - NAIPES.indexOf(b[0] as any) || ORDEM.indexOf(a[1] as any) - ORDEM.indexOf(b[1] as any));
  const lugar = (d: number, area: string) => { const s = (eu + d) % 4, j = mesa.find((m) => m.assento === s); return (
    <div style={{ gridArea: area }} className="pilha curta" key={d}><span className="peq" style={{ textAlign: 'center' }}>{d === 0 ? 'Você' : p.jogadores[s].usuario}{d === 2 ? ' (parceiro)' : ''}{e.distribuidor === s ? ' · deu as cartas' : ''}</span>
      <div style={{ justifySelf: 'center' }}>{j ? <CartaB c={j.carta} className={passada ? (e.ultimaVaza.vencedor === s ? 'venceu' : 'passada') : ''} /> : <div className="vaga" />}</div></div>); };
  const tocar = async (c: string) => { setEnv(true); await jogar({ tipo: 'jogar', carta: c }); setEnv(false); };
  return (
    <>
      <dl className="numeros painel"><div><dt>Jogos: sua dupla e a rival</dt><dd>{e.jogos[minha]} a {e.jogos[1 - minha]}</dd></div><div><dt>Pontos na mão {e.numeroMao}</dt><dd>{e.pontos[minha]} a {e.pontos[1 - minha]}</dd></div>
        <div><dt>Trunfo</dt><dd className="linha" style={{ gap: 6 }}><span style={{ color: 'OC'.includes(e.trunfo[0]) ? '#ff8a8a' : undefined }}><Naipe n={e.trunfo[0]} className="ic" /></span><span style={{ fontSize: '1rem' }}>{nomeCarta(e.trunfo)}</span></dd></div></dl>
      {e.ultimaMao && e.mao.length === 10 && !e.mesa.length && <p className="nota">Mão anterior: {e.ultimaMao.pontos[minha]} a {e.ultimaMao.pontos[1 - minha]}. {e.ultimaMao.dupla === null ? 'Ninguém pontuou.' : `${e.ultimaMao.dupla === minha ? 'Sua dupla' : 'A dupla rival'} marcou ${e.ultimaMao.ganhos}.`}</p>}
      <div className="feltro mesa-sueca" aria-label="Mesa">{lugar(2, 'n')}{lugar(3, 'o')}{lugar(1, 'l')}{lugar(0, 's')}<span style={{ gridArea: 'c' }} className="peq">{passada ? 'Última vaza' : e.mesa.length ? `Saiu ${NOME_NAIPE[e.mesa[0].carta[0]]}` : ''}</span></div>
      <div className="mao" role="group" aria-label="Sua mão">{mao.map((c: string) => <CartaB key={c} c={c} disabled={env || !minhaVez || !e.jogaveis.includes(c)} onClick={() => void tocar(c)} />)}</div>
    </>
  );
}
