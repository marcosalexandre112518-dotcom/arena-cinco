import { createContext, useCallback, useContext, useEffect, useRef, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { IdJogo } from '../../motores/tipos.ts';
import { REGULAMENTOS, type Secao } from '../../regulamentos/index.ts';

export class Falha extends Error { codigo: string; status: number; constructor(m: string, c: string, s: number) { super(m); this.codigo = c; this.status = s; } }
export async function api<T = any>(caminho: string, metodo = 'GET', corpo?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api${caminho}`, { method: metodo, headers: { 'content-type': 'application/json' }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
  catch { throw new Falha('Sem conexão com o servidor. Confira sua internet e tente de novo.', 'rede', 0); }
  const d = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.', codigo: 'interno' }));
  if (!r.ok) throw new Falha(d.erro, d.codigo, r.status);
  return d;
}

export type Eu = { id: number; nome: string; usuario: string; email: string; avatar: number; contaTeste: boolean; emailVerificado: boolean; perfilPublico: boolean; historicoPublico: boolean;
  limitePartidas: number | null; limitePendente: { valor: number | null; em: string } | null; lembreteMin: number; pausaAte: string | null; suspenso: string | null; criadoEm: string;
  saldo: number; naoLidas: number; favoritos: IdJogo[]; onde: { salaId?: string; partidaId?: string } | null };
export type Cfg = { marca: string; comissaoPct: number; entradas: number[]; saldoInicial: number; emailAtivo: boolean; jogos: Record<IdJogo, boolean>; avisos: { id: number; texto: string }[] };
export type Sala = { id: string; jogo: IdJogo; publica: boolean; modo: string; entrada: number; donoId: number; regras: string; comissaoPct: number; encerrada?: boolean;
  lugares: ({ usuarioId: number; usuario: string; avatar: number; pronto: boolean; conectado: boolean } | null)[] };
export type Partida = { id: string; jogo: IdJogo; modo: string; entrada: number; comissaoPct: number; versao: number; assento: number; regras: string; vez: number[]; restante: number | null; totalVez: number;
  jogadores: { usuario: string; avatar: number; robo: boolean; saiu: boolean; voltaEm: number | null }[]; estado: any; log: { assento: number | null; texto: string }[]; totalLog: number;
  status: 'ativa' | 'concluida' | 'cancelada'; resultado: any; motivo: string | null; animacao: any; recebida: number };
export type Lobby = { salas: any[]; partidas: any[] };

// ── Navegação ──
const ouvintes = new Set<() => void>();
export function ir(para: string, substituir = false) {
  history[substituir ? 'replaceState' : 'pushState'](null, '', para);
  ouvintes.forEach((f) => f());
  scrollTo(0, 0);
}
export function useCaminho() {
  const [c, set] = useState(location.pathname);
  useEffect(() => { const f = () => set(location.pathname); ouvintes.add(f); addEventListener('popstate', f); return () => { ouvintes.delete(f); removeEventListener('popstate', f); }; }, []);
  return c;
}
export function Ir({ para, onClick, ...p }: { para: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={para} {...p} onClick={(e) => { onClick?.(e); if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || p.target) return; e.preventDefault(); ir(para); }} />;
}

// ── Estado da aplicação ──
type Ctx = { eu: Eu | null; cfg: Cfg; conectado: boolean; lobby: Lobby | null; sala: Sala | null; partida: Partida | null; setSala(s: Sala | null): void; receber(p: any): void;
  recarregar(): Promise<void>; avisar(t: string, erro?: boolean): void; tentar<T>(f: () => Promise<T>): Promise<T | undefined>; jogar(acao: unknown): Promise<boolean> };
const C = createContext<Ctx>(null!);
export const useApp = () => useContext(C);
export const useEu = () => useApp().eu!;

export function Provedor({ children }: { children: ReactNode }) {
  const [eu, setEu] = useState<Eu | null | undefined>(undefined), [cfg, setCfg] = useState<Cfg | null>(null), [erro, setErro] = useState('');
  const [conectado, setConectado] = useState(true), [lobby, setLobby] = useState<Lobby | null>(null), [sala, setSala] = useState<Sala | null>(null), [partida, setPartida] = useState<Partida | null>(null);
  const [avisos, setAvisos] = useState<{ id: number; t: string; erro: boolean }[]>([]), soquete = useRef<Socket | null>(null), atual = useRef<Partida | null>(null), n = useRef(0);

  const avisar = useCallback((t: string, e = false) => {
    const id = ++n.current;
    setAvisos((a) => [...a.slice(-2), { id, t, erro: e }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), e ? 7000 : 4500);
  }, []);
  const recarregar = useCallback(async () => {
    try {
      const c = await api<Cfg>('/config');
      setCfg(c); document.title = `${c.marca} (demonstração)`;
      try { setEu(await api<Eu>('/eu')); } catch (e) { if ((e as Falha).status === 401) setEu(null); else throw e; }
      setErro('');
    } catch (e) { setErro((e as Error).message); }
  }, []);
  const receber = useCallback((p: any) => {
    const a = atual.current;
    if (a && a.id === p.id && p.versao < a.versao) return; // chegou atrasada
    atual.current = { ...p, recebida: performance.now() };
    setPartida(atual.current);
  }, []);
  const tentar = useCallback(async <T,>(f: () => Promise<T>) => {
    try { return await f(); } catch (e) { avisar((e as Error).message, true); if ((e as Falha).codigo === 'sessao') void recarregar(); return undefined; }
  }, [avisar, recarregar]);

  useEffect(() => { void recarregar(); }, [recarregar]);
  const id = eu?.id;
  useEffect(() => {
    if (!id) { setLobby(null); setSala(null); setPartida(null); atual.current = null; return; }
    const s = io({ transports: ['websocket'], reconnectionDelay: 500, reconnectionDelayMax: 4000 });
    soquete.current = s;
    let queda: ReturnType<typeof setTimeout>;
    s.on('connect', () => {
      clearTimeout(queda); setConectado(true);
      api('/lobby').then(setLobby).catch(() => {});
      const a = atual.current; // depois de uma queda, busca o estado oficial
      if (a?.status === 'ativa') api(`/partidas/${a.id}`).then(receber).catch(() => {});
    });
    s.on('disconnect', (m) => { queda = setTimeout(() => setConectado(false), 800); if (m === 'io server disconnect') void recarregar(); });
    s.on('connect_error', (e) => { setConectado(false); if (e.message === 'sessao') { s.close(); void recarregar(); } });
    s.on('lobby', setLobby);
    s.on('sala', (x: Sala) => setSala((a) => (x.encerrada ? (a?.id === x.id ? null : a) : x)));
    s.on('partida', receber);
    s.on('partida-iniciada', (x) => { setSala(null); ir(`/partida/${x.partidaId}`); });
    s.on('notificacao', () => void recarregar());
    return () => { clearTimeout(queda); s.close(); };
  }, [id, receber, recarregar]);

  /** Reenvia com o mesmo identificador se a resposta não chegar; o servidor não aplica duas vezes. */
  const jogar = useCallback(async (acao: unknown) => {
    const p = atual.current, s = soquete.current;
    if (!p || !s) return false;
    const pedido = { partidaId: p.id, acaoId: idUnico(), versao: p.versao, acao };
    for (let i = 0; i < 4; i++) {
      try {
        const r = await s.timeout(4000).emitWithAck('acao', pedido);
        if (!r.ok) avisar(r.erro, true);
        return r.ok as boolean;
      } catch { /* sem resposta: tenta de novo */ }
    }
    avisar('A jogada não chegou ao servidor. Confira a conexão.', true);
    return false;
  }, [avisar]);

  if (!cfg || eu === undefined) return erro ? <div className="carregando"><p>{erro}</p><button className="botao prim" onClick={() => void recarregar()}>Tentar de novo</button></div> : <Carregando />;
  return (
    <C.Provider value={{ eu, cfg, conectado, lobby, sala, partida, setSala, receber, recarregar, avisar, tentar, jogar }}>
      {eu && !conectado && <div className="faixa" role="status">Sem conexão. Tentando voltar… Sua partida continua registrada no servidor.</div>}
      {children}
      <div className="avisos" role="status" aria-live="polite">{avisos.map((a) => <div key={a.id} className={a.erro ? 'erro' : ''}>{a.t}</div>)}</div>
    </C.Provider>
  );
}
function idUnico() { // crypto.randomUUID só existe em HTTPS ou localhost
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ── Peças comuns ──
export const Carregando = ({ t = 'Carregando…' }: { t?: string }) => <div className="carregando" role="status"><i aria-hidden />{t}</div>;
export function useDados<T = any>(caminho: string | null, deps: unknown[] = []) {
  const [d, set] = useState<T | null>(null), [erro, setErro] = useState<string | null>(null);
  const buscar = useCallback(async () => { if (!caminho) return; try { set(await api<T>(caminho)); setErro(null); } catch (e) { setErro((e as Error).message); } }, [caminho]);
  useEffect(() => { set(null); void buscar(); }, [buscar, ...deps]);
  return { d, erro, buscar };
}
export function Estado({ erro, buscar }: { erro: string | null; buscar(): void }) {
  return erro ? <div className="vazio"><p>{erro}</p><button className="botao" onClick={buscar}>Tentar de novo</button></div> : <Carregando />;
}
export function Dialogo({ titulo, fechar, larga, children }: { titulo: string; fechar(): void; larga?: boolean; children: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = r.current!; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={r} className={larga ? 'larga' : ''} aria-label={titulo} onCancel={(e) => { e.preventDefault(); fechar(); }} onClick={(e) => { if (e.target === r.current) fechar(); }}>
      <div className="pilha"><div className="linha entre"><h2>{titulo}</h2><button className="botao" onClick={fechar}>Fechar</button></div>{children}</div>
    </dialog>
  );
}
export const Moedas = ({ v, sinal }: { v: number; sinal?: boolean }) => (
  <span className="moeda"><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden><circle cx="10" cy="10" r="9" fill="currentColor" /><path d="M10 4.500 14 7.500l-1.500 5h-5L6 7.500z" fill="#0b1220" opacity=".7" /></svg>{sinal && v > 0 ? '+' : ''}{v.toLocaleString('pt-BR')}<span className="oculto"> moedas fictícias</span></span>
);
export const data = (x: string) => new Date(x).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const dia = (x: string) => new Date(x).toLocaleDateString('pt-BR', { dateStyle: 'long' });
export const duracao = (a: string, b: string | null) => { if (!b) return '—'; const s = Math.max(0, Math.round((+new Date(b) - +new Date(a)) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
export const nomeJogo = (j: IdJogo) => REGULAMENTOS[j].nome;
export const MODO: Record<string, string> = { treino: 'Treino', amistosa: 'Amistosa', competitiva: 'Competitiva de demonstração', campeonato: 'Campeonato de demonstração' };
export const RESULTADO: Record<string, [string, string]> = { vitoria: ['Vitória', 'ok'], derrota: ['Derrota', 'erro'], empate: ['Empate', 'aviso'], cancelada: ['Cancelada', ''] };
export const Resultado = ({ r }: { r: string }) => <span className={`etiqueta ${RESULTADO[r]?.[1] ?? ''}`}>{RESULTADO[r]?.[0] ?? r}</span>;
export const Secoes = ({ secoes }: { secoes: Secao[] }) => <>{secoes.map((s) => <section key={s.titulo} className="pilha curta"><h3>{s.titulo}</h3>{s.itens.length === 1 ? <p>{s.itens[0]}</p> : <ul>{s.itens.map((i) => <li key={i}>{i}</li>)}</ul>}</section>)}</>;
export function Regras({ jogo }: { jogo: IdJogo }) {
  const r = REGULAMENTOS[jogo];
  return <div className="pilha"><p className="fraco peq">Versão {r.versao}. Fonte: {r.fonte.url ? <a href={r.fonte.url} target="_blank" rel="noreferrer">{r.fonte.texto}</a> : r.fonte.texto}.</p><Secoes secoes={r.secoes} /></div>;
}
