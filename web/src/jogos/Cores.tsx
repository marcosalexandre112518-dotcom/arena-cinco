import { useEffect, useState } from 'react';
import { CORES, NOME_ACAO, NOME_COR, nomeCor } from '../../../motores/cores.ts';
import { Simbolo } from '../arte.tsx';
import { Dialogo } from '../nucleo.tsx';
import type { PropsJogo } from './index.tsx';

const CartaC = ({ c, ...b }: { c: string; onClick?(): void; disabled?: boolean }) => {
  const x = c[0] === 'X', acao = x || /[BIC]/.test(c[1]);
  const dentro = <>{!x && <Simbolo c={c[0]} />}{acao ? <em>{NOME_ACAO[c[1]]}</em> : <b>{c[1]}</b>}{!x && <Simbolo c={c[0]} className="fim-c" />}</>;
  return b.onClick ? <button className={`cor-carta c-${c[0]}`} aria-label={nomeCor(c)} data-carta={c} {...b}>{dentro}</button> : <div className={`cor-carta c-${c[0]}`} role="img" aria-label={nomeCor(c)}>{dentro}</div>;
};
export function Cores({ p, minhaVez, jogar }: PropsJogo) {
  const e = p.estado, [env, setEnv] = useState(false), [aviso, setAviso] = useState(false), [curinga, setCuringa] = useState<string | null>(null);
  useEffect(() => { if (e.mao.length !== 2) setAviso(false); setCuringa(null); }, [p.versao]);
  const enviar = async (a: object) => { setEnv(true); await jogar(a); setEnv(false); };
  const jogarCarta = (carta: string, cor?: string) => void enviar({ tipo: 'jogar', carta, ...(cor && { cor }), ...(e.mao.length === 2 && aviso && { aviso: true }) });
  const mao = [...e.mao].sort();
  const pode = minhaVez && !env;
  return (
    <>
      <div className="centro-cores">
        <button className="cor-carta verso" aria-label={`Comprar uma carta. Monte com ${e.monte}`} disabled={!pode || e.jogaveis.length > 0 || !!e.comprada} onClick={() => void enviar({ tipo: 'comprar' })}><em style={{ color: '#fff' }}>Monte {e.monte}</em></button>
        <CartaC c={e.topo} />
        <div className="cor-atual"><i className={`c-${e.cor}`}><Simbolo c={e.cor} /></i>{NOME_COR[e.cor]}</div>
        <div className="cor-atual"><span style={{ fontSize: '1.7rem', lineHeight: 1.2 }} aria-hidden>{e.sentido === 1 ? '↻' : '↺'}</span><span className="peq">{e.sentido === 1 ? 'Sentido horário' : 'Sentido anti-horário'}</span></div>
      </div>
      {p.status === 'ativa' && <div className="linha">
        {minhaVez && !e.jogaveis.length && !e.comprada && <button className="botao prim" disabled={env} onClick={() => void enviar({ tipo: 'comprar' })}>Comprar uma carta</button>}
        {minhaVez && e.comprada && <button className="botao" disabled={env} onClick={() => void enviar({ tipo: 'passar' })}>Guardar e passar a vez</button>}
        {e.mao.length === 2 && <button className={`botao ${aviso ? 'prim' : ''}`} aria-pressed={aviso} onClick={() => setAviso(!aviso)}>{aviso ? 'Aviso ligado: última carta' : 'Avisar última carta'}</button>}
        <span className="peq fraco">{e.comprada ? `Você comprou ${nomeCor(e.comprada)}. Jogue ou guarde.` : `Você tem ${e.mao.length} carta${e.mao.length === 1 ? '' : 's'}.`}</span></div>}
      <div className="mao-cores" role="group" aria-label="Sua mão">{mao.map((c: string) => <CartaC key={c} c={c} disabled={!pode || !e.jogaveis.includes(c)} onClick={() => (c[0] === 'X' ? setCuringa(c) : jogarCarta(c))} />)}</div>
      {curinga && <Dialogo titulo="Escolha a próxima cor" fechar={() => setCuringa(null)}><div className="linha">{CORES.map((c) => <button key={c} className={`botao c-${c}`} style={{ color: '#0f1520' }} onClick={() => { jogarCarta(curinga, c); setCuringa(null); }}><span style={{ width: 20 }}><Simbolo c={c} /></span>{NOME_COR[c]}</button>)}</div></Dialogo>}
    </>
  );
}
export const extraCores = (p: PropsJogo['p'], s: number) => `${p.estado.quantidades[s]} carta${p.estado.quantidades[s] === 1 ? '' : 's'}`;
