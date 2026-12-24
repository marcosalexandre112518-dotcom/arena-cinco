import { Router, type Request, type Response } from 'express';
import { ehJogo, JOGOS, MOTORES } from '../motores/index.ts';
import { ENTRADAS, SALDO_INICIAL } from '../motores/politica.ts';
import type { Arena, Modo } from './arena.ts';
import type { Banco } from './banco.ts';
import { conta, restaurar, saldoDe } from './carteira.ts';
import type { Config } from './config.ts';
import type { Contas, Limitador, Sessao, Usuario } from './contas.ts';
import { Erro, numero, texto } from './erros.ts';

export type Contexto = { b: Banco; cfg: Config; contas: Contas; arena: Arena; limite: Limitador; notificar(id: number, t: string, link?: string): Promise<void>; derrubar(sessaoId: number | null, usuarioId: number): void };
type Req = Request & { sessao: Sessao };
export const rota = (fn: (req: Req, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: (e?: unknown) => void) => {
  fn(req as Req, res).then((r) => { if (!res.headersSent) res.json(r ?? { ok: true }); }).catch(next);
};
const eu = (u: Usuario) => {
  const vigente = u.limite_vigente_em && +u.limite_vigente_em <= Date.now();
  return { id: u.id, nome: u.nome, usuario: u.usuario, email: u.email, avatar: u.avatar, papel: u.papel, contaTeste: u.conta_teste, emailVerificado: !!u.email_verificado_em,
    perfilPublico: u.perfil_publico, historicoPublico: u.historico_publico, limitePartidas: vigente ? u.limite_novo : u.limite_partidas,
    limitePendente: u.limite_vigente_em && !vigente ? { valor: u.limite_novo, em: u.limite_vigente_em } : null,
    lembreteMin: u.lembrete_min, pausaAte: u.pausa_ate && +u.pausa_ate > Date.now() ? u.pausa_ate : null, suspenso: u.suspenso_em ? u.suspenso_motivo : null, criadoEm: u.criado_em };
};
const jogoDe = (x: unknown) => { if (!ehJogo(x)) throw new Erro('Jogo inválido.'); return x; };
const LISTA_PARTIDAS = `select p.id, p.jogo, p.regras, p.modo, p.entrada, p.status, p.motivo, p.criada_em, p.terminada_em, p.resultado->>'placar' as placar,
  x.resultado, x.premio, x.elo_antes, x.elo_depois, x.assento,
  (select json_agg(json_build_object('assento', y.assento, 'usuario', coalesce(y.robo, u.usuario), 'robo', y.robo is not null, 'resultado', y.resultado) order by y.assento)
   from participacoes y left join usuarios u on u.id = y.usuario_id where y.partida_id = p.id) as participantes
  from participacoes x join partidas p on p.id = x.partida_id`;

export function rotasApi(ctx: Contexto): Router {
  const { b, cfg, contas, arena, limite } = ctx, r = Router();
  const ip = (req: Request) => contas.origem(req);

  r.get('/config', rota(async () => {
    const ativos = await b.q('select jogo, ativo from jogos');
    return { marca: cfg.marca, comissaoPct: cfg.comissaoPct, entradas: ENTRADAS, saldoInicial: SALDO_INICIAL, emailAtivo: !!contas.enviar,
      jogos: Object.fromEntries(JOGOS.map((j) => [j, ativos.find((a) => a.jogo === j)?.ativo ?? true])),
      avisos: (await b.q('select id, texto from avisos where ativo order by id desc limit 3')) };
  }));
  r.post('/cadastro', rota(async (req, res) => {
    limite.consumir(`cad:${ip(req)}`, 10, 3600_000);
    if (req.body?.aceite !== true) throw new Erro('Aceite os termos do protótipo para criar a conta.');
    const id = await contas.cadastrar(req.body);
    await contas.abrirSessao(id, 'jogador', req, res);
  }));
  r.post('/entrar', rota(async (req, res) => {
    limite.consumir(`login:${ip(req)}`, 30, 600_000);
    limite.consumir(`login:${String(req.body?.login).toLowerCase()}`, 8, 600_000);
    await contas.entrar(req.body, 'jogador', req, res);
  }));
  r.post('/verificar-email', rota(async (req) => { limite.consumir(`ver:${ip(req)}`, 20, 3600_000); await contas.verificar(req.body?.token); }));

  // Daqui em diante, só com sessão de jogador.
  r.use((req, _res, next) => {
    contas.sessao(req.headers.cookie, 'jogador').then((s) => {
      if (!s) throw new Erro('Entre na sua conta para continuar.', 401, 'sessao');
      (req as Req).sessao = s;
      if (req.method !== 'GET') limite.consumir(`acao:${s.usuario.id}`, 240, 60_000);
      next();
    }).catch(next);
  });
  r.post('/sair', rota(async (req, res) => {
    await b.q('delete from sessoes where id = $1', [req.sessao.id]);
    ctx.derrubar(req.sessao.id, req.sessao.usuario.id);
    res.clearCookie(contas.cookie('jogador'), { path: '/' });
  }));
  r.get('/eu', rota(async (req) => {
    const u = req.sessao.usuario;
    const [n] = await b.q('select count(*)::int as n from notificacoes where usuario_id = $1 and not lida', [u.id]);
    return { ...eu(u), saldo: await saldoDe(b, u.id), naoLidas: n.n, onde: arena.ondeEsta(u.id),
      favoritos: (await b.q('select jogo from favoritos where usuario_id = $1', [u.id])).map((f) => f.jogo) };
  }));

  // Lobby, favoritos, notificações
  r.get('/lobby', rota(async () => ({ salas: arena.listaSalas(), partidas: arena.listaPartidas() })));
  r.put('/favoritos/:jogo', rota(async (req) => {
    const j = jogoDe(req.params.jogo);
    if (req.body?.favorito === true) await b.q('insert into favoritos values ($1,$2) on conflict do nothing', [req.sessao.usuario.id, j]);
    else await b.q('delete from favoritos where usuario_id = $1 and jogo = $2', [req.sessao.usuario.id, j]);
  }));
  r.get('/notificacoes', rota(async (req) => b.q('select id, texto, link, lida, criada_em from notificacoes where usuario_id = $1 order by id desc limit 50', [req.sessao.usuario.id])));
  r.post('/notificacoes/lidas', rota(async (req) => { await b.q('update notificacoes set lida = true where usuario_id = $1', [req.sessao.usuario.id]); }));

  // Salas
  r.post('/salas', rota(async (req) => {
    const d = req.body ?? {}, jogo = jogoDe(d.jogo), modo: Modo = d.modo === 'competitiva' ? 'competitiva' : 'amistosa';
    const s = await arena.criarSala(req.sessao.usuario, req.sessao.origem, { jogo, publica: d.publica === true, modo, entrada: numero(d.entrada, 'Entrada', 0, 1000), lugares: d.lugares ?? MOTORES[jogo].minJogadores });
    return arena.visaoSala(s);
  }));
  r.post('/salas/encontrar', rota(async (req) => { // primeira sala pública compatível ou uma nova
    const d = req.body ?? {}, jogo = jogoDe(d.jogo), modo: Modo = d.modo === 'competitiva' ? 'competitiva' : 'amistosa';
    const entrada = numero(d.entrada, 'Entrada', 0, 1000), lugares = d.lugares ?? MOTORES[jogo].minJogadores;
    const achada = arena.listaSalas().find((s) => s.jogo === jogo && s.modo === modo && s.entrada === entrada && s.lugares === lugares);
    const s = achada ? await arena.entrarSala(req.sessao.usuario, req.sessao.origem, achada.id)
      : await arena.criarSala(req.sessao.usuario, req.sessao.origem, { jogo, publica: true, modo, entrada, lugares });
    return arena.visaoSala(s);
  }));
  r.get('/salas/:id', rota(async (req) => arena.visaoSala(arena.acharSala(req.params.id))));
  r.post('/salas/:id/entrar', rota(async (req) => {
    limite.consumir(`sala:${req.sessao.usuario.id}`, 40, 60_000); // dificulta adivinhar códigos
    return arena.visaoSala(await arena.entrarSala(req.sessao.usuario, req.sessao.origem, req.params.id, req.body?.assento));
  }));
  r.post('/salas/:id/assento', rota(async (req) => arena.mudarAssento(req.sessao.usuario.id, req.params.id, numero(req.body?.assento, 'Lugar', 0, 3)) as any));
  r.post('/salas/:id/pronto', rota(async (req) => arena.marcarPronto(req.sessao.usuario.id, req.params.id, req.body?.pronto === true, req.body?.regras)));
  r.post('/salas/:id/sair', rota(async (req) => arena.sairSala(req.sessao.usuario.id, req.params.id) as any));
  r.post('/treino', rota(async (req) => ({ partidaId: await arena.treino(req.sessao.usuario, jogoDe(req.body?.jogo), req.body?.participantes) })));

  // Partidas e histórico
  r.get('/partidas/:id', rota(async (req) => arena.abrirPartida(req.params.id, req.sessao.usuario.id)));
  r.post('/partidas/:id/desistir', rota(async (req) => {
    if (req.body?.confirmo !== true) throw new Erro('Confirme a desistência.');
    await arena.desistir(req.params.id, req.sessao.usuario.id);
  }));
  r.get('/historico', rota(async (req) => {
    const q = req.query, filtros = ['x.usuario_id = $1', `p.status <> 'ativa'`], ps: unknown[] = [req.sessao.usuario.id];
    if (q.jogo) filtros.push(`p.jogo = $${ps.push(jogoDe(q.jogo))}`);
    if (q.treino === 'nao') filtros.push(`p.modo <> 'treino'`);
    return b.q(`${LISTA_PARTIDAS} where ${filtros.join(' and ')} order by p.criada_em desc limit 100`, ps);
  }));
  r.get('/historico/:id', rota(async (req) => {
    const u = req.sessao.usuario.id;
    const [p] = await b.q(`${LISTA_PARTIDAS} where x.usuario_id = $1 and p.id::text = $2`, [u, req.params.id]);
    if (!p) throw new Erro('Partida não encontrada.', 404);
    const eventos = await b.q('select versao, assento, tipo, textos, criado_em from eventos where partida_id = $1 order by id', [p.id]);
    const [denuncia] = await b.q('select status, motivo, parecer, criada_em from denuncias where partida_id = $1 and autor_id = $2', [p.id, u]);
    const creditos = await b.q('select t.tipo, l.valor from lancamentos l join transacoes t on t.chave = l.chave where t.partida_id = $1 and l.conta = $2 order by l.id', [p.id, conta(u)]);
    return { ...p, eventos, denuncia: denuncia ?? null, creditos };
  }));
  r.post('/historico/:id/denuncia', rota(async (req) => {
    const u = req.sessao.usuario.id, motivos = ['trapaca', 'conluio', 'abandono', 'conduta', 'falha'];
    if (!motivos.includes(req.body?.motivo)) throw new Erro('Escolha o motivo.');
    const [p] = await b.q(`select p.id from partidas p join participacoes x on x.partida_id = p.id where p.id::text = $1 and x.usuario_id = $2 and p.status <> 'ativa'`, [req.params.id, u]);
    if (!p) throw new Erro('Partida não encontrada.', 404);
    const [d] = await b.q('insert into denuncias(partida_id, autor_id, motivo, detalhe) values ($1,$2,$3,$4) on conflict do nothing returning id', [p.id, u, req.body.motivo, texto(req.body.detalhe, 'Descrição', 10, 1000)]);
    if (!d) throw new Erro('Você já denunciou esta partida.', 409);
  }));

  // Ranking e perfis
  r.get('/ranking', rota(async (req) => {
    const jogo = req.query.jogo ? jogoDe(req.query.jogo) : null;
    return b.q(`select u.usuario, u.avatar, round(sum(c.elo * (c.v+c.d+c.e))::numeric / sum(c.v+c.d+c.e))::int as elo, sum(c.v)::int as v, sum(c.d)::int as d, sum(c.e)::int as e
      from classificacoes c join usuarios u on u.id = c.usuario_id where ($1::text is null or c.jogo = $1) and u.suspenso_em is null and u.perfil_publico
      group by u.id having sum(c.v+c.d+c.e) > 0 order by elo desc, v desc, u.id limit 100`, [jogo]);
  }));
  r.get('/perfis/:usuario', rota(async (req) => {
    const [u] = await b.q('select * from usuarios where usuario_chave = $1 and papel = $2', [req.params.usuario.toLowerCase(), 'jogador']);
    const meu = u?.id === req.sessao.usuario.id;
    if (!u || (!u.perfil_publico && !meu)) throw new Erro('Perfil não encontrado ou privado.', 404);
    const porJogo = await b.q(`select p.jogo, count(*)::int as partidas, count(*) filter (where x.resultado='vitoria')::int as v, count(*) filter (where x.resultado='derrota')::int as d,
      count(*) filter (where x.resultado='empate')::int as e from participacoes x join partidas p on p.id = x.partida_id
      where x.usuario_id = $1 and p.status = 'concluida' and p.modo <> 'treino' group by p.jogo`, [u.id]);
    const elos = await b.q('select jogo, elo from classificacoes where usuario_id = $1', [u.id]);
    return { usuario: u.usuario, nome: meu ? u.nome : null, avatar: u.avatar, contaTeste: u.conta_teste, criadoEm: u.criado_em, meu, porJogo, elos,
      favoritos: (await b.q('select jogo from favoritos where usuario_id = $1', [u.id])).map((f) => f.jogo),
      recentes: u.historico_publico || meu ? await b.q(`${LISTA_PARTIDAS} where x.usuario_id = $1 and p.status = 'concluida' and p.modo <> 'treino' order by p.criada_em desc limit 8`, [u.id]) : null };
  }));

  // Carteira de teste
  r.get('/carteira', rota(async (req) => {
    const id = req.sessao.usuario.id;
    return { saldo: await saldoDe(b, id), extrato: await b.q(`select l.id, t.tipo, l.valor, l.saldo_apos, t.criado_em, t.partida_id, p.jogo from lancamentos l join transacoes t on t.chave = l.chave
      left join partidas p on p.id = t.partida_id where l.conta = $1 order by l.id desc limit 200`, [conta(id)]) };
  }));
  r.post('/carteira/restaurar', rota(async (req) => {
    if (req.body?.confirmo !== true) throw new Erro('Confirme a restauração.');
    return { saldo: await restaurar(b, req.sessao.usuario.id) };
  }));

  // Configurações
  r.put('/perfil', rota(async (req) => {
    const d = req.body ?? {};
    await b.q('update usuarios set nome = $2, avatar = $3, perfil_publico = $4, historico_publico = $5 where id = $1',
      [req.sessao.usuario.id, texto(d.nome, 'Nome', 2, 60), numero(d.avatar, 'Avatar', 0, 11), d.perfilPublico === true, d.historicoPublico === true]);
  }));
  r.put('/senha', rota(async (req) => { limite.consumir(`senha:${req.sessao.usuario.id}`, 8, 600_000); await contas.trocarSenha(req.sessao, req.body?.atual, req.body?.nova); ctx.derrubar(null, req.sessao.usuario.id); }));
  r.get('/sessoes', rota(async (req) => (await b.q(`select id, navegador, criada_em, vista_em from sessoes where usuario_id = $1 and escopo = 'jogador' and expira_em > now() order by vista_em desc`, [req.sessao.usuario.id])).map((s) => ({ ...s, atual: s.id === req.sessao.id }))));
  r.delete('/sessoes/:id', rota(async (req) => {
    const id = Number(req.params.id), u = req.sessao.usuario.id;
    if (req.params.id === 'outras') await b.q('delete from sessoes where usuario_id = $1 and id <> $2', [u, req.sessao.id]);
    else if (Number.isInteger(id)) await b.q('delete from sessoes where usuario_id = $1 and id = $2', [u, id]);
    ctx.derrubar(null, u);
  }));
  r.post('/reenviar-verificacao', rota(async (req) => {
    limite.consumir(`reenv:${req.sessao.usuario.id}`, 3, 3600_000);
    if (!(await contas.pedirVerificacao(req.sessao.usuario.id, req.sessao.usuario.email))) throw new Erro('O envio de e-mails não está configurado neste ambiente.', 409);
  }));
  r.put('/limites', rota(async (req) => {
    const u = req.sessao.usuario, d = req.body ?? {}, atual = eu(u).limitePartidas;
    const novo = d.limitePartidas === null ? null : numero(d.limitePartidas, 'Limite de partidas', 1, 200);
    const lembrete = numero(d.lembreteMin, 'Lembrete', 0, 480), afrouxa = atual !== null && (novo === null || novo > atual);
    if (afrouxa) await b.q(`update usuarios set limite_partidas = $2, limite_novo = $3, limite_vigente_em = now() + interval '24 hours', lembrete_min = $4 where id = $1`, [u.id, atual, novo, lembrete]);
    else if (novo !== atual) await b.q('update usuarios set limite_partidas = $2, limite_novo = null, limite_vigente_em = null, lembrete_min = $3 where id = $1', [u.id, novo, lembrete]);
    else await b.q('update usuarios set lembrete_min = $2 where id = $1', [u.id, lembrete]);
    return { agendado: afrouxa };
  }));
  r.post('/pausa', rota(async (req) => {
    if (req.body?.confirmo !== true) throw new Erro('Confirme a pausa.');
    await b.q(`update usuarios set pausa_ate = greatest(coalesce(pausa_ate, now()), now() + $2 * interval '1 day') where id = $1`, [req.sessao.usuario.id, numero(req.body?.dias, 'Dias', 1, 30)]);
    arena.sairSala(req.sessao.usuario.id);
  }));

  // Suporte
  r.get('/chamados', rota(async (req) => b.q('select id, assunto, status, criado_em, atualizado_em from chamados where usuario_id = $1 order by atualizado_em desc', [req.sessao.usuario.id])));
  r.post('/chamados', rota(async (req) => {
    const u = req.sessao.usuario.id, assunto = texto(req.body?.assunto, 'Assunto', 3, 100), msg = texto(req.body?.texto, 'Mensagem', 10, 2000);
    limite.consumir(`chamado:${u}`, 10, 3600_000);
    return b.tx(async (c) => {
      const [ch] = await c.q('insert into chamados(usuario_id, assunto) values ($1,$2) returning id', [u, assunto]);
      await c.q('insert into mensagens(chamado_id, autor_id, equipe, texto) values ($1,$2,false,$3)', [ch.id, u, msg]);
      return ch;
    });
  }));
  const meuChamado = async (req: Req) => {
    const [c] = await b.q('select id, assunto, status, criado_em from chamados where id = $1 and usuario_id = $2', [Number(req.params.id) || 0, req.sessao.usuario.id]);
    if (!c) throw new Erro('Chamado não encontrado.', 404);
    return c;
  };
  r.get('/chamados/:id', rota(async (req) => ({ ...(await meuChamado(req)), mensagens: await b.q('select id, equipe, texto, criada_em from mensagens where chamado_id = $1 order by id', [Number(req.params.id)]) })));
  r.post('/chamados/:id/mensagens', rota(async (req) => {
    const c = await meuChamado(req);
    await b.q('insert into mensagens(chamado_id, autor_id, equipe, texto) values ($1,$2,false,$3)', [c.id, req.sessao.usuario.id, texto(req.body?.texto, 'Mensagem', 1, 2000)]);
    await b.q(`update chamados set status = 'aberto', atualizado_em = now() where id = $1`, [c.id]);
  }));

  // Campeonatos de demonstração (sem entrada nem prêmio)
  r.get('/campeonatos', rota(async (req) => b.q(`select c.id, c.nome, c.jogo, c.tamanho, c.status, c.criado_em, u.usuario as campeao, (select count(*)::int from inscricoes i where i.campeonato_id = c.id) as inscritos,
    exists(select 1 from inscricoes i where i.campeonato_id = c.id and i.usuario_id = $1) as inscrito from campeonatos c left join usuarios u on u.id = c.campeao_id order by c.id desc limit 50`, [req.sessao.usuario.id])));
  r.post('/campeonatos', rota(async (req) => {
    const u = req.sessao.usuario, jogo = jogoDe(req.body?.jogo);
    if (MOTORES[jogo].maxJogadores !== 2) throw new Erro('Campeonatos aceitam jogos de dois participantes.');
    if (![4, 8].includes(req.body?.tamanho)) throw new Erro('Escolha 4 ou 8 participantes.');
    if (u.suspenso_em) throw new Erro('Conta suspensa.', 403);
    limite.consumir(`camp:${u.id}`, 5, 3600_000);
    const nome = texto(req.body?.nome, 'Nome', 3, 50);
    return b.tx(async (c) => {
      const [k] = await c.q('insert into campeonatos(nome, jogo, tamanho, criador_id) values ($1,$2,$3,$4) returning id', [nome, jogo, req.body.tamanho, u.id]);
      await c.q('insert into inscricoes values ($1,$2)', [k.id, u.id]);
      return k;
    });
  }));
  r.get('/campeonatos/:id', rota(async (req) => {
    const id = Number(req.params.id) || 0;
    const [c] = await b.q('select c.*, u.usuario as campeao from campeonatos c left join usuarios u on u.id = c.campeao_id where c.id = $1', [id]);
    if (!c) throw new Erro('Campeonato não encontrado.', 404);
    return { ...c, inscritos: await b.q('select u.id, u.usuario, u.avatar from inscricoes i join usuarios u on u.id = i.usuario_id where campeonato_id = $1', [id]),
      confrontos: await b.q('select f.id, f.fase, f.posicao, f.a_id, f.b_id, f.vencedor_id, a.usuario as a, b.usuario as b from confrontos f join usuarios a on a.id = f.a_id join usuarios b on b.id = f.b_id where campeonato_id = $1 order by fase, posicao', [id]) };
  }));
  r.post('/campeonatos/:id/inscrever', rota(async (req) => {
    const id = Number(req.params.id) || 0, u = req.sessao.usuario;
    if (u.suspenso_em) throw new Erro('Conta suspensa.', 403);
    const avisar = await b.tx(async (c) => {
      const [k] = await c.q('select * from campeonatos where id = $1 for update', [id]);
      if (!k || k.status !== 'inscricoes') throw new Erro('Inscrições encerradas.', 409);
      await c.q('insert into inscricoes values ($1,$2) on conflict do nothing', [id, u.id]);
      const ins = await c.q('select usuario_id from inscricoes where campeonato_id = $1 order by gen_random_uuid()', [id]);
      if (ins.length < k.tamanho) return [];
      await c.q(`update campeonatos set status = 'andamento' where id = $1`, [id]);
      for (let i = 0; i < ins.length; i += 2)
        await c.q('insert into confrontos(campeonato_id, fase, posicao, a_id, b_id) values ($1,1,$2,$3,$4)', [id, i / 2, ins[i].usuario_id, ins[i + 1].usuario_id]);
      return ins.map((x) => ({ id: x.usuario_id as number, nome: k.nome }));
    });
    for (const a of avisar) await ctx.notificar(a.id, `As chaves de “${a.nome}” foram sorteadas.`, `/campeonatos/${id}`);
  }));
  r.post('/confrontos/:id/jogar', rota(async (req) => {
    const u = req.sessao.usuario;
    const [f] = await b.q('select f.*, c.jogo from confrontos f join campeonatos c on c.id = f.campeonato_id where f.id = $1 and f.vencedor_id is null', [Number(req.params.id) || 0]);
    if (!f || ![f.a_id, f.b_id].includes(u.id)) throw new Erro('Confronto indisponível.', 404);
    const aberta = [...arena.salas.values()].find((s) => s.confrontoId === f.id);
    if (aberta) return arena.visaoSala(await arena.entrarSala(u, req.sessao.origem, aberta.id));
    if ([...arena.vivas.values()].some((v) => v.confrontoId === f.id)) throw new Erro('O confronto já está em andamento.', 409);
    const s = await arena.criarSala(u, req.sessao.origem, { jogo: f.jogo, publica: false, modo: 'campeonato', entrada: 0, lugares: 2, reservada: [f.a_id, f.b_id], confrontoId: f.id });
    await ctx.notificar(f.a_id === u.id ? f.b_id : f.a_id, `@${u.usuario} está esperando você para o confronto do campeonato.`, `/campeonatos/${f.campeonato_id}`);
    return arena.visaoSala(s);
  }));
  return r;
}
