import { Bell, Coins, DoorOpen, Gamepad2, History, LifeBuoy, Medal, Menu, Settings, Swords, User } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ehJogo } from '../../motores/index.ts';
import { Avatar, Marca } from './arte.tsx';
import './estilo.css';
import { Dialogo, Ir, ir, Moedas, Provedor, useApp, useCaminho } from './nucleo.tsx';
import { Admin } from './paginas/admin.tsx';
import { Campeonato, Campeonatos, Carteira, Configuracoes, DetalhePartida, Documentos, Entrar, Historico, Notificacoes, Perfil, Ranking, Regulamento, Suporte, VerificarEmail } from './paginas/conta.tsx';
import { Escolher, Lobby, Partida, Sala, Salas } from './paginas/jogar.tsx';

const NaoAchei = () => <div className="painel vazio"><h1>Página não encontrada</h1><Ir className="botao prim" para="/">Ir para os jogos</Ir></div>;
function pagina(c: string, usuario: string): ReactNode {
  const [, a = '', b = ''] = c.split('/').map(decodeURIComponent);
  switch (a) {
    case '': return <Lobby />;
    case 'jogar': return ehJogo(b) ? <Escolher key={b} jogo={b} /> : <NaoAchei />;
    case 'regras': return ehJogo(b) ? <Regulamento jogo={b} /> : <NaoAchei />;
    case 'salas': return <Salas />;
    case 'sala': return <Sala key={b} id={b} />;
    case 'partida': return <Partida key={b} id={b} />;
    case 'carteira': return <Carteira />;
    case 'ranking': return <Ranking />;
    case 'historico': return b ? <DetalhePartida key={b} id={b} /> : <Historico />;
    case 'perfil': return <Perfil key={b} usuario={b || usuario} />;
    case 'suporte': return <Suporte />;
    case 'configuracoes': return <Configuracoes />;
    case 'notificacoes': return <Notificacoes />;
    case 'campeonatos': return b ? <Campeonato key={b} id={b} /> : <Campeonatos />;
    case 'documentos': return <Documentos id={b} />;
    default: return <NaoAchei />;
  }
}
const MENU = [['/', 'Jogos', Gamepad2], ['/salas', 'Salas', DoorOpen], ['/carteira', 'Carteira de teste', Coins], ['/ranking', 'Ranking', Medal], ['/historico', 'Histórico', History], ['/campeonatos', 'Campeonatos', Swords], ['/perfil', 'Perfil', User], ['/suporte', 'Suporte', LifeBuoy], ['/configuracoes', 'Configurações', Settings]] as const;
const atual = (c: string, m: string) => (m === '/' ? c === '/' || c.startsWith('/jogar') : c.startsWith(m)) ? 'page' as const : undefined;

function App() {
  const { eu, cfg } = useApp(), c = useCaminho(), [menu, setMenu] = useState(false);
  if (c.startsWith('/admin')) return <Admin />;
  if (c === '/verificar-email') return <VerificarEmail />;
  if (!eu) return /^\/(documentos|regras)/.test(c) ? <main className="conteudo"><Ir className="marca" para="/"><Marca /><span>{cfg.marca}</span></Ir>{pagina(c, '')}</main> : <Entrar novo={c === '/cadastro'} />;
  if (c === '/entrar' || c === '/cadastro') { queueMicrotask(() => ir('/', true)); return null; }
  const links = (fechar?: () => void) => MENU.map(([p, t, I]) => <Ir key={p} para={p} aria-current={atual(c, p)} onClick={fechar}><I size={20} aria-hidden />{t}</Ir>);
  return (
    <div className={`app ${c.startsWith('/partida') ? 'em-jogo' : ''}`}><a className="oculto" href="#principal">Pular para o conteúdo</a>
      <aside className="lateral"><Ir className="marca" para="/"><Marca /><span>{cfg.marca}</span></Ir><nav className="menu" aria-label="Principal">{links()}</nav></aside>
      <div style={{ minWidth: 0 }}><header className="topo"><Ir className="marca" para="/" aria-label={cfg.marca}><Marca /><span>{cfg.marca}</span></Ir><span className="etiqueta aviso selo"><span className="longo">Ambiente de&nbsp;</span>demonstração</span>
        <Ir para="/carteira" className="botao" aria-label={`Carteira de teste: ${eu.saldo} moedas fictícias`}><Moedas v={eu.saldo} /></Ir><Ir para="/notificacoes" className="botao icone sino" aria-label={`Notificações${eu.naoLidas ? `: ${eu.naoLidas} novas` : ''}`}><Bell size={20} />{eu.naoLidas > 0 && <i>{Math.min(99, eu.naoLidas)}</i>}</Ir><Ir para="/perfil" aria-label="Seu perfil"><Avatar n={eu.avatar} nome={eu.usuario} t={40} /></Ir></header>
        <main className="conteudo" id="principal" tabIndex={-1} style={{ outline: 'none' }}>
          {eu.suspenso && <p className="nota erro">Sua conta está suspensa: {eu.suspenso} <Ir para="/suporte">Contestar pelo Suporte</Ir></p>}
          {!c.startsWith('/partida') && cfg.avisos.map((a) => <p key={a.id} className="nota">{a.texto}</p>)}
          {pagina(c, eu.usuario)}
          <footer className="rodape"><span className="fraco" style={{ padding: '.35rem 0' }}>Demonstração com moedas fictícias, sem valor econômico.</span>{[['termos', 'Termos'], ['privacidade', 'Privacidade'], ['conduta', 'Conduta'], ['moedas', 'Moedas fictícias'], ['jogo-responsavel', 'Jogo responsável'], ['', 'Regulamentos']].map(([k, t]) => <Ir key={t} para={`/documentos${k && `/${k}`}`}>{t}</Ir>)}</footer>
        </main></div>
      <nav className="base" aria-label="Principal, celular">{MENU.slice(0, 4).map(([p, t, I]) => <Ir key={p} para={p} aria-current={atual(c, p)}><I size={22} aria-hidden />{t.split(' ')[0]}</Ir>)}<button onClick={() => setMenu(true)}><Menu size={22} aria-hidden />Mais</button></nav>
      {menu && <Dialogo titulo="Menu" fechar={() => setMenu(false)}><p><span className="etiqueta aviso">Ambiente de demonstração</span></p><nav className="menu" aria-label="Menu completo">{links(() => setMenu(false))}</nav></Dialogo>}
      <Lembrete min={eu.lembreteMin} /></div>
  );
}
function Lembrete({ min }: { min: number }) {
  const [t, setT] = useState(0), inicio = useRef(Date.now());
  useEffect(() => { if (!min) return; const i = setInterval(() => setT(Math.round((Date.now() - inicio.current) / 60000)), min * 60000); return () => clearInterval(i); }, [min]);
  if (!t) return null;
  return <Dialogo titulo="Hora de uma pausa?" fechar={() => setT(0)}><p>Você está aqui há {t} minutos. Se estiver em uma partida, o relógio continua correndo.</p><div className="linha"><button className="botao prim" onClick={() => setT(0)}>Continuar</button><Ir className="botao" para="/configuracoes" onClick={() => setT(0)}>Ajustar limites</Ir></div></Dialogo>;
}
createRoot(document.getElementById('raiz')!).render(<Provedor><App /></Provedor>);
