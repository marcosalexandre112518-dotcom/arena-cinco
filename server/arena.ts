import { randomInt, randomUUID } from 'node:crypto';
import { calcularAcerto } from '../motores/acerto.ts';
import { JOGOS, MOTORES } from '../motores/index.ts';
import { ENTRADAS, RECONEXAO_S, RETOMADA_S } from '../motores/politica.ts';
import { ROBOS } from '../motores/robos.ts';
import { JogadaInvalida, type Evento, type IdJogo, type Resultado, type Saida } from '../motores/tipos.ts';
import { REGULAMENTOS } from '../regulamentos/index.ts';
import type { Banco, Consulta } from './banco.ts';
import { conta, saldoDe, transferir } from './carteira.ts';
import type { Config } from './config.ts';
import type { Usuario } from './contas.ts';
import { Erro } from './erros.ts';

export type Modo = 'treino' | 'amistosa' | 'competitiva' | 'campeonato';
type Lugar = { usuarioId: number; usuario: string; avatar: number; pronto: boolean; origem: string };
export type Sala = {
  id: string; jogo: IdJogo; publica: boolean; modo: Modo; entrada: number; donoId: number; lugares: (Lugar | null)[];
  reservada: number[] | null; confrontoId: number | null; criadaEm: number;
};
type Jogador = { usuarioId: number | null; usuario: string; avatar: number; robo: boolean };
type Viva = {
  id: string; jogo: IdJogo; modo: Modo; entrada: number; comissaoPct: number; estado: any; versao: number; jogadores: Jogador[];
  acoes: Set<string>; log: Evento[]; prazo: number | null; ausentes: Map<number, number>; recusadas: number[]; fila: Promise<unknown>;
  confrontoId: number | null; criadaEm: number; robo: NodeJS.Timeout | null; encerrada: boolean; sessoes: Map<number, Set<number>>;
};
type Fim = { resultado: Resultado } | { cancelada: string };
export type Emissor = { usuario(id: number, evento: string, dados: unknown): void; todos(evento: string, dados: unknown): void };

const sorteio = (max: number) => randomInt(max); // gerador criptográfico do sistema
const TOLERANCIA_MS = 700; // atraso de rede aceito no estouro do relógio
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codigo = () => Array.from({ length: 6 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');

export class Arena {
  salas = new Map<string, Sala>();
  vivas = new Map<string, Viva>();
  conexoes = new Map<number, number>();
  desconexoes = 0;
  private saidaSala = new Map<number, number>(); // usuário ausente da sala de espera → limite
  private ocupados = new Set<number>(); // usuários com início de partida em andamento
  private pulso: NodeJS.Timeout;
  b: Banco; cfg: Config; emissor: Emissor;

  constructor(b: Banco, cfg: Config, emissor: Emissor) {
    this.b = b; this.cfg = cfg; this.emissor = emissor;
    this.pulso = setInterval(() => this.bater(), Math.max(50, 500 * cfg.fatorTempo));
  }
  async fechar() {
    clearInterval(this.pulso);
    for (const v of this.vivas.values()) if (v.robo) clearTimeout(v.robo);
    await Promise.allSettled([...this.vivas.values()].map((v) => v.fila));
  }
  private ms = (s: number) => s * 1000 * this.cfg.fatorTempo;

  async registrarRegras() {
    for (const id of JOGOS) {
      const r = REGULAMENTOS[id];
      await this.b.q('insert into jogos(jogo) values ($1) on conflict do nothing', [id]);
      const conteudo = JSON.stringify(r);
      await this.b.q(`insert into regras_versoes(jogo, versao, conteudo, codigo) values ($1,$2,$3::jsonb, md5($3::text)) on conflict do nothing`, [id, r.versao, conteudo]);
    }
  }

  // ───────────── Salas ─────────────
  ondeEsta(id: number) {
    for (const s of this.salas.values()) if (s.lugares.some((l) => l?.usuarioId === id)) return { salaId: s.id };
    for (const v of this.vivas.values()) if (v.jogadores.some((j, i) => j.usuarioId === id && !this.saiu(v, i))) return { partidaId: v.id };
    return null;
  }
  /** Em Cartas de Cores, quem saiu da mesa fica livre enquanto os demais continuam. */
  private saiu = (v: Viva, assento: number) => v.estado.ativos?.[assento] === false;

  async podeJogar(u: Usuario, entrada = 0) {
    if (u.papel !== 'jogador') throw new Erro('Contas da equipe não jogam.', 403);
    if (u.suspenso_em) throw new Erro(`Conta suspensa: ${u.suspenso_motivo}`, 403, 'suspensa');
    if (u.pausa_ate && +u.pausa_ate > Date.now()) throw new Erro(`Você está em pausa até ${u.pausa_ate.toLocaleString('pt-BR')}.`, 403, 'pausa');
    const limite = u.limite_vigente_em && +u.limite_vigente_em <= Date.now() ? u.limite_novo : u.limite_partidas;
    if (limite !== null) {
      const [r] = await this.b.q(`select count(*)::int as n from participacoes x join partidas p on p.id = x.partida_id
        where x.usuario_id = $1 and p.criada_em > now() - interval '24 hours' and p.status <> 'cancelada'`, [u.id]);
      if (r.n >= limite) throw new Erro(`Você atingiu seu limite de ${limite} partidas em 24 horas.`, 403, 'limite-pessoal');
    }
    if (entrada && (await saldoDe(this.b, u.id)) < entrada) throw new Erro('Saldo fictício insuficiente para esta sala.', 409, 'saldo');
    if (this.ondeEsta(u.id) || this.ocupados.has(u.id)) throw new Erro('Você já está em uma sala ou partida.', 409, 'ocupado');
  }
  async jogoAtivo(jogo: IdJogo) {
    const [j] = await this.b.q('select ativo from jogos where jogo = $1', [jogo]);
    if (!j?.ativo) throw new Erro('Este jogo está em manutenção.', 409, 'manutencao');
  }

  async criarSala(u: Usuario, origem: string, o: { jogo: IdJogo; publica: boolean; modo: Modo; entrada: number; lugares: number; reservada?: number[]; confrontoId?: number }) {
    const m = MOTORES[o.jogo];
    if (o.modo === 'competitiva' ? !ENTRADAS.includes(o.entrada as any) : o.entrada !== 0) throw new Erro('Entrada inválida para o modo escolhido.');
    if (!Number.isInteger(o.lugares) || o.lugares < m.minJogadores || o.lugares > m.maxJogadores) throw new Erro('Quantidade de lugares inválida.');
    await this.jogoAtivo(o.jogo);
    await this.podeJogar(u, o.entrada);
    let id = codigo();
    while (this.salas.has(id)) id = codigo();
    const s: Sala = { id, jogo: o.jogo, publica: o.publica, modo: o.modo, entrada: o.entrada, donoId: u.id, lugares: Array(o.lugares).fill(null),
      reservada: o.reservada ?? null, confrontoId: o.confrontoId ?? null, criadaEm: Date.now() };
    s.lugares[0] = { usuarioId: u.id, usuario: u.usuario, avatar: u.avatar, pronto: false, origem };
    this.salas.set(id, s);
    this.avisarSala(s);
    return s;
  }
  async entrarSala(u: Usuario, origem: string, id: string, assento?: number) {
    const s = this.acharSala(id);
    if (s.lugares.some((l) => l?.usuarioId === u.id)) return s;
    if (s.reservada && !s.reservada.includes(u.id)) throw new Erro('Sala reservada a um confronto de campeonato.', 403);
    await this.podeJogar(u, s.entrada);
    // Sem await daqui em diante: a ocupação do lugar é atômica no processo.
    if (!this.salas.has(s.id)) throw new Erro('A sala foi encerrada.', 404);
    const i = assento !== undefined && s.lugares[assento] === null ? assento : s.lugares.indexOf(null);
    if (i < 0) throw new Erro('A sala está cheia.', 409, 'cheia');
    s.lugares[i] = { usuarioId: u.id, usuario: u.usuario, avatar: u.avatar, pronto: false, origem };
    this.avisarSala(s);
    return s;
  }
  acharSala(id: unknown): Sala {
    const s = this.salas.get(String(id).trim().toUpperCase());
    if (!s) throw new Erro('Sala não encontrada. Confira o código.', 404, 'sala');
    return s;
  }
  mudarAssento(usuarioId: number, id: string, assento: number) {
    const s = this.acharSala(id), de = s.lugares.findIndex((l) => l?.usuarioId === usuarioId);
    if (de < 0) throw new Erro('Você não está nesta sala.', 403);
    if (s.lugares[assento] !== null) throw new Erro('Lugar ocupado.', 409);
    s.lugares[assento] = { ...s.lugares[de]!, pronto: false };
    s.lugares[de] = null;
    for (const l of s.lugares) if (l) l.pronto = false; // mudou a formação: todos confirmam de novo
    this.avisarSala(s);
  }
  sairSala(usuarioId: number, id?: string) {
    const s = id ? this.salas.get(id) : [...this.salas.values()].find((x) => x.lugares.some((l) => l?.usuarioId === usuarioId));
    if (!s) return;
    s.lugares = s.lugares.map((l) => (l?.usuarioId === usuarioId ? null : l));
    this.saidaSala.delete(usuarioId);
    this.emissor.usuario(usuarioId, 'sala', { id: s.id, encerrada: true });
    const resto = s.lugares.filter((l) => l !== null);
    if (!resto.length) { this.salas.delete(s.id); this.lobby(); return; }
    if (s.donoId === usuarioId) s.donoId = resto[0].usuarioId;
    this.avisarSala(s);
  }
  /** Pronto = aceite explícito da versão do regulamento que será aplicada. */
  async marcarPronto(usuarioId: number, id: string, pronto: boolean, regras: unknown) {
    const s = this.acharSala(id), l = s.lugares.find((x) => x?.usuarioId === usuarioId);
    if (!l) throw new Erro('Você não está nesta sala.', 403);
    if (pronto && regras !== MOTORES[s.jogo].versao) throw new Erro('Confirme o regulamento na versão atual.', 409, 'regras');
    l.pronto = pronto;
    this.avisarSala(s);
    if (s.lugares.every((x) => x?.pronto)) await this.iniciar(s);
  }
  visaoSala(s: Sala) {
    return { id: s.id, jogo: s.jogo, publica: s.publica, modo: s.modo, entrada: s.entrada, donoId: s.donoId, regras: MOTORES[s.jogo].versao,
      comissaoPct: this.cfg.comissaoPct, lugares: s.lugares.map((l) => l && { usuarioId: l.usuarioId, usuario: l.usuario, avatar: l.avatar, pronto: l.pronto, conectado: this.conexoes.has(l.usuarioId) }) };
  }
  private avisarSala(s: Sala) {
    for (const l of s.lugares) if (l) this.emissor.usuario(l.usuarioId, 'sala', this.visaoSala(s));
    this.lobby();
  }
  listaSalas() {
    return [...this.salas.values()].filter((s) => s.publica && s.lugares.includes(null))
      .map((s) => ({ id: s.id, jogo: s.jogo, modo: s.modo, entrada: s.entrada, lugares: s.lugares.length, ocupados: s.lugares.filter(Boolean).length,
        participantes: s.lugares.flatMap((l) => (l ? [l.usuario] : [])), criadaEm: s.criadaEm }));
  }
  listaPartidas() {
    return [...this.vivas.values()].filter((v) => v.modo !== 'treino')
      .map((v) => ({ id: v.id, jogo: v.jogo, modo: v.modo, entrada: v.entrada, participantes: v.jogadores.map((j) => j.usuario), criadaEm: v.criadaEm }));
  }
  private avisoLobby: NodeJS.Timeout | null = null;
  private lobby() {
    this.avisoLobby ??= setTimeout(() => { this.avisoLobby = null; this.emissor.todos('lobby', { salas: this.listaSalas(), partidas: this.listaPartidas() }); }, 80);
    this.avisoLobby.unref?.();
  }

  // ───────────── Início ─────────────
  private async iniciar(s: Sala) {
    if (!this.salas.delete(s.id)) return; // só um "pronto" dispara o início
    const ids = s.lugares.map((l) => l!.usuarioId);
    ids.forEach((i) => this.ocupados.add(i));
    try {
      const v = await this.criarPartida(s.jogo, s.modo, s.entrada, s.lugares.map((l) => ({ usuarioId: l!.usuarioId, usuario: l!.usuario, avatar: l!.avatar, robo: false })), s.confrontoId);
      await this.sinaisDeInicio(v, s);
      ids.forEach((i) => this.saidaSala.delete(i));
      ids.forEach((i) => this.emissor.usuario(i, 'partida-iniciada', { partidaId: v.id }));
    } catch (e) {
      for (const l of s.lugares) if (l) l.pronto = false;
      this.salas.set(s.id, s);
      this.avisarSala(s);
      if (e instanceof Erro) throw new Erro(e.codigo === 'saldo' ? 'Alguém na sala ficou sem saldo fictício para a entrada.' : e.message, e.status, e.codigo);
      throw e;
    } finally { ids.forEach((i) => this.ocupados.delete(i)); this.lobby(); }
  }
  async treino(u: Usuario, jogo: IdJogo, total: number) {
    const m = MOTORES[jogo];
    if (!Number.isInteger(total) || total < m.minJogadores || total > m.maxJogadores) throw new Erro('Quantidade de participantes inválida.');
    await this.jogoAtivo(jogo);
    await this.podeJogar(u);
    this.ocupados.add(u.id);
    try {
      const js: Jogador[] = [{ usuarioId: u.id, usuario: u.usuario, avatar: u.avatar, robo: false }];
      while (js.length < total) js.push({ usuarioId: null, usuario: `Robô ${js.length}`, avatar: 0, robo: true });
      return (await this.criarPartida(jogo, 'treino', 0, js, null)).id;
    } finally { this.ocupados.delete(u.id); }
  }
  private async criarPartida(jogo: IdJogo, modo: Modo, entrada: number, jogadores: Jogador[], confrontoId: number | null): Promise<Viva> {
    const m = MOTORES[jogo], id = randomUUID(), estado = m.criar(jogadores.length, sorteio), pct = modo === 'competitiva' ? this.cfg.comissaoPct : 0;
    await this.b.tx(async (c) => {
      await c.q(`insert into partidas(id, jogo, regras, modo, entrada, comissao_pct, estado, confronto_id) values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
        [id, jogo, m.versao, modo, entrada, pct, JSON.stringify(estado), confrontoId]);
      for (const [i, j] of jogadores.entries())
        await c.q('insert into participacoes(partida_id, assento, usuario_id, robo) values ($1,$2,$3,$4)', [id, i, j.usuarioId, j.robo ? j.usuario : null]);
      if (entrada) await transferir(c, `entrada:${id}`, 'entrada',
        [...jogadores.map((j) => ({ conta: conta(j.usuarioId!), valor: -entrada })), { conta: 'custodia', valor: entrada * jogadores.length }], id);
      await c.q('insert into eventos(partida_id, versao, acao_id, tipo, textos) values ($1,0,$2,$3,$4::jsonb)', [id, 'inicio', 'inicio', JSON.stringify([{ assento: null, texto: 'Partida iniciada' }])]);
    });
    const v: Viva = { id, jogo, modo, entrada, comissaoPct: pct, estado, versao: 0, jogadores, acoes: new Set(), log: [{ assento: null, texto: 'Partida iniciada' }],
      prazo: null, ausentes: new Map(), recusadas: jogadores.map(() => 0), fila: Promise.resolve(), confrontoId, criadaEm: Date.now(), robo: null, encerrada: false, sessoes: new Map() };
    this.vivas.set(id, v);
    this.marcarAusentes(v, RECONEXAO_S);
    this.reiniciarRelogio(v);
    this.difundir(v);
    this.acionarRobo(v);
    return v;
  }
  private marcarAusentes(v: Viva, segundos: number) {
    v.jogadores.forEach((j, i) => { if (j.usuarioId && !this.conexoes.has(j.usuarioId)) v.ausentes.set(i, Date.now() + this.ms(segundos)); });
  }
  private reiniciarRelogio(v: Viva, animacaoS = 0) {
    v.prazo = v.modo === 'treino' ? null : Date.now() + this.ms(MOTORES[v.jogo].segundosPorTurno) + animacaoS * 1000;
  }

  // ───────────── Jogadas ─────────────
  private emFila<T>(v: Viva, fn: () => Promise<T>): Promise<T> {
    const p = v.fila.then(fn);
    v.fila = p.catch(() => {});
    return p;
  }
  assentoDe(v: Viva, usuarioId: number) {
    const i = v.jogadores.findIndex((j) => j.usuarioId === usuarioId);
    if (i < 0) throw new Erro('Você não participa desta partida.', 403);
    return i;
  }
  async agir(partidaId: unknown, usuarioId: number, sessaoId: number, p: any) {
    const v = this.vivas.get(String(partidaId));
    if (typeof p?.acaoId !== 'string' || !/^[\w-]{8,64}$/.test(p.acaoId) || !Number.isInteger(p.versao)) throw new Erro('Formato de ação inválido.');
    if (!v) {
      const [r] = await this.b.q(`select e.versao from eventos e join participacoes x on x.partida_id = e.partida_id and x.assento = e.assento
        where e.partida_id::text = $1 and e.acao_id = $2 and x.usuario_id = $3`, [String(partidaId), p.acaoId, usuarioId]);
      if (r) return { repetida: true, versao: r.versao };
      throw new Erro('A partida já terminou.', 409, 'encerrada');
    }
    const assento = this.assentoDe(v, usuarioId);
    return this.emFila(v, async () => {
      if (v.acoes.has(p.acaoId)) return { repetida: true, versao: v.versao };
      if (v.encerrada) throw new Erro('A partida já terminou.', 409, 'encerrada');
      const m = MOTORES[v.jogo];
      if (p.versao !== v.versao && !m.semVersao?.(v.estado, p.acao)) {
        this.emissor.usuario(usuarioId, 'partida', this.visao(v, assento));
        throw new Erro('A mesa mudou antes da sua jogada. Confira e tente de novo.', 409, 'desatualizada');
      }
      if (v.prazo && Date.now() > v.prazo + TOLERANCIA_MS && m.vez(v.estado).includes(assento)) throw new Erro('O tempo desta vez acabou.', 409, 'tempo');
      const ss = v.sessoes.get(assento) ?? new Set<number>();
      if (ss.size && !ss.has(sessaoId)) this.sinal('sessoes_simultaneas', usuarioId, v.id, 'Jogadas da mesma conta vindas de sessões diferentes');
      v.sessoes.set(assento, ss.add(sessaoId));
      await this.aplicar(v, assento, p.acaoId, p.acao);
      return { versao: v.versao };
    });
  }
  private async aplicar(v: Viva, assento: number, acaoId: string, acao: any) {
    const m = MOTORES[v.jogo];
    let s: Saida<any>;
    try { s = m.aplicar(v.estado, assento, acao, sorteio); } catch (e) {
      if (!(e instanceof JogadaInvalida)) throw e;
      if (++v.recusadas[assento] === 8) this.sinal('jogadas_recusadas', v.jogadores[assento].usuarioId, v.id, `8 jogadas recusadas na partida. Última: ${e.message}`);
      throw new Erro(e.message, 422, 'jogada');
    }
    await this.gravar(v, s, acaoId, assento, 'jogada', acao);
  }
  private async gravar(v: Viva, s: Saida<any>, acaoId: string, assento: number | null, tipo: string, acao: any, cancelamento?: string) {
    const m = MOTORES[v.jogo], versao = v.versao + 1, resultado = m.resultado(s.estado);
    const fim: Fim | null = cancelamento ? { cancelada: cancelamento } : resultado ? { resultado } : null;
    const avisos = await this.b.tx(async (c) => {
      await c.q('insert into eventos(partida_id, versao, acao_id, assento, tipo, acao, textos) values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',
        [v.id, versao, acaoId, assento, tipo, acao ? JSON.stringify(acao) : null, JSON.stringify(s.eventos)]);
      const r = await c.q(`update partidas set estado = $2::jsonb, versao = $3, status = $4, resultado = $5::jsonb, motivo = $6,
          terminada_em = case when $4 <> 'ativa' then now() end where id = $1 and versao = $3 - 1 and status = 'ativa' returning id`,
        [v.id, JSON.stringify(s.estado), versao, !fim ? 'ativa' : 'cancelada' in fim ? 'cancelada' : 'concluida',
          fim && 'resultado' in fim ? JSON.stringify(fim.resultado) : null, !fim ? null : 'cancelada' in fim ? fim.cancelada : fim.resultado.motivo]);
      if (!r.length) throw new Error(`estado divergente na partida ${v.id}`);
      return fim ? this.acertar(c, v, fim) : [];
    });
    // Só depois de gravado o estado novo passa a valer na memória.
    const vezAntes = m.vez(v.estado).join(), mantem = !fim && vezAntes === m.vez(s.estado).join() && /^(propor|responder)-/.test(acao?.tipo ?? '') && !acao.aceitar
      || (v.jogo === 'naval' && s.estado.fase === 'posicionar');
    v.estado = s.estado;
    v.versao = versao;
    v.acoes.add(acaoId);
    v.log.push(...s.eventos);
    const anim = s.animacao as { duracao: number } | undefined;
    if (!mantem) this.reiniciarRelogio(v, anim?.duracao);
    if (fim) { v.encerrada = true; v.prazo = null; v.ausentes.clear(); }
    this.difundir(v, s.animacao, fim);
    if (fim) {
      this.vivas.delete(v.id);
      for (const a of avisos) this.emissor.usuario(a, 'notificacao', {});
      this.lobby();
    } else this.acionarRobo(v, anim?.duracao);
  }

  /** Resultado, créditos, classificação e campeonato na mesma transação do último evento. */
  private async acertar(c: Consulta, v: Viva, fim: Fim): Promise<number[]> {
    const n = v.jogadores.length, res = 'resultado' in fim ? fim.resultado : null;
    const venc = res?.tipo === 'vitoria' ? res.vencedores : [];
    const situacao = (i: number) => (!res ? 'cancelada' : res.tipo === 'empate' ? 'empate' : venc.includes(i) ? 'vitoria' : 'derrota');
    const premios = Array(n).fill(0);
    if (v.entrada) {
      if (venc.length) {
        const a = calcularAcerto(v.entrada, n, venc.length, v.comissaoPct);
        venc.forEach((i) => (premios[i] = a.premio));
        await transferir(c, `resultado:${v.id}`, 'premio', [{ conta: 'custodia', valor: -a.total }, { conta: 'plataforma', valor: a.comissao },
          ...venc.map((i) => ({ conta: conta(v.jogadores[i].usuarioId!), valor: a.premio }))], v.id);
      } else {
        premios.fill(v.entrada);
        await transferir(c, `resultado:${v.id}`, 'devolucao', [{ conta: 'custodia', valor: -v.entrada * n },
          ...v.jogadores.map((j) => ({ conta: conta(j.usuarioId!), valor: v.entrada }))], v.id);
      }
    }
    const antes: (number | null)[] = Array(n).fill(null), depois: (number | null)[] = Array(n).fill(null);
    if (v.modo === 'competitiva' && res) {
      for (const [i, j] of v.jogadores.entries()) {
        await c.q('insert into classificacoes(usuario_id, jogo) values ($1,$2) on conflict do nothing', [j.usuarioId, v.jogo]);
        antes[i] = (await c.q('select elo from classificacoes where usuario_id = $1 and jogo = $2 for update', [j.usuarioId, v.jogo]))[0].elo;
      }
      const deltas = deltasElo(antes as number[], venc, res.tipo === 'empate', v.jogo === 'sueca');
      for (const [i, j] of v.jogadores.entries()) {
        depois[i] = antes[i]! + deltas[i];
        const col = { vitoria: 'v', derrota: 'd', empate: 'e' }[situacao(i) as 'vitoria'];
        await c.q(`update classificacoes set elo = $3, ${col} = ${col} + 1 where usuario_id = $1 and jogo = $2`, [j.usuarioId, v.jogo, depois[i]]);
      }
    }
    const avisar: number[] = [], nome = REGULAMENTOS[v.jogo].nome;
    for (const [i, j] of v.jogadores.entries()) {
      await c.q('update participacoes set resultado = $3, premio = $4, elo_antes = $5, elo_depois = $6 where partida_id = $1 and assento = $2', [v.id, i, situacao(i), premios[i], antes[i], depois[i]]);
      if (!j.usuarioId || v.modo === 'treino') continue;
      const rotulo = { vitoria: 'Vitória', derrota: 'Derrota', empate: 'Empate', cancelada: 'Partida cancelada' }[situacao(i)];
      await c.q('insert into notificacoes(usuario_id, texto, link) values ($1,$2,$3)', [j.usuarioId, `${rotulo} em ${nome}.${premios[i] ? ` ${premios[i]} moedas fictícias creditadas.` : ''}`, `/historico/${v.id}`]);
      avisar.push(j.usuarioId);
    }
    if (v.confrontoId && venc.length) avisar.push(...await avancarCampeonato(c, v.confrontoId, v.jogadores[venc[0]].usuarioId!, v.id));
    return [...new Set(avisar)];
  }

  async desistir(partidaId: string, usuarioId: number) {
    const v = this.vivas.get(partidaId);
    if (!v) throw new Erro('A partida já terminou.', 409, 'encerrada');
    const a = this.assentoDe(v, usuarioId);
    await this.emFila(v, () => this.retirar(v, a, 'desistência'));
  }
  private async retirar(v: Viva, a: number, motivo: string) {
    if (v.encerrada || this.saiu(v, a)) throw new Erro('A partida já terminou para você.', 409, 'encerrada');
    v.ausentes.delete(a);
    await this.gravar(v, MOTORES[v.jogo].retirar(v.estado, a, motivo, sorteio), `retirada:${a}`, a, motivo === 'desistência' ? 'desistencia' : 'abandono', null);
  }
  private cancelar(v: Viva, motivo: string) {
    return this.gravar(v, { estado: v.estado, eventos: [{ assento: null, texto: `Partida cancelada: ${motivo}` }] }, 'cancelamento', null, 'cancelamento', null, motivo);
  }

  private bater() {
    const agora = Date.now();
    for (const [u, ate] of this.saidaSala) if (agora > ate) { this.saidaSala.delete(u); this.sairSala(u); }
    for (const v of this.vivas.values()) {
      const vencido = v.prazo && agora > v.prazo + TOLERANCIA_MS, faltou = [...v.ausentes.values()].some((t) => agora > t);
      if (vencido || faltou) this.emFila(v, () => this.expirar(v)).catch((e) => console.error(`Falha ao encerrar prazo da partida ${v.id}:`, e));
    }
  }
  private async expirar(v: Viva) {
    const m = MOTORES[v.jogo];
    for (const [a, ate] of [...v.ausentes]) {
      if (v.encerrada) return;
      if (Date.now() <= ate) continue;
      const presentes = v.jogadores.some((j, i) => !j.robo && !this.saiu(v, i) && !v.ausentes.has(i));
      if (!presentes) return this.cancelar(v, 'todos os participantes ficaram desconectados');
      const id = v.jogadores[a].usuarioId;
      await this.retirar(v, a, 'abandono por desconexão');
      this.sinal('abandono', id, v.id, 'Não voltou no prazo de reconexão');
    }
    if (v.encerrada || !v.prazo || Date.now() <= v.prazo + TOLERANCIA_MS) return;
    const limite = v.prazo;
    for (const a of m.vez(v.estado)) {
      if (v.encerrada) return;
      const s = m.tempoEsgotado ? m.tempoEsgotado(v.estado, a, sorteio) : m.retirar(v.estado, a, 'tempo de jogada esgotado', sorteio);
      await this.gravar(v, s, `tempo:${v.versao}`, a, 'tempo', null);
      if (v.jogo !== 'naval' || v.prazo !== limite) break; // só o posicionamento naval vence para os dois
    }
  }

  private acionarRobo(v: Viva, animacaoS = 0) {
    if (v.modo !== 'treino' || v.encerrada) return;
    const pendente = v.estado.proposta ?? v.estado.propostaImpasse ?? null;
    const vez = MOTORES[v.jogo].vez(v.estado);
    const a = pendente !== null && !v.jogadores[pendente].robo ? 1 - pendente : vez.find((i) => v.jogadores[i].robo);
    if (a === undefined) return;
    if (v.robo) clearTimeout(v.robo);
    v.robo = setTimeout(() => {
      this.emFila(v, async () => {
        if (v.encerrada) return;
        // O robô recebe a mesma visão que uma pessoa naquele assento.
        const acao = ROBOS[v.jogo](MOTORES[v.jogo].visao(v.estado, a), a, sorteio);
        await this.aplicar(v, a, randomUUID(), acao);
      }).catch((e) => console.error(`Robô falhou na partida ${v.id}:`, e));
    }, this.cfg.atrasoRobo + (this.cfg.esperarAnimacao ? animacaoS * 1000 : 0));
  }

  // ───────────── Visões e presença ─────────────
  visao(v: Viva, assento: number, animacao?: unknown, fim?: Fim | null) {
    const agora = Date.now();
    return {
      id: v.id, jogo: v.jogo, modo: v.modo, entrada: v.entrada, comissaoPct: v.comissaoPct, versao: v.versao, assento, regras: MOTORES[v.jogo].versao,
      jogadores: v.jogadores.map((j, i) => ({ usuario: j.usuario, avatar: j.avatar, robo: j.robo, saiu: this.saiu(v, i),
        voltaEm: v.ausentes.has(i) ? Math.max(0, v.ausentes.get(i)! - agora) : null })),
      vez: MOTORES[v.jogo].vez(v.estado), restante: v.prazo ? Math.max(0, v.prazo - agora) : null, totalVez: this.ms(MOTORES[v.jogo].segundosPorTurno),
      estado: MOTORES[v.jogo].visao(v.estado, assento), log: v.log.slice(-120), totalLog: v.log.length,
      status: !fim ? 'ativa' : 'cancelada' in fim ? 'cancelada' : 'concluida', resultado: MOTORES[v.jogo].resultado(v.estado),
      motivo: fim && 'cancelada' in fim ? fim.cancelada : null, animacao: animacao ?? null,
    };
  }
  private difundir(v: Viva, animacao?: unknown, fim?: Fim | null) {
    v.jogadores.forEach((j, i) => { if (j.usuarioId) this.emissor.usuario(j.usuarioId, 'partida', this.visao(v, i, animacao, fim)); });
  }
  async abrirPartida(id: string, usuarioId: number) {
    const v = this.vivas.get(id);
    if (v) return this.visao(v, this.assentoDe(v, usuarioId));
    const [p] = await this.b.q('select * from partidas where id::text = $1', [id]);
    const js = p && await this.b.q(`select x.*, coalesce(x.robo, u.usuario) as usuario, coalesce(u.avatar,0) as avatar from participacoes x left join usuarios u on u.id = x.usuario_id where partida_id = $1 order by assento`, [id]);
    const assento = js?.findIndex((x: any) => x.usuario_id === usuarioId) ?? -1;
    if (assento < 0) throw new Erro('Partida não encontrada.', 404);
    const ev = await this.b.q('select textos from eventos where partida_id = $1 order by id', [id]);
    const log = ev.flatMap((e) => e.textos);
    return { id, jogo: p.jogo, modo: p.modo, entrada: p.entrada, comissaoPct: p.comissao_pct, versao: p.versao, assento, regras: p.regras,
      jogadores: js.map((x: any) => ({ usuario: x.usuario, avatar: x.avatar, robo: !!x.robo, saiu: false, voltaEm: null })), vez: [], restante: null, totalVez: 0,
      estado: MOTORES[p.jogo as IdJogo].visao(p.estado, assento), log: log.slice(-120), totalLog: log.length, status: p.status, resultado: p.resultado, motivo: p.status === 'cancelada' ? p.motivo : null, animacao: null };
  }
  conectou(id: number) {
    this.conexoes.set(id, (this.conexoes.get(id) ?? 0) + 1);
    this.saidaSala.delete(id);
    for (const v of this.vivas.values()) v.jogadores.forEach((j, i) => {
      if (j.usuarioId === id && v.ausentes.delete(i)) this.difundir(v);
    });
    for (const s of this.salas.values()) if (s.lugares.some((l) => l?.usuarioId === id)) this.avisarSala(s);
  }
  desconectou(id: number) {
    const n = (this.conexoes.get(id) ?? 1) - 1;
    if (n > 0) { this.conexoes.set(id, n); return; }
    this.conexoes.delete(id);
    this.desconexoes++;
    for (const v of this.vivas.values()) v.jogadores.forEach((j, i) => {
      if (j.usuarioId !== id || this.saiu(v, i)) return;
      v.ausentes.set(i, Date.now() + this.ms(v.modo === 'treino' ? 600 : RECONEXAO_S));
      this.difundir(v);
    });
    for (const s of this.salas.values()) if (s.lugares.some((l) => l?.usuarioId === id)) {
      this.saidaSala.set(id, Date.now() + this.ms(RECONEXAO_S));
      this.avisarSala(s);
    }
  }

  /** Retoma, após reinício, as partidas que estavam em andamento. */
  async restaurar() {
    const ps = await this.b.q(`select * from partidas where status = 'ativa' order by criada_em`);
    for (const p of ps) {
      const jogo = p.jogo as IdJogo;
      const js = await this.b.q('select x.*, u.usuario, u.avatar from participacoes x left join usuarios u on u.id = x.usuario_id where partida_id = $1 order by assento', [p.id]);
      const ev = await this.b.q('select acao_id, textos from eventos where partida_id = $1 order by id', [p.id]);
      const v: Viva = { id: p.id, jogo, modo: p.modo, entrada: p.entrada, comissaoPct: p.comissao_pct, estado: p.estado, versao: p.versao,
        jogadores: js.map((x) => ({ usuarioId: x.usuario_id, usuario: x.robo ?? x.usuario, avatar: x.avatar ?? 0, robo: !!x.robo })),
        acoes: new Set(ev.map((e) => e.acao_id)), log: ev.flatMap((e) => e.textos), prazo: null, ausentes: new Map(), recusadas: js.map(() => 0),
        fila: Promise.resolve(), confrontoId: p.confronto_id, criadaEm: +p.criada_em, robo: null, encerrada: false, sessoes: new Map() };
      this.vivas.set(v.id, v);
      if (p.regras !== MOTORES[jogo]?.versao) { await this.cancelar(v, 'o regulamento mudou durante a interrupção'); continue; }
      this.marcarAusentes(v, RETOMADA_S);
      this.reiniciarRelogio(v);
      if (v.prazo) v.prazo = Math.max(v.prazo, Date.now() + this.ms(RETOMADA_S));
      this.acionarRobo(v);
    }
    return ps.length;
  }

  // ───────────── Sinais de integridade: só registram, nunca punem ─────────────
  sinal(tipo: string, usuarioId: number | null, partidaId: string | null, detalhe: string) {
    this.b.q('insert into sinais(tipo, usuario_id, partida_id, detalhe) values ($1,$2,$3,$4)', [tipo, usuarioId, partidaId, detalhe])
      .catch((e) => console.error('Falha ao registrar sinal:', e.message));
  }
  private async sinaisDeInicio(v: Viva, s: Sala) {
    if (v.modo !== 'competitiva') return;
    const origens = s.lugares.map((l) => l!.origem);
    if (new Set(origens).size < origens.length) this.sinal('mesma_rede', null, v.id, `Participantes na mesma rede: ${s.lugares.map((l) => l!.usuario).join(', ')}`);
    if (v.jogadores.length === 2) {
      const [a, b] = v.jogadores.map((j) => j.usuarioId);
      const [r] = await this.b.q(`select count(*)::int as n from participacoes x join participacoes y on y.partida_id = x.partida_id and y.usuario_id = $2
        join partidas p on p.id = x.partida_id where x.usuario_id = $1 and p.modo = 'competitiva' and p.criada_em > now() - interval '24 hours'`, [a, b]);
      if (r.n >= 6) this.sinal('confrontos_repetidos', a, v.id, `${r.n} partidas competitivas entre as mesmas pessoas em 24 horas`);
    }
  }
}

/** Elo com K = 32. Duplas usam a média; com 3 ou 4 jogadores individuais, o vencedor enfrenta a média dos demais. */
export function deltasElo(elos: number[], vencedores: number[], empate: boolean, duplas: boolean): number[] {
  const media = (is: number[]) => is.reduce((s, i) => s + elos[i], 0) / is.length;
  const esperado = (a: number, b: number) => 1 / (1 + 10 ** ((b - a) / 400));
  const todos = elos.map((_, i) => i);
  if (empate) {
    if (elos.length !== 2) return elos.map(() => 0);
    const d = Math.round(32 * (0.5 - esperado(elos[0], elos[1])));
    return [d, -d];
  }
  const perd = todos.filter((i) => !vencedores.includes(i));
  const d = Math.max(1, Math.round(32 * (1 - esperado(media(vencedores), media(perd)))));
  return todos.map((i) => (vencedores.includes(i) ? d : -(duplas ? d : Math.max(1, Math.round(d / perd.length)))));
}

export const totalFases = (tamanho: number) => Math.log2(tamanho);
export async function avancarCampeonato(c: Consulta, confrontoId: number, vencedorId: number, partidaId: string | null): Promise<number[]> {
  const [cf] = await c.q('update confrontos set vencedor_id = $2, partida_id = $3 where id = $1 and vencedor_id is null returning *', [confrontoId, vencedorId, partidaId]);
  if (!cf) return [];
  const [camp] = await c.q('select * from campeonatos where id = $1 for update', [cf.campeonato_id]);
  const link = `/campeonatos/${camp.id}`;
  const avisar = async (id: number, t: string) => { await c.q('insert into notificacoes(usuario_id, texto, link) values ($1,$2,$3)', [id, t, link]); return id; };
  if (cf.fase === totalFases(camp.tamanho)) {
    await c.q(`update campeonatos set status = 'concluido', campeao_id = $2 where id = $1`, [camp.id, vencedorId]);
    return [await avisar(vencedorId, `Você venceu o campeonato de demonstração “${camp.nome}”.`)];
  }
  const [irmao] = await c.q('select vencedor_id from confrontos where campeonato_id = $1 and fase = $2 and posicao = $3 and vencedor_id is not null', [camp.id, cf.fase, cf.posicao ^ 1]);
  if (!irmao) return [];
  const [a, b] = cf.posicao % 2 === 0 ? [vencedorId, irmao.vencedor_id] : [irmao.vencedor_id, vencedorId];
  await c.q('insert into confrontos(campeonato_id, fase, posicao, a_id, b_id) values ($1,$2,$3,$4,$5) on conflict do nothing', [camp.id, cf.fase + 1, cf.posicao >> 1, a, b]);
  return [await avisar(a, `Seu próximo confronto em “${camp.nome}” está pronto.`), await avisar(b, `Seu próximo confronto em “${camp.nome}” está pronto.`)];
}
