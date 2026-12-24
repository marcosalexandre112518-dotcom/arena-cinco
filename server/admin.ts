import { Router, type Request } from 'express';
import { ehJogo } from '../motores/index.ts';
import type { Contexto } from './api.ts';
import { rota } from './api.ts';
import { conferirRazao } from './carteira.ts';
import type { Papel, Sessao } from './contas.ts';
import { Erro, texto } from './erros.ts';

/** Permissões por função. Não existe permissão para mexer em resultado, baralho ou saldo. */
const PERMISSOES: Record<Exclude<Papel, 'jogador'>, string[]> = {
  moderador: ['painel', 'partidas', 'moderar', 'suporte'],
  admin: ['painel', 'partidas', 'moderar', 'suporte', 'conteudo', 'equipe', 'auditoria'],
};
type Req = Request & { sessao: Sessao };

export function rotasAdmin(ctx: Contexto): Router {
  const { b, contas, arena, limite } = ctx, r = Router();
  const auditar = (req: Req, acao: string, alvo: string, fundamento: string | null) =>
    b.q('insert into auditoria(autor_id, acao, alvo, fundamento) values ($1,$2,$3,$4)', [req.sessao.usuario.id, acao, alvo, fundamento]);
  const pode = (p: string) => (req: Request, _res: unknown, next: (e?: unknown) => void) =>
    next(PERMISSOES[(req as Req).sessao.usuario.papel as 'admin'].includes(p) ? undefined : new Erro('Sua função não permite esta ação.', 403, 'permissao'));

  r.post('/entrar', rota(async (req, res) => {
    limite.consumir(`adm:${contas.origem(req)}`, 10, 600_000);
    limite.consumir(`adm:${String(req.body?.login).toLowerCase()}`, 6, 600_000);
    await contas.entrar(req.body, 'admin', req, res);
  }));
  r.use((req, _res, next) => {
    contas.sessao(req.headers.cookie, 'admin').then((s) => {
      if (!s) throw new Erro('Acesso restrito à equipe.', 401, 'sessao');
      (req as unknown as Req).sessao = s;
      next();
    }).catch(next);
  });
  r.post('/sair', rota(async (req, res) => { await b.q('delete from sessoes where id = $1', [req.sessao.id]); res.clearCookie(contas.cookie('admin'), { path: '/' }); }));
  r.get('/eu', rota(async (req) => ({ usuario: req.sessao.usuario.usuario, papel: req.sessao.usuario.papel, permissoes: PERMISSOES[req.sessao.usuario.papel as 'admin'] })));

  r.get('/painel', pode('painel'), rota(async () => {
    const [t] = await b.q(`select (select count(*)::int from usuarios where papel='jogador') as usuarios, (select count(*)::int from partidas where status='concluida') as concluidas,
      (select count(*)::int from partidas where status='cancelada') as canceladas, (select count(*)::int from denuncias where status='aberta') as denuncias,
      (select count(*)::int from chamados where status='aberto') as chamados, (select count(*)::int from sinais where tipo='abandono') as abandonos`);
    const m = process.memoryUsage();
    return { ...t, salas: arena.salas.size, partidasAtivas: arena.vivas.size, conectados: arena.conexoes.size, desconexoes: arena.desconexoes,
      porJogo: await b.q(`select jogo, count(*)::int as total, count(*) filter (where modo='treino')::int as treino, count(*) filter (where status='cancelada')::int as canceladas,
        coalesce(round(avg(extract(epoch from terminada_em - criada_em)) filter (where status='concluida'))::int, 0) as duracao_media from partidas group by jogo order by total desc`),
      sistema: { ativoHaS: Math.round(process.uptime()), memoriaMb: Math.round(m.rss / 1048576), banco: b.tipo }, razao: await conferirRazao(b) };
  }));

  r.get('/partidas', pode('partidas'), rota(async (req) => b.q(`select p.id, p.jogo, p.modo, p.entrada, p.status, p.motivo, p.criada_em, p.terminada_em,
      (select string_agg(coalesce(x.robo, u.usuario), ', ' order by x.assento) from participacoes x left join usuarios u on u.id = x.usuario_id where x.partida_id = p.id) as participantes
      from partidas p where ($1::text is null or p.id::text = $1) order by p.criada_em desc limit 100`, [req.query.id || null])));
  r.get('/partidas/:id', pode('partidas'), rota(async (req) => {
    const [p] = await b.q('select * from partidas where id::text = $1', [req.params.id]);
    if (!p) throw new Erro('Partida não encontrada.', 404);
    const encerrada = p.status !== 'ativa';
    await auditar(req, 'consultou partida', p.id, null);
    // Com a partida em andamento, a equipe também não vê cartas nem frotas.
    return { id: p.id, jogo: p.jogo, regras: p.regras, modo: p.modo, entrada: p.entrada, status: p.status, motivo: p.motivo, resultado: p.resultado, criada_em: p.criada_em, terminada_em: p.terminada_em,
      participantes: await b.q('select x.assento, coalesce(x.robo, u.usuario) as usuario, x.usuario_id, x.resultado, x.premio, x.elo_antes, x.elo_depois from participacoes x left join usuarios u on u.id = x.usuario_id where partida_id = $1 order by assento', [p.id]),
      eventos: (await b.q('select id, versao, assento, tipo, acao, textos, criado_em from eventos where partida_id = $1 order by id', [p.id])).map((e) => (encerrada ? e : { ...e, acao: null })),
      estadoFinal: encerrada ? p.estado : null, sinais: await b.q('select tipo, detalhe, criado_em from sinais where partida_id = $1 order by id', [p.id]) };
  }));

  r.get('/usuarios', pode('moderar'), rota(async (req) => b.q(`select u.id, u.nome, u.usuario, u.papel, u.conta_teste, u.suspenso_em, u.suspenso_motivo, u.criado_em,
      (select count(*)::int from participacoes x where x.usuario_id = u.id) as partidas, (select count(*)::int from sinais s where s.usuario_id = u.id) as sinais
      from usuarios u where $1::text = '' or u.usuario_chave like '%' || $1 || '%' order by u.id desc limit 100`, [String(req.query.busca ?? '').toLowerCase().replace(/[%_\\]/g, '\\$&')])));
  r.post('/usuarios/:id/suspensao', pode('moderar'), rota(async (req) => {
    const id = Number(req.params.id) || 0, fundamento = texto(req.body?.fundamento, 'Fundamento', 10, 500), suspender = req.body?.suspender === true;
    const [u] = await b.q('select usuario, papel from usuarios where id = $1', [id]);
    if (!u) throw new Erro('Usuário não encontrado.', 404);
    if (u.papel !== 'jogador') throw new Erro('Contas da equipe são tratadas em Equipe.', 409);
    await b.tx(async (c) => {
      await c.q(`update usuarios set suspenso_em = case when $2 then now() end, suspenso_motivo = case when $2 then $3 end where id = $1`, [id, suspender, fundamento]);
      await c.q('insert into auditoria(autor_id, acao, alvo, fundamento) values ($1,$2,$3,$4)', [req.sessao.usuario.id, suspender ? 'suspendeu conta' : 'reativou conta', u.usuario, fundamento]);
    });
    if (suspender) arena.sairSala(id);
    await ctx.notificar(id, suspender ? `Sua conta foi suspensa: ${fundamento} Você pode contestar pelo Suporte.` : 'Sua conta foi reativada.', '/suporte');
  }));
  r.get('/sinais', pode('moderar'), rota(async () => b.q('select s.id, s.tipo, s.detalhe, s.partida_id, s.criado_em, u.usuario from sinais s left join usuarios u on u.id = s.usuario_id order by s.id desc limit 100')));
  r.get('/denuncias', pode('moderar'), rota(async () => b.q(`select d.*, u.usuario as autor, p.jogo from denuncias d join usuarios u on u.id = d.autor_id join partidas p on p.id = d.partida_id order by d.status, d.id desc limit 100`)));
  r.post('/denuncias/:id', pode('moderar'), rota(async (req) => {
    const st = req.body?.status, parecer = texto(req.body?.parecer, 'Parecer', 10, 1000);
    if (!['procedente', 'improcedente'].includes(st)) throw new Erro('Conclusão inválida.');
    const [d] = await b.q(`update denuncias set status = $2, parecer = $3, resolvida_em = now() where id = $1 and status = 'aberta' returning autor_id, partida_id`, [Number(req.params.id) || 0, st, parecer]);
    if (!d) throw new Erro('Denúncia não encontrada ou já concluída.', 404);
    await auditar(req, `concluiu denúncia como ${st}`, d.partida_id, parecer);
    await ctx.notificar(d.autor_id, 'Sua denúncia foi analisada. Veja o parecer na partida.', `/historico/${d.partida_id}`);
  }));

  r.get('/chamados', pode('suporte'), rota(async () => b.q(`select c.id, c.assunto, c.status, c.atualizado_em, u.usuario from chamados c join usuarios u on u.id = c.usuario_id order by c.status, c.atualizado_em desc limit 100`)));
  r.get('/chamados/:id', pode('suporte'), rota(async (req) => b.q('select id, equipe, texto, criada_em from mensagens where chamado_id = $1 order by id', [Number(req.params.id) || 0])));
  r.post('/chamados/:id', pode('suporte'), rota(async (req) => {
    const [c] = await b.q('update chamados set status = $2, atualizado_em = now() where id = $1 returning id, usuario_id', [Number(req.params.id) || 0, req.body?.encerrar === true ? 'encerrado' : 'respondido']);
    if (!c) throw new Erro('Chamado não encontrado.', 404);
    await b.q('insert into mensagens(chamado_id, autor_id, equipe, texto) values ($1,$2,true,$3)', [c.id, req.sessao.usuario.id, texto(req.body?.texto, 'Resposta', 2, 2000)]);
    await auditar(req, 'respondeu chamado', String(c.id), null);
    await ctx.notificar(c.usuario_id, 'O suporte respondeu seu chamado.', '/suporte');
  }));

  r.get('/conteudo', pode('conteudo'), rota(async () => ({ jogos: await b.q('select * from jogos order by jogo'), avisos: await b.q('select * from avisos order by id desc limit 20'),
    regras: await b.q('select jogo, versao, codigo, publicada_em from regras_versoes order by publicada_em desc, jogo') })));
  r.put('/jogos/:jogo', pode('conteudo'), rota(async (req) => {
    if (!ehJogo(req.params.jogo)) throw new Erro('Jogo inválido.');
    const ativo = req.body?.ativo === true, f = texto(req.body?.fundamento, 'Fundamento', 5, 300);
    await b.q('update jogos set ativo = $2 where jogo = $1', [req.params.jogo, ativo]);
    await auditar(req, ativo ? 'reabriu jogo' : 'colocou jogo em manutenção', req.params.jogo, f);
  }));
  r.post('/avisos', pode('conteudo'), rota(async (req) => { const t = texto(req.body?.texto, 'Aviso', 5, 200); await b.q('insert into avisos(texto) values ($1)', [t]); await auditar(req, 'publicou aviso', t, null); }));
  r.delete('/avisos/:id', pode('conteudo'), rota(async (req) => { await b.q('update avisos set ativo = false where id = $1', [Number(req.params.id) || 0]); await auditar(req, 'retirou aviso', req.params.id, null); }));

  r.get('/equipe', pode('equipe'), rota(async () => b.q(`select id, nome, usuario, papel, criado_em from usuarios where papel <> 'jogador' order by id`)));
  r.post('/equipe', pode('equipe'), rota(async (req) => {
    const papel = req.body?.papel === 'admin' ? 'admin' : 'moderador';
    const id = await contas.cadastrar(req.body, { papel });
    await auditar(req, `criou conta de ${papel}`, String(req.body.usuario), null);
    return { id };
  }));
  r.get('/auditoria', pode('auditoria'), rota(async () => b.q('select a.id, a.acao, a.alvo, a.fundamento, a.criado_em, u.usuario as autor from auditoria a left join usuarios u on u.id = a.autor_id order by a.id desc limit 200')));
  r.use((_req, _res, next) => next(new Erro('Endereço não encontrado.', 404)));
  return r;
}
