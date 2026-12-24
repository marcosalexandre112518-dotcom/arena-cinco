import { useEffect, useState } from 'react';
import { casasDoNavio, FROTA, frotaAleatoria, nomeCoord, type Posicao } from '../../../motores/naval.ts';
import type { PropsJogo } from './index.tsx';

const X = <svg viewBox="0 0 10 10" aria-hidden><path d="M1 1l8 8M9 1 1 9" stroke="#fff" strokeWidth="2" /></svg>, O = <svg viewBox="0 0 10 10" aria-hidden><circle cx="5" cy="5" r="2.2" fill="#b9cfe6" /></svg>;
function Mar({ nome, casa }: { nome: string; casa(i: number): React.ReactNode }) {
  return <div className="mar" role="group" aria-label={nome}><span />{Array.from({ length: 10 }, (_, i) => <span key={i} className="cab" aria-hidden>{i + 1}</span>)}
    {Array.from({ length: 10 }, (_, l) => [<span key={`l${l}`} className="cab" aria-hidden>{'ABCDEFGHIJ'[l]}</span>, ...Array.from({ length: 10 }, (_, c) => casa(l * 10 + c))])}</div>;
}
const cabe = (p: Posicao, tam: number) => (p.v ? p.l : p.c) + tam <= 10;

export function Naval({ p, minhaVez, jogar }: PropsJogo) {
  const e = p.estado;
  return e.fase === 'posicionar' && !e.minhaFrota ? <Posicionar p={p} minhaVez={minhaVez} jogar={jogar} /> : <Batalha p={p} minhaVez={minhaVez} jogar={jogar} />;
}
function Posicionar({ jogar }: PropsJogo) {
  const [f, setF] = useState<(Posicao | null)[]>(FROTA.map(() => null)), [sel, setSel] = useState(0), [v, setV] = useState(false), [sobre, setSobre] = useState<number | null>(null);
  const dono = new Map<number, number>();
  f.forEach((x, i) => { if (x) casasDoNavio(x, FROTA[i].tam).forEach((c) => dono.set(c, i)); });
  const tentativa = (casa: number) => { const x = { l: Math.floor(casa / 10), c: casa % 10, v }; if (!cabe(x, FROTA[sel].tam)) return null; const cs = casasDoNavio(x, FROTA[sel].tam); return { x, cs, livre: cs.every((c) => !dono.has(c) || dono.get(c) === sel) }; };
  const t = sobre === null ? null : tentativa(sobre);
  const tocar = (casa: number) => {
    const a = tentativa(casa);
    if (a?.livre) { const n = f.map((y, i) => (i === sel ? a.x : y)); setF(n); const falta = n.indexOf(null); if (falta >= 0) setSel(falta); }
    else if (dono.has(casa)) { const i = dono.get(casa)!; setSel(i); setV(f[i]!.v); }
  };
  const girar = () => { const x = f[sel]; const nv = !v; setV(nv); if (x) { const g = { ...x, v: nv }; if (cabe(g, FROTA[sel].tam) && casasDoNavio(g, FROTA[sel].tam).every((c) => !dono.has(c) || dono.get(c) === sel)) setF(f.map((y, i) => (i === sel ? g : y))); } };
  return (
    <div className="mares">
      <Mar nome="Sua grade" casa={(i) => <button key={i} className={`casa ${t?.cs.includes(i) ? (t.livre ? 'previa' : 'proibida') : dono.get(i) === sel ? 'previa' : dono.has(i) ? 'navio' : ''}`} aria-label={`${nomeCoord(i)}${dono.has(i) ? `, ${FROTA[dono.get(i)!].nome}` : ''}`} onMouseEnter={() => setSobre(i)} onMouseLeave={() => setSobre(null)} onClick={() => tocar(i)} />} />
      <div className="pilha">
        <h2>Posicione sua frota</h2><p className="fraco">Escolha um navio e toque na casa onde ele começa. Toque em um navio já colocado para movê-lo.</p>
        <fieldset className="opcoes"><legend>Navio</legend>{FROTA.map((n, i) => <label key={n.id} className="opcao"><input type="radio" name="navio" checked={sel === i} onChange={() => { setSel(i); if (f[i]) setV(f[i]!.v); }} /><span>{n.nome} ({n.tam}){f[i] ? ' ✓' : ''}</span></label>)}</fieldset>
        <div className="linha"><button className="botao" onClick={girar}>Direção: {v ? 'vertical' : 'horizontal'}</button><button className="botao" onClick={() => setF(frotaAleatoria((m) => Math.floor(Math.random() * m)))}>Posicionar automaticamente</button><button className="botao" onClick={() => { setF(FROTA.map(() => null)); setSel(0); }}>Limpar</button></div>
        <button className="botao prim" disabled={f.includes(null)} onClick={() => void jogar({ tipo: 'posicionar', frota: f })}>Confirmar frota</button><p className="peq fraco">Depois de confirmada, a frota não pode mais mudar.</p>
      </div>
    </div>
  );
}
function Batalha({ p, minhaVez, jogar }: PropsJogo) {
  const e = p.estado, [alvo, setAlvo] = useState<number | null>(null), [enviando, setEnv] = useState(false);
  useEffect(() => setAlvo(null), [p.versao]);
  const meus = new Map<number, number | null>(e.meusTiros.map((t: any) => [t.casa, t.navio])), dele = new Map<number, number | null>(e.tirosDoRival.map((t: any) => [t.casa, t.navio]));
  const frota = new Map<number, number>(); (e.minhaFrota ?? []).forEach((cs: number[], n: number) => cs.forEach((c) => frota.set(c, n)));
  const rev = new Map<number, number>(); (e.frotaRival ?? []).forEach((cs: number[], n: number) => cs.forEach((c) => rev.set(c, n)));
  const atirar = async (i: number) => { setEnv(true); await jogar({ tipo: 'atirar', casa: i }); setEnv(false); };
  const lista = (af: boolean[]) => <ul className="frota">{FROTA.map((n, i) => <li key={n.id} className={af[i] ? 'foi' : ''}>{n.nome} ({n.tam}){af[i] && <span className="oculto"> afundado</span>}</li>)}</ul>;
  const pode = minhaVez && e.fase === 'batalha' && !enviando;
  return (
    <div className="mares">
      <section className="pilha curta"><h2>Mar adversário</h2>
        <Mar nome="Mar adversário" casa={(i) => { const foi = meus.has(i), n = meus.get(i); return <button key={i} data-tiro={i} disabled={!pode || foi} className={`casa ${foi ? (n === null ? 'agua' : e.afundeiDele[n!] ? 'fundo' : 'fogo') : rev.has(i) ? 'navio' : ''} ${alvo === i ? 'alvo' : ''}`} aria-pressed={alvo === i} aria-label={`${nomeCoord(i)}${foi ? (n === null ? ', água' : `, acerto em ${FROTA[n!].nome}`) : ''}`} onClick={() => (alvo === i ? void atirar(i) : setAlvo(i))}>{foi && (n === null ? O : X)}</button>; }} />
        {p.status === 'ativa' && <button className="botao prim" disabled={!pode || alvo === null} onClick={() => void atirar(alvo!)}>{alvo === null ? 'Escolha uma coordenada' : `Atirar em ${nomeCoord(alvo)}`}</button>}
        {lista(e.afundeiDele)}</section>
      <section className="pilha curta"><h2>Sua frota</h2>
        <Mar nome="Sua frota" casa={(i) => { const foi = dele.has(i), n = dele.get(i); return <span key={i} className={`casa ${foi ? (n === null ? 'agua' : e.afundouMeus[n!] ? 'fundo' : 'fogo') : frota.has(i) ? 'navio' : ''}`}>{foi && (n === null ? O : X)}</span>; }} />
        {lista(e.afundouMeus)}</section>
    </div>
  );
}
