import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { CACAPAS, COMP, LARG, posicaoLivre, R, SEGMENTOS, X_COZINHA, type Bola as TBola, type Quadro } from '../../../motores/sinuca-fisica.ts';
import { grupoDe, NOME_OPCAO, type Opcao } from '../../../motores/sinuca.ts';
import { Bola } from '../arte.tsx';
import type { PropsJogo } from './index.tsx';

const mm = (v: number) => v * 1000, BORDA = 95;
const GRUPO: Record<string, string> = { lisas: 'lisas (1 a 7)', listradas: 'listradas (9 a 15)' };
/** Linha de mira: até a primeira bola ou tabela. Só geometria, sem prever o resultado. */
function mirar(bolas: TBola[], ang: number) {
  const b = bolas[0], dx = Math.cos(ang), dy = Math.sin(ang);
  let t = Math.min(dx > 0 ? (COMP - R - b.x) / dx : dx < 0 ? (R - b.x) / dx : 9, dy > 0 ? (LARG - R - b.y) / dy : dy < 0 ? (R - b.y) / dy : 9), alvo: TBola | null = null;
  for (const o of bolas) if (o.ativa && o.n) { const ox = o.x - b.x, oy = o.y - b.y, m = ox * dx + oy * dy, q = m * m - (ox * ox + oy * oy - 4 * R * R); if (m > 0 && q >= 0 && m - Math.sqrt(q) < t) { t = m - Math.sqrt(q); alvo = o; } }
  const x = b.x + dx * t, y = b.y + dy * t;
  return { x, y, alvo, ax: alvo ? (alvo.x - x) / (2 * R) : 0, ay: alvo ? (alvo.y - y) / (2 * R) : 0 };
}
export function Sinuca({ p, minhaVez, jogar, aoAnimar }: PropsJogo) {
  const e = p.estado, grupo = useRef<SVGGElement>(null), camada = useRef<SVGGElement>(null), arrasta = useRef<'mira' | 'branca' | null>(null);
  const [anim, setAnim] = useState(false), [bolas, setBolas] = useState<TBola[]>(e.bolas), [ang, setAng] = useState(0), [forca, setForca] = useState(45), [efeito, setEf] = useState(0);
  const [bola, setBola] = useState<number | null>(null), [cacapa, setCacapa] = useState<number | null>(null), [defesa, setDefesa] = useState(false), [env, setEnv] = useState(false), [vertical, setVert] = useState(matchMedia('(max-width: 640px)').matches);
  useEffect(() => { const m = matchMedia('(max-width: 640px)'), f = () => setVert(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  useLayoutEffect(() => {
    setBola(e.cantaveis.length === 1 ? e.cantaveis[0] : null); setCacapa(null); setDefesa(false);
    const a = p.animacao as { quadros: Quadro[]; duracao: number; inicio: TBola[] } | null;
    if (!a) { setBolas(e.bolas); setAnim(false); aoAnimar?.(false); return; }
    // Reproduz os quadros calculados no servidor, interpolando entre eles.
    const pos = new Map<number, [number, number]>(), fotos = a.quadros.map((q) => { for (const [n, x, y] of q) pos.set(n, [x / 10, y / 10]); return new Map(pos); });
    setBolas(a.inicio); setAnim(true); aoAnimar?.(true);
    const t0 = performance.now(); let id = 0;
    const passo = () => {
      const f = ((performance.now() - t0) / 1000) * 30, i = Math.floor(f), A = fotos[i], B = fotos[i + 1];
      if (!B) { setBolas(e.bolas); setAnim(false); aoAnimar?.(false); return; }
      for (const g of camada.current?.children ?? []) { const n = Number((g as SVGGElement).dataset.n), [x, y] = A.get(n) ?? [-0.1, 0], [x2, y2] = B.get(n) ?? [-0.1, 0]; if (x < 0 || x2 < 0) g.setAttribute('display', 'none'); else { g.removeAttribute('display'); g.setAttribute('transform', `translate(${x + (x2 - x) * (f - i)} ${y + (y2 - y) * (f - i)})`); } }
      id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [p.versao]);

  const ativo = minhaVez && !anim && !env && e.fase !== 'escolha', saida = e.fase === 'saida', mao = ativo && e.mao;
  const m = useMemo(() => mirar(bolas, ang), [bolas, ang]);
  const ponto = (ev: PointerEvent) => { const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(grupo.current!.getScreenCTM()!.inverse()); return { x: q.x / 1000, y: q.y / 1000 }; };
  const valida = (x: number, y: number) => posicaoLivre(bolas, x, y) && (e.mao !== 'cozinha' || x < X_COZINHA);
  const mover = (ev: PointerEvent) => {
    if (!arrasta.current) return;
    const q = ponto(ev);
    if (arrasta.current === 'branca') { const x = Math.min(Math.max(q.x, R), e.mao === 'cozinha' ? X_COZINHA - 0.002 : COMP - R), y = Math.min(Math.max(q.y, R), LARG - R); if (valida(x, y)) setBolas(bolas.map((b) => (b.n ? b : { ...b, x, y }))); }
    else setAng(Math.atan2(q.y - bolas[0].y, q.x - bolas[0].x));
  };
  const iniciar = (ev: PointerEvent) => { if (!ativo) return; const q = ponto(ev); arrasta.current = mao && Math.hypot(q.x - bolas[0].x, q.y - bolas[0].y) < R * 2.6 ? 'branca' : 'mira'; ev.currentTarget.setPointerCapture(ev.pointerId); mover(ev); };
  const ajustar = (g: number) => setAng((a) => { const n = a + (g * Math.PI) / 180; return Math.atan2(Math.sin(n), Math.cos(n)); });
  const tacar = async () => { setEnv(true); await jogar({ tipo: 'tacada', angulo: ang, forca: forca / 100, efeito: efeito / 100, ...(e.mao && { branca: { x: bolas[0].x, y: bolas[0].y } }), ...(!saida && (defesa ? { seguranca: true } : { bola, cacapa })) }); setEnv(false); };
  const pronto = ativo && (saida || defesa || (bola !== null && cacapa !== null)), proposta = e.propostaImpasse !== null && e.propostaImpasse !== p.assento;
  const W = 2540 + BORDA * 2, H = 1270 + BORDA * 2;
  return (
    <>
      <div className="linha peq">{e.grupos[p.assento] ? <span className="etiqueta">Suas bolas: {GRUPO[e.grupos[p.assento]]}</span> : <span className="etiqueta">{saida ? 'Tacada de saída' : 'Mesa aberta'}</span>}
        {!anim && e.ultima?.faltas.length > 0 && <span className="etiqueta aviso">Falta de {p.jogadores[e.ultima.assento].usuario}: {e.ultima.faltas.join(', ')}</span>}
        {mao && <span className="etiqueta ok">Arraste a bola branca{e.mao === 'cozinha' ? ' atrás da linha' : ' para qualquer ponto livre'}</span>}</div>
      <svg className={`pano ${vertical ? 'vertical' : ''}`} viewBox={vertical ? `0 0 ${H} ${W}` : `0 0 ${W} ${H}`} tabIndex={ativo ? 0 : -1} role="group" aria-label="Mesa de sinuca. Com a mesa em foco, use as setas para mirar." onPointerDown={iniciar} onPointerMove={mover} onPointerUp={() => (arrasta.current = null)} onPointerCancel={() => (arrasta.current = null)}
        onKeyDown={(k) => { const g = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[k.key]; if (g && ativo) { k.preventDefault(); ajustar(g * (k.shiftKey ? 0.1 : 1)); } }}>
        <g transform={vertical ? `translate(${H} 0) rotate(90)` : undefined}><rect width={W} height={H} rx="50" fill="#4b2e1f" /><rect x="40" y="40" width={W - 80} height={H - 80} rx="20" fill="#0f4f50" />
          <g ref={grupo} transform={`translate(${BORDA} ${BORDA})`}><rect width="2540" height="1270" fill="#167072" /><path d={`M${mm(X_COZINHA)} 0V1270`} stroke="#6fb6b6" strokeWidth="3" strokeDasharray={e.mao === 'cozinha' ? undefined : '10 16'} /><circle cx="1905" cy="635" r="7" fill="#6fb6b6" />
            {SEGMENTOS.map((s, i) => <path key={i} d={`M${mm(s.x1)} ${mm(s.y1)}L${mm(s.x2)} ${mm(s.y2)}`} stroke="#0a3536" strokeWidth="12" strokeLinecap="round" />)}
            {CACAPAS.map((c, i) => <g key={i} transform={`translate(${mm(c.x)} ${mm(c.y)})`} role="button" aria-label={`Caçapa do ${c.nome}`} aria-pressed={cacapa === i} data-cacapa={i} style={{ cursor: ativo && !saida ? 'pointer' : undefined }} onPointerDown={(ev) => { if (ativo && !saida) { ev.stopPropagation(); setCacapa(i); setDefesa(false); } }}><circle r="105" fill="transparent" /><circle r={mm(c.r)} fill="#070b12" stroke={cacapa === i ? '#ffd277' : '#1b2433'} strokeWidth={cacapa === i ? 16 : 6} /></g>)}
            {ativo && bolas[0].ativa && <g stroke="#fff" fill="none" strokeWidth="4" pointerEvents="none"><path d={`M${mm(bolas[0].x)} ${mm(bolas[0].y)}L${mm(m.x)} ${mm(m.y)}`} strokeDasharray="18 12" /><circle cx={mm(m.x)} cy={mm(m.y)} r={mm(R)} />{m.alvo && <path d={`M${mm(m.alvo.x)} ${mm(m.alvo.y)}l${m.ax * 180} ${m.ay * 180}`} stroke="#ffd277" strokeWidth="6" />}
              <path d={`M${mm(bolas[0].x) - Math.cos(ang) * (60 + forca * 1.5)} ${mm(bolas[0].y) - Math.sin(ang) * (60 + forca * 1.5)}l${-Math.cos(ang) * 900} ${-Math.sin(ang) * 900}`} stroke="#dcb277" strokeWidth="17" strokeLinecap="round" /></g>}
            {mao && <circle cx={mm(bolas[0].x)} cy={mm(bolas[0].y)} r="55" fill="none" stroke="#fff" strokeWidth="4" strokeDasharray="14 10" />}
            <g ref={camada} pointerEvents="none">{bolas.map((b) => <g key={`${b.n}-${anim}`} data-n={b.n} transform={`translate(${mm(b.x)} ${mm(b.y)})`} display={b.ativa ? undefined : 'none'}><Bola n={b.n} r={mm(R)} girar={vertical ? -90 : 0} />{bola === b.n && !anim && <circle r="40" fill="none" stroke="#ffd277" strokeWidth="7" />}</g>)}</g></g></g>
      </svg>
      {p.status === 'ativa' && proposta && <div className="nota linha">O adversário propôs impasse. Aceitar rearma a mesa.<button className="botao prim" onClick={() => void jogar({ tipo: 'responder-impasse', aceitar: true })}>Aceitar</button><button className="botao" onClick={() => void jogar({ tipo: 'responder-impasse', aceitar: false })}>Recusar</button></div>}
      {minhaVez && !anim && e.fase === 'escolha' && <div className="painel pilha"><h2>Como a partida continua?</h2><div className="linha">{e.opcoes.map((o: Opcao) => <button key={o} className="botao" onClick={() => void jogar({ tipo: 'escolher', opcao: o })}>{NOME_OPCAO[o]}</button>)}</div></div>}
      {minhaVez && !anim && e.fase !== 'escolha' && <div className="painel pilha">
        {!saida && <div className="controles"><div className="pilha curta cantar"><b className="peq">Bola cantada</b><div className="bolas">{e.cantaveis.map((n: number) => <button key={n} className="bola-b" aria-label={`Bola ${n}`} aria-pressed={bola === n && !defesa} onClick={() => { setBola(n); setDefesa(false); }}><svg viewBox="-11 -11 22 22"><Bola n={n} /></svg></button>)}</div></div>
          <label className="campo"><span>Caçapa (ou toque nela na mesa)</span><select value={cacapa ?? ''} disabled={defesa} onChange={(v) => setCacapa(v.target.value === '' ? null : Number(v.target.value))}><option value="">Escolha</option>{CACAPAS.map((c, i) => <option key={i} value={i}>{c.nome[0].toUpperCase() + c.nome.slice(1)}</option>)}</select></label>
          <label className="marcar"><input type="checkbox" checked={defesa} onChange={(v) => setDefesa(v.target.checked)} /><span>Declarar defesa (passa a vez no fim)</span></label></div>}
        <div className="controles">          <label className="campo"><span>Efeito: {efeito === 0 ? 'centro' : efeito > 0 ? `avanço ${efeito}%` : `recuo ${-efeito}%`}</span><input type="range" min="-100" max="100" step="10" value={efeito} onChange={(v) => setEf(Number(v.target.value))} /></label>
          <div className="pilha curta"><b className="peq">Ajuste fino da mira</b><div className="linha">{[-1, -0.1, 0.1, 1].map((g) => <button key={g} className="botao" style={{ padding: '0 .7rem' }} aria-label={`Girar mira ${String(g).replace('.', ',')} grau`} onClick={() => ajustar(g)}>{g > 0 ? '+' : '−'}{String(Math.abs(g)).replace('.', ',')}°</button>)}</div></div></div>
        <div className="linha tacada"><label className="campo"><span>Força: {forca}%</span><input type="range" min="0" max="100" value={forca} onChange={(v) => setForca(Number(v.target.value))} /></label><button className="botao prim" disabled={!pronto} onClick={() => void tacar()}>{pronto || env ? 'Dar a tacada' : 'Cante a bola e a caçapa'}</button>
          {e.reposicionavel !== null && <button className="botao" onClick={() => void jogar({ tipo: 'reposicionar' })}>Recolocar a bola {e.reposicionavel}</button>}
          {e.fase === 'jogo' && e.propostaImpasse === null && <button className="botao simples" onClick={() => void jogar({ tipo: 'propor-impasse' })}>Propor impasse</button>}</div></div>}
    </>
  );
}
export const extraSinuca = (p: PropsJogo['p'], s: number) => { const g = p.estado.grupos[s]; return g ? `${g === 'lisas' ? 'Lisas' : 'Listradas'}: faltam ${p.estado.bolas.filter((b: TBola) => b.ativa && grupoDe(b.n) === g).length}` : 'Sem grupo'; };
