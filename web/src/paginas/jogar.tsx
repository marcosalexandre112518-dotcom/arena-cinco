import { Copy, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { calcularAcerto } from '../../../motores/acerto.ts';
import { JOGOS, MOTORES } from '../../../motores/index.ts';
import type { IdJogo } from '../../../motores/tipos.ts';
import { REGULAMENTOS } from '../../../regulamentos/index.ts';
import { Arte, Avatar } from '../arte.tsx';
import { EXTRA, TELAS } from '../jogos/index.tsx';
import { api, Carregando, Dialogo, Ir, ir, MODO, Moedas, nomeJogo, Regras, useApp, useEu, type Sala as TSala } from '../nucleo.tsx';

const Favorito = ({ jogo }: { jogo: IdJogo }) => {
  const { tentar, recarregar } = useApp(), sim = useEu().favoritos.includes(jogo);
  return <button className="botao icone favorito" aria-pressed={sim} aria-label={`${sim ? 'Remover dos' : 'Adicionar aos'} favoritos: ${nomeJogo(jogo)}`} onClick={() => void tentar(async () => { await api(`/favoritos/${jogo}`, 'PUT', { favorito: !sim }); await recarregar(); })}><Star size={20} /></button>;
};
export function Lobby() {
  const { cfg, lobby } = useApp(), eu = useEu(), [regras, setRegras] = useState<IdJogo | null>(null), [so, setSo] = useState(false);
  const lista = so ? JOGOS.filter((j) => eu.favoritos.includes(j)) : JOGOS;
  return (
    <>
      <div className="linha entre"><h1>Escolha seu jogo, {eu.nome.split(' ')[0]}</h1><label className="opcao"><input type="checkbox" checked={so} onChange={(e) => setSo(e.target.checked)} /><span>Só favoritos</span></label></div>
      <Retomar />
      {lista.length === 0 ? <div className="painel vazio">Você ainda não marcou favoritos. Use a estrela no canto de cada jogo.</div> : <div className="jogos">{lista.map((j) => { const r = REGULAMENTOS[j]; return (
        <article className="jogo" key={j}><div className="arte"><Arte jogo={j} /><Favorito jogo={j} /></div>
          <div className="corpo"><h2>{r.nome}</h2><p className="peq fraco">{r.jogadores} · {r.modalidade}</p><p>{r.resumo}</p>
            <div className="linha">{cfg.jogos[j] ? <Ir className="botao prim" para={`/jogar/${j}`}>Jogar</Ir> : <span className="etiqueta aviso">Em manutenção</span>}<button className="botao" onClick={() => setRegras(j)}>Regras do jogo</button></div></div></article>); })}</div>}
      <div className="duas"><section className="painel pilha"><div className="linha entre"><h2>Salas abertas</h2><Ir para="/salas">Ver todas</Ir></div><ListaSalas max={5} /></section>
        <section className="painel pilha"><h2>Partidas em andamento</h2>{!lobby ? <Carregando /> : lobby.partidas.length ? <ul className="itens">{lobby.partidas.slice(0, 6).map((p) => <li key={p.id} className="linha entre"><div><b>{nomeJogo(p.jogo)}</b><div className="peq fraco">{p.participantes.join(', ')}</div></div><span className="etiqueta">{MODO[p.modo]}</span></li>)}</ul> : <div className="vazio">Nenhuma partida em andamento agora.</div>}</section></div>
      {regras && <Dialogo larga titulo={`Regras: ${nomeJogo(regras)}`} fechar={() => setRegras(null)}><Regras jogo={regras} /></Dialogo>}
    </>
  );
}
function Retomar() {
  const o = useEu().onde;
  if (!o) return null;
  return <div className="nota linha entre"><b>{o.partidaId ? 'Você tem uma partida em andamento.' : 'Você está em uma sala de espera.'}</b><Ir className="botao prim" para={o.partidaId ? `/partida/${o.partidaId}` : `/sala/${o.salaId}`}>{o.partidaId ? 'Voltar à partida' : 'Voltar à sala'}</Ir></div>;
}
export function ListaSalas({ max = 99, jogo }: { max?: number; jogo?: IdJogo }) {
  const { lobby, tentar, setSala } = useApp();
  if (!lobby) return <Carregando />;
  const l = lobby.salas.filter((s) => !jogo || s.jogo === jogo).slice(0, max);
  if (!l.length) return <div className="vazio">Nenhuma sala aberta agora. Crie uma e espere alguém entrar.</div>;
  return <ul className="itens">{l.map((s) => <li key={s.id} className="linha entre"><div><b>{nomeJogo(s.jogo)}</b><div className="peq fraco">{s.participantes.join(', ')} · {s.ocupados} de {s.lugares} lugares</div></div>
    <div className="linha">{s.entrada ? <Moedas v={s.entrada} /> : <span className="etiqueta">{MODO[s.modo]}</span>}<button className="botao" onClick={() => void tentar(async () => { const r = await api<TSala>(`/salas/${s.id}/entrar`, 'POST', {}); setSala(r); ir(`/sala/${r.id}`); })}>Entrar</button></div></li>)}</ul>;
}
function EntrarCodigo() {
  const { tentar, setSala } = useApp(), [c, setC] = useState('');
  return <form className="painel pilha" onSubmit={(e) => { e.preventDefault(); void tentar(async () => { const s = await api<TSala>(`/salas/${encodeURIComponent(c.trim())}/entrar`, 'POST', {}); setSala(s); ir(`/sala/${s.id}`); }); }}>
    <h2>Entrar com código</h2><label className="campo"><span>Código do convite</span><input value={c} onChange={(e) => setC(e.target.value.toUpperCase())} maxLength={6} autoComplete="off" required minLength={6} /></label><button className="botao">Entrar na sala</button></form>;
}
export function Salas() {
  const [j, setJ] = useState<IdJogo | ''>('');
  return <><h1>Salas</h1><Retomar /><div className="duas"><section className="painel pilha"><div className="linha entre"><h2>Salas abertas</h2><label><span className="oculto">Filtrar por jogo</span><select value={j} onChange={(e) => setJ(e.target.value as IdJogo)}><option value="">Todos os jogos</option>{JOGOS.map((x) => <option key={x} value={x}>{nomeJogo(x)}</option>)}</select></label></div><ListaSalas jogo={j || undefined} /></section>
    <div className="pilha"><EntrarCodigo /><section className="painel pilha"><h2>Abrir uma sala</h2><div className="linha">{JOGOS.map((x) => <Ir key={x} className="botao" para={`/jogar/${x}`}>{nomeJogo(x)}</Ir>)}</div></section></div></div></>;
}
export function Escolher({ jogo }: { jogo: IdJogo }) {
  const { cfg, tentar, setSala } = useApp(), eu = useEu(), r = REGULAMENTOS[jogo], m = MOTORES[jogo], [modo, setModo] = useState<'treino' | 'amistosa' | 'competitiva'>('amistosa'), [entrada, setE] = useState(cfg.entradas[0]), [n, setN] = useState(m.minJogadores), [ocupado, setOc] = useState(false), [regras, setRegras] = useState(false);
  const fazer = (caminho: string, extra: object) => { setOc(true); void tentar(async () => {
    if (caminho === '/treino') { const x = await api('/treino', 'POST', { jogo, participantes: n }); ir(`/partida/${x.partidaId}`); return; }
    const s = await api<TSala>(caminho, 'POST', { jogo, modo, entrada: modo === 'competitiva' ? entrada : 0, lugares: n, ...extra }); setSala(s); ir(`/sala/${s.id}`); }).finally(() => setOc(false)); };
  const v = jogo === 'sueca' ? 2 : 1, a = calcularAcerto(entrada, n, v, cfg.comissaoPct);
  return (
    <><div className="capa"><Arte jogo={jogo} /></div>
      <div className="linha entre"><div><h1>{r.nome}</h1><p className="fraco">{r.jogadores} · {r.modalidade} · variante {r.versao}</p></div><button className="botao" onClick={() => setRegras(true)}>Regras do jogo</button></div>
      <Retomar />
      <div className="duas"><section className="painel pilha"><h2>Como você quer jogar?</h2>
        <fieldset className="opcoes"><legend>Modo</legend>{([['amistosa', 'Amistosa'], ['competitiva', 'Competitiva (demonstração)'], ['treino', 'Treino com robô']] as const).map(([k, t]) => <label key={k} className="opcao"><input type="radio" name="modo" checked={modo === k} onChange={() => setModo(k)} /><span>{t}</span></label>)}</fieldset>
        {m.maxJogadores > m.minJogadores && <fieldset className="opcoes"><legend>Participantes</legend>{[2, 3, 4].map((x) => <label key={x} className="opcao"><input type="radio" name="n" checked={n === x} onChange={() => setN(x)} /><span>{x}</span></label>)}</fieldset>}
        {modo === 'competitiva' && <><fieldset className="opcoes"><legend>Entrada em moedas fictícias</legend>{cfg.entradas.map((x) => <label key={x} className="opcao"><input type="radio" name="entrada" checked={entrada === x} disabled={x > eu.saldo} onChange={() => setE(x)} /><span>{x}</span></label>)}</fieldset>
          <p className="nota">Total de {a.total} moedas fictícias. Comissão de exemplo ({cfg.comissaoPct}%): {a.comissao}. {v === 2 ? `Cada pessoa da dupla vencedora recebe ${a.premio}.` : `Quem vence recebe ${a.premio}.`} Empate ou cancelamento devolve a entrada. Conta para o ranking.</p></>}
        {modo === 'amistosa' && <p className="fraco">Sem moedas e fora do ranking.</p>}{modo === 'treino' && <p className="fraco">Contra robôs identificados, sem relógio, sem moedas e fora do ranking.</p>}
        {!cfg.jogos[jogo] ? <p className="nota aviso">Este jogo está em manutenção.</p> : modo === 'treino' ? <button className="botao prim" disabled={ocupado} onClick={() => fazer('/treino', {})}>Começar treino</button> : <div className="linha"><button className="botao prim" disabled={ocupado} onClick={() => fazer('/salas/encontrar', {})}>Encontrar adversário{m.maxJogadores > 2 && 's'}</button><button className="botao" disabled={ocupado} onClick={() => fazer('/salas', { publica: false })}>Criar sala privada</button></div>}</section>
        <div className="pilha"><section className="painel pilha"><h2>Salas abertas de {r.nome}</h2><ListaSalas jogo={jogo} /></section><EntrarCodigo /></div></div>
      {regras && <Dialogo larga titulo={`Regras: ${r.nome}`} fechar={() => setRegras(false)}><Regras jogo={jogo} /></Dialogo>}</>
  );
}
export function Sala({ id }: { id: string }) {
  const { sala: s, setSala, tentar, avisar, recarregar } = useApp(), eu = useEu(), [aceite, setAceite] = useState(false), [regras, setRegras] = useState(false), [erro, setErro] = useState('');
  useEffect(() => { api<TSala>(`/salas/${id}`).then((x) => { if (x.lugares.some((l) => l?.usuarioId === eu.id)) setSala(x); else setErro('Você não está mais nesta sala.'); }).catch((e) => setErro(e.message)); }, [id]);
  if (!s || s.id !== id) return erro ? <div className="painel vazio"><p>{erro}</p><Ir className="botao" para="/salas">Ver salas</Ir></div> : <Carregando />;
  const eua = s.lugares.find((l) => l?.usuarioId === eu.id), n = s.lugares.length, falta = s.lugares.filter((l) => !l).length, a = calcularAcerto(s.entrada, n, s.jogo === 'sueca' ? 2 : 1, s.comissaoPct);
  return (
    <><div className="linha entre"><div><h1>Sala de {nomeJogo(s.jogo)}</h1><p className="fraco">{MODO[s.modo]} · {s.publica ? 'pública' : 'privada'}</p></div>
      <button className="botao" onClick={() => void tentar(async () => { await api(`/salas/${s.id}/sair`, 'POST', {}); setSala(null); await recarregar(); ir('/salas'); })}>Sair da sala</button></div>
      <section className="painel linha entre"><div><span className="fraco peq">Código do convite</span><div className="codigo">{s.id}</div></div><button className="botao" onClick={() => { navigator.clipboard?.writeText(s.id).then(() => avisar('Código copiado.'), () => avisar('Não foi possível copiar. Anote o código.', true)); }}><Copy size={18} /> Copiar código</button></section>
      <section className="pilha"><h2>Lugares</h2><div className="lugares">{s.lugares.map((l, i) => <div key={i} className={`lugar ${l ? (l.pronto ? 'pronto' : '') : 'livre'}`}>
        {s.jogo === 'sueca' && <span className="peq fraco">Dupla {(i % 2) + 1}</span>}{l ? <><span className="pessoa"><Avatar n={l.avatar} nome={l.usuario} />@{l.usuario}</span><span className={`etiqueta ${!l.conectado ? 'aviso' : l.pronto ? 'ok' : ''}`}>{!l.conectado ? 'Desconectado' : l.pronto ? 'Pronto' : 'Lendo as regras'}</span></>
          : s.jogo === 'sueca' ? <button className="botao" onClick={() => void tentar(() => api(`/salas/${s.id}/assento`, 'POST', { assento: i }))}>Sentar aqui</button> : <span className="fraco">Aguardando adversário</span>}</div>)}</div></section>
      <section className="painel pilha"><h2>Confirme as regras</h2>
        {s.entrada > 0 && <p className="nota">Entrada: {s.entrada} moedas fictícias por pessoa, debitadas quando a partida começar. {s.jogo === 'sueca' ? 'Cada vencedor' : 'Quem vence'} recebe {a.premio}. Comissão de exemplo: {a.comissao}.</p>}
        <div><button className="botao" onClick={() => setRegras(true)}>Ler o regulamento</button></div>
        <label className="marcar"><input type="checkbox" checked={aceite || !!eua?.pronto} disabled={eua?.pronto} onChange={(e) => setAceite(e.target.checked)} /><span>Li e aceito o regulamento, versão {s.regras}, com as regras de tempo, desconexão e cancelamento.</span></label>
        <div className="linha"><button className={`botao ${eua?.pronto ? '' : 'prim'}`} disabled={!eua?.pronto && !aceite} onClick={() => void tentar(() => api(`/salas/${s.id}/pronto`, 'POST', { pronto: !eua?.pronto, regras: s.regras }))}>{eua?.pronto ? 'Cancelar pronto' : 'Estou pronto'}</button>
          <span className="fraco">{falta ? `Falta${falta > 1 ? 'm' : ''} ${falta} participante${falta > 1 ? 's' : ''}.` : 'A partida começa quando todos estiverem prontos.'}</span></div></section>
      {regras && <Dialogo larga titulo={`Regras: ${nomeJogo(s.jogo)}`} fechar={() => setRegras(false)}><Regras jogo={s.jogo} /></Dialogo>}</>
  );
}
function useRestante(ms: number | null, desde: number) {
  const [, set] = useState(0);
  useEffect(() => { if (ms === null) return; const i = setInterval(() => set((x) => x + 1), 250); return () => clearInterval(i); }, [ms, desde]);
  return ms === null ? null : Math.max(0, ms - (performance.now() - desde));
}
const relogio = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function Partida({ id }: { id: string }) {
  const { partida, receber, jogar, tentar, recarregar } = useApp(), [erro, setErro] = useState(''), [regras, setRegras] = useState(false), [sair, setSair] = useState(false), [anim, setAnim] = useState(false), log = useRef<HTMLUListElement>(null);
  const p = partida?.id === id ? partida : null;
  useEffect(() => { api(`/partidas/${id}`).then(receber).catch((e) => setErro(e.message)); }, [id]);
  const resta = useRestante(p?.status === 'ativa' ? p.restante : null, p?.recebida ?? 0);
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [p?.totalLog, anim]);
  useEffect(() => { if (p && p.status !== 'ativa') void recarregar(); }, [p?.status]);
  if (!p) return erro ? <div className="painel vazio"><p>{erro}</p><Ir className="botao" para="/">Ir para os jogos</Ir></div> : <Carregando t="Abrindo a partida…" />;
  const Tela = TELAS[p.jogo], minha = p.status === 'ativa' && p.vez.includes(p.assento), venci = p.resultado?.tipo === 'vitoria' && p.resultado.vencedores.includes(p.assento), acabou = p.status !== 'ativa' && !anim, sai = p.jogadores[p.assento].saiu;
  const premio = !p.entrada ? 0 : p.resultado?.tipo === 'vitoria' ? (venci ? calcularAcerto(p.entrada, p.jogadores.length, p.resultado.vencedores.length, p.comissaoPct).premio : 0) : p.entrada;
  const deQuem = p.vez.length > 1 ? 'Os dois jogadores' : p.jogadores[p.vez[0]]?.usuario;
  return (
    <div className="partida"><div className="mesa">
      <div className="linha entre cabeca"><h1 style={{ fontSize: '1.45rem' }}>{nomeJogo(p.jogo)}</h1><div className="linha"><span className="etiqueta">{MODO[p.modo]}</span>{p.entrada > 0 && <Moedas v={p.entrada} />}<button className="botao" onClick={() => setRegras(true)}>Regras</button>{p.status === 'ativa' && !sai && <button className="botao perigo" onClick={() => setSair(true)}>Desistir</button>}</div></div>
      <div className="jogadores">{p.jogadores.map((j, i) => <div key={i} className={`jogador ${p.vez.includes(i) && !anim ? 'vez' : ''} ${j.saiu ? 'saiu' : ''}`}><Avatar n={j.avatar} nome={j.usuario} robo={j.robo} /><div><b>{j.usuario}{i === p.assento ? ' (você)' : ''}</b><span className="peq fraco">{j.saiu ? 'Saiu' : j.voltaEm !== null ? <Volta ms={j.voltaEm} desde={p.recebida} /> : j.robo ? 'Robô de treino' : (EXTRA[p.jogo]?.(p, i) ?? 'Conectado')}{j.robo && EXTRA[p.jogo] && !j.saiu ? ` · ${EXTRA[p.jogo]!(p, i)}` : ''}</span></div></div>)}</div>
      {acabou || (sai && p.status === 'ativa') ? <div className="fim" role="status"><h2>{sai && p.status === 'ativa' ? 'Você saiu desta partida' : p.status === 'cancelada' ? 'Partida cancelada' : p.resultado.tipo === 'empate' ? 'Empate' : venci ? 'Você venceu' : 'Você perdeu'}</h2>
        <p>{p.status === 'ativa' ? 'Os demais continuam jogando. O resultado aparecerá no histórico.' : <>Motivo: {p.motivo ?? p.resultado.motivo}.{p.resultado?.placar ? ` Placar: ${p.resultado.placar}.` : ''}{p.resultado?.tipo === 'vitoria' ? ` Vencedor${p.resultado.vencedores.length > 1 ? 'es' : ''}: ${p.resultado.vencedores.map((v: number) => p.jogadores[v].usuario).join(' e ')}.` : ''}</>}</p>
        {premio > 0 && p.status !== 'ativa' && <p>Creditado: <Moedas v={premio} /></p>}<div className="linha"><Ir className="botao prim" para={`/jogar/${p.jogo}`}>Jogar de novo</Ir>{p.status !== 'ativa' && <Ir className="botao" para={`/historico/${p.id}`}>Ver no histórico</Ir>}<Ir className="botao" para="/">Ir para os jogos</Ir></div></div>
        : <div className={`situacao ${minha && !anim ? 'minha' : ''}`}><span role="status">{anim ? 'Bolas em movimento…' : minha ? (p.jogo === 'naval' && p.estado.fase === 'posicionar' ? 'Posicione sua frota' : 'Sua vez') : `Vez de ${deQuem}`}</span>{resta !== null && !anim && <span className={`relogio ${resta < 15000 ? 'pouco' : ''}`} aria-label="Tempo restante">{relogio(Math.min(resta, p.totalVez || resta))}</span>}</div>}
      <Tela p={p} minhaVez={minha} jogar={jogar} aoAnimar={setAnim} /></div>
      <aside className="painel pilha"><h2>Jogadas</h2><ul className="jogadas" ref={log} tabIndex={0} aria-label="Histórico de jogadas">{(anim ? p.log.slice(0, -1) : p.log).map((l, i) => <li key={p.totalLog - p.log.length + i}>{l.assento !== null && <b>{p.jogadores[l.assento].usuario}: </b>}{l.texto}</li>)}</ul></aside>
      {regras && <Dialogo larga titulo={`Regras: ${nomeJogo(p.jogo)}`} fechar={() => setRegras(false)}><Regras jogo={p.jogo} /></Dialogo>}
      {sair && <Dialogo titulo="Desistir da partida?" fechar={() => setSair(false)}><p>Você perde a partida{p.jogo === 'sueca' ? ', e sua dupla também' : ''}{p.entrada ? `, e a entrada de ${p.entrada} moedas fictícias não volta` : ''}. Não é possível desfazer.</p><div className="linha"><button className="botao perigo" onClick={() => void tentar(async () => { await api(`/partidas/${p.id}/desistir`, 'POST', { confirmo: true }); }).then(() => setSair(false))}>Desistir</button><button className="botao" onClick={() => setSair(false)}>Continuar jogando</button></div></Dialogo>}
    </div>
  );
}
const Volta = ({ ms, desde }: { ms: number; desde: number }) => { const r = useRestante(ms, desde); return <span style={{ color: 'var(--aviso)' }}>Desconectado, {relogio(r ?? 0)} para voltar</span>; };
