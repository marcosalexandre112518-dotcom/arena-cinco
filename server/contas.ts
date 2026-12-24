import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Banco } from './banco.ts';
import { creditoInicial } from './carteira.ts';
import type { Config } from './config.ts';
import { Erro, texto } from './erros.ts';

export type Papel = 'jogador' | 'moderador' | 'admin';
export type Usuario = {
  id: number; nome: string; usuario: string; email: string; papel: Papel; avatar: number; conta_teste: boolean; email_verificado_em: Date | null;
  perfil_publico: boolean; historico_publico: boolean; limite_partidas: number | null; limite_novo: number | null; limite_vigente_em: Date | null;
  lembrete_min: number; pausa_ate: Date | null; suspenso_em: Date | null; suspenso_motivo: string | null; criado_em: Date;
};
export type Sessao = { id: number; usuario: Usuario; escopo: 'jogador' | 'admin'; origem: string };

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const derivar = (senha: string, sal: Buffer) => new Promise<Buffer>((ok, erro) =>
  scrypt(senha.normalize('NFKC'), sal, 64, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? erro(e) : ok(k))));
export async function cifrarSenha(senha: string) {
  const sal = randomBytes(16);
  return `scrypt$${sal.toString('hex')}$${(await derivar(senha, sal)).toString('hex')}`;
}
export async function conferirSenha(senha: string, guardada: string) {
  const [, sal, k] = guardada.split('$');
  return timingSafeEqual(await derivar(senha, Buffer.from(sal, 'hex')), Buffer.from(k, 'hex'));
}
export function validarSenha(v: unknown, usuario: string): string {
  if (typeof v !== 'string' || v.length < 10 || v.length > 128) throw new Erro('Senha: use de 10 a 128 caracteres.');
  if (v.toLowerCase().includes(usuario.toLowerCase()) || new Set(v).size < 5) throw new Erro('Senha fraca: evite repetir caracteres ou usar seu nome de usuário.');
  return v;
}

/** Limite simples por chave, em memória. */
export class Limitador {
  private m = new Map<string, { n: number; ate: number }>();
  ativo: boolean;
  constructor(ativo: boolean) { this.ativo = ativo; }
  consumir(chave: string, max: number, janelaMs: number) {
    if (!this.ativo) return;
    const agora = Date.now(), r = this.m.get(chave);
    if (this.m.size > 20000) for (const [k, v] of this.m) if (v.ate < agora) this.m.delete(k);
    if (!r || r.ate < agora) { this.m.set(chave, { n: 1, ate: agora + janelaMs }); return; }
    if (++r.n > max) throw new Erro('Muitas tentativas. Aguarde alguns minutos.', 429, 'limite');
  }
}

export class Contas {
  b: Banco; cfg: Config; enviar: ((para: string, link: string) => Promise<void>) | null;
  constructor(b: Banco, cfg: Config, enviar: Contas['enviar']) { this.b = b; this.cfg = cfg; this.enviar = enviar; }

  async cadastrar(d: any, extra: { papel?: Papel; teste?: boolean } = {}): Promise<number> {
    const nome = texto(d?.nome, 'Nome', 2, 60), usuario = texto(d?.usuario, 'Nome de usuário', 3, 20), email = texto(d?.email, 'E-mail', 5, 120).toLowerCase();
    if (!/^[a-zA-Z0-9_]+$/.test(usuario)) throw new Erro('Nome de usuário: use letras sem acento, números e _.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Erro('E-mail inválido.');
    const senha = await cifrarSenha(validarSenha(d?.senha, usuario));
    const id = await this.b.tx(async (c) => {
      const [u] = await c.q(`insert into usuarios(nome, usuario, usuario_chave, email, senha, papel, conta_teste, avatar)
        values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing returning id`,
        [nome, usuario, usuario.toLowerCase(), email, senha, extra.papel ?? 'jogador', extra.teste ?? false, randomBytes(1)[0] % 12]);
      if (!u) throw new Erro('Nome de usuário ou e-mail já cadastrado.', 409);
      if (!extra.papel) await creditoInicial(c, u.id);
      return u.id as number;
    });
    if (!extra.teste) await this.pedirVerificacao(id, email).catch((e) => console.error('Falha ao enviar e-mail:', e.message));
    return id;
  }

  async pedirVerificacao(id: number, email: string) {
    if (!this.enviar) return false;
    const t = randomBytes(24).toString('base64url');
    await this.b.q(`insert into verificacoes values ($1,$2, now() + interval '24 hours')`, [hash(t), id]);
    await this.enviar(email, `${this.cfg.urlPublica}/verificar-email?token=${t}`);
    return true;
  }
  async verificar(token: unknown) {
    const [r] = await this.b.q('delete from verificacoes where token = $1 and expira_em > now() returning usuario_id', [hash(String(token))]);
    if (!r) throw new Erro('Link inválido ou vencido.');
    await this.b.q('update usuarios set email_verificado_em = now() where id = $1', [r.usuario_id]);
  }

  origem(req: { ip?: string }) { return createHmac('sha256', this.cfg.segredo).update(req.ip ?? '').digest('hex').slice(0, 16); }

  async entrar(d: any, escopo: 'jogador' | 'admin', req: Request, res: Response) {
    const login = String(d?.login ?? '').trim().toLowerCase(), senha = String(d?.senha ?? '');
    const [u] = await this.b.q('select * from usuarios where usuario_chave = $1 or email = $1', [login]);
    // Sem usuário, calcula do mesmo jeito para não revelar pela demora que a conta não existe.
    const ok = await conferirSenha(senha, u?.senha ?? `scrypt$${'00'.repeat(16)}$${'00'.repeat(64)}`);
    if (!u || !ok || (escopo === 'admin' && u.papel === 'jogador')) throw new Erro('Usuário ou senha incorretos.', 401);
    if (escopo === 'jogador' && u.papel !== 'jogador') throw new Erro('Contas da equipe não jogam. Use o acesso administrativo.', 403);
    if (escopo === 'admin') await this.b.q('insert into auditoria(autor_id, acao) values ($1,$2)', [u.id, 'entrou no painel']);
    await this.abrirSessao(u.id, escopo, req, res);
    return u.id as number;
  }
  async abrirSessao(id: number, escopo: 'jogador' | 'admin', req: Request, res: Response) {
    const t = randomBytes(32).toString('base64url'), horas = escopo === 'admin' ? 8 : 24 * 14;
    await this.b.q(`insert into sessoes(token, usuario_id, escopo, navegador, origem, expira_em) values ($1,$2,$3,$4,$5, now() + $6 * interval '1 hour')`,
      [hash(t), id, escopo, descreverNavegador(req.headers['user-agent']), this.origem(req), horas]);
    res.cookie(this.cookie(escopo), t, { httpOnly: true, sameSite: 'strict', secure: this.cfg.cookieSeguro, maxAge: horas * 3600_000, path: '/' });
  }
  cookie = (escopo: string) => (escopo === 'admin' ? 'arena_adm' : 'arena');

  async sessao(cookies: string | undefined, escopo: 'jogador' | 'admin'): Promise<Sessao | null> {
    const nome = this.cookie(escopo) + '=';
    const t = cookies?.split(';').map((x) => x.trim()).find((x) => x.startsWith(nome))?.slice(nome.length);
    if (!t) return null;
    const [r] = await this.b.q(`select s.id as sessao_id, s.origem, s.vista_em, u.* from sessoes s join usuarios u on u.id = s.usuario_id
      where s.token = $1 and s.escopo = $2 and s.expira_em > now()`, [hash(t), escopo]);
    if (!r || (escopo === 'admin' && r.papel === 'jogador')) return null;
    const { senha: _s, sessao_id, origem, vista_em, usuario_chave: _c, ...usuario } = r;
    if (Date.now() - +vista_em > 60_000) await this.b.q('update sessoes set vista_em = now() where id = $1', [sessao_id]);
    return { id: sessao_id, usuario, escopo, origem };
  }

  async trocarSenha(s: Sessao, atual: unknown, nova: unknown) {
    const [u] = await this.b.q('select senha from usuarios where id = $1', [s.usuario.id]);
    if (!(await conferirSenha(String(atual ?? ''), u.senha))) throw new Erro('Senha atual incorreta.', 403);
    const h = await cifrarSenha(validarSenha(nova, s.usuario.usuario));
    await this.b.tx(async (c) => {
      await c.q('update usuarios set senha = $2 where id = $1', [s.usuario.id, h]);
      await c.q('delete from sessoes where usuario_id = $1 and id <> $2', [s.usuario.id, s.id]);
    });
  }
}

export function descreverNavegador(ua = ''): string {
  const n = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const s = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'sistema desconhecido';
  return `${n} em ${s}`;
}

/** Contas fictícias. As senhas são sorteadas e gravadas só em dados/contas-teste.txt. */
export const NOMES_TESTE = [['Ana Teste', 'ana_teste'], ['Bruno Teste', 'bruno_teste'], ['Carla Teste', 'carla_teste'], ['Diego Teste', 'diego_teste']] as const;
export async function criarContasTeste(b: Banco, contas: Contas) {
  const linhas = ['Contas fictícias do ambiente de demonstração. Não use em produção.', ''];
  const lista: [string, string, Papel | undefined][] = [...NOMES_TESTE.map(([n, u]) => [n, u, undefined] as [string, string, undefined]),
    ['Moderação Teste', 'moderacao', 'moderador'], ['Administração Teste', 'administracao', 'admin']];
  for (const [nome, usuario, papel] of lista) {
    const senha = `${randomBytes(3).toString('hex')}-${randomBytes(3).toString('hex')}`;
    const [u] = await b.q('select id from usuarios where usuario_chave = $1', [usuario]);
    if (u) {
      await b.q('update usuarios set senha = $2 where id = $1', [u.id, await cifrarSenha(senha)]);
      await b.q('delete from sessoes where usuario_id = $1', [u.id]);
    } else await contas.cadastrar({ nome, usuario, email: `${usuario}@exemplo.invalid`, senha }, { papel, teste: true });
    linhas.push(`${papel ? '/admin  ' : '/entrar '} ${usuario.padEnd(15)} ${senha}`);
  }
  return linhas.join('\n') + '\n';
}
