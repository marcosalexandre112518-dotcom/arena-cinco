import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Server } from 'socket.io';
import { rotasAdmin } from './admin.ts';
import { rotasApi, type Contexto } from './api.ts';
import { Arena } from './arena.ts';
import type { Banco } from './banco.ts';
import { RAIZ, type Config } from './config.ts';
import { Contas, Limitador, type Sessao } from './contas.ts';
import { Erro } from './erros.ts';

export async function criarServidor(b: Banco, cfg: Config, enviar: Contas['enviar'] = null) {
  const app = express(), http = createServer(app), limite = new Limitador(cfg.limitarTaxa), contas = new Contas(b, cfg, enviar);
  if (cfg.confiarProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const origemOk = (origin: string | undefined, host: string | undefined) => {
    if (!origin) return true;
    try { return new URL(origin).host === host; } catch { return false; }
  };
  const io = new Server(http, { serveClient: false, maxHttpBufferSize: 16_384, pingInterval: 10_000, pingTimeout: 8_000,
    allowRequest: (req, cb) => cb(null, origemOk(req.headers.origin, req.headers.host)) });
  const arena = new Arena(b, cfg, { usuario: (id, ev, d) => { io.to(`u:${id}`).emit(ev, d); }, todos: (ev, d) => { io.emit(ev, d); } });
  await arena.registrarRegras();

  const ctx: Contexto = { b, cfg, contas, arena, limite,
    async notificar(id, texto, link) {
      await b.q('insert into notificacoes(usuario_id, texto, link) values ($1,$2,$3)', [id, texto, link ?? null]);
      io.to(`u:${id}`).emit('notificacao', {});
    },
    /** Fecha conexões cuja sessão deixou de existir. */
    derrubar(_sessao, usuarioId) {
      void (async () => {
        const vivas = new Set((await b.q('select id from sessoes where usuario_id = $1', [usuarioId])).map((s) => s.id));
        for (const s of await io.in(`u:${usuarioId}`).fetchSockets()) if (!vivas.has(s.data.sessao.id)) s.disconnect(true);
      })().catch((e) => console.error('Falha ao encerrar conexões:', e));
    } };

  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'` });
    if (cfg.cookieSeguro) res.set('Strict-Transport-Security', 'max-age=31536000');
    if (req.method !== 'GET' && req.method !== 'HEAD' && !origemOk(req.headers.origin, req.headers.host)) return next(new Erro('Origem não permitida.', 403, 'origem'));
    next();
  });
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, express.json({ limit: '16kb' }));
  app.use('/api/admin', rotasAdmin(ctx));
  app.use('/api', rotasApi(ctx));
  app.use('/api', (_req, _res, next) => next(new Erro('Endereço não encontrado.', 404)));
  const dist = join(RAIZ, 'web', 'dist');
  app.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(dist, { index: false }));
  app.get('*', (_req, res) => {
    if (existsSync(join(dist, 'index.html'))) res.set('Cache-Control', 'no-cache').sendFile(join(dist, 'index.html'));
    else res.status(503).type('text').send('Interface não compilada. Execute: npm run build');
  });
  app.use((e: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (e instanceof Erro) return res.status(e.status).json({ erro: e.message, codigo: e.codigo });
    if (e?.type === 'entity.parse.failed' || e?.type === 'entity.too.large') return res.status(400).json({ erro: 'Requisição inválida.', codigo: 'invalido' });
    if (e?.status === 404) return res.status(404).end();
    console.error(e);
    res.status(500).json({ erro: 'Falha no servidor. Tente de novo.', codigo: 'interno' });
  });

  io.use((s, next) => {
    contas.sessao(s.handshake.headers.cookie, 'jogador').then((x) => { if (!x) return next(new Error('sessao')); s.data.sessao = x; next(); }).catch(() => next(new Error('interno')));
  });
  io.on('connection', (s) => {
    const sessao: Sessao = s.data.sessao, id = sessao.usuario.id;
    void s.join(`u:${id}`);
    arena.conectou(id);
    s.on('disconnect', () => arena.desconectou(id));
    s.on('acao', async (p: any, ack: unknown) => {
      if (typeof ack !== 'function') return;
      try {
        limite.consumir(`jogada:${id}`, 120, 30_000);
        ack({ ok: true, ...(await arena.agir(p?.partidaId, id, sessao.id, p)) });
      } catch (e) {
        if (!(e instanceof Erro)) console.error(e);
        ack({ ok: false, erro: e instanceof Erro ? e.message : 'Falha no servidor. Tente de novo.', codigo: e instanceof Erro ? e.codigo : 'interno' });
      }
    });
  });
  return { app, http, io, arena, contas, ctx,
    async fechar() { await arena.fechar(); await io.close(); if (http.listening) await new Promise((ok) => http.close(ok)); } };
}
