import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { ROBOS } from '../motores/robos.ts';
import { MOTORES } from '../motores/index.ts';
import type { IdJogo } from '../motores/tipos.ts';
import { criarServidor } from '../server/app.ts';
import { abrirBanco, type Banco } from '../server/banco.ts';
import type { Config } from '../server/config.ts';
import type { Contas } from '../server/contas.ts';
import { semente } from './util.ts';

export const SENHA = 'senha-de-teste-42';
export const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function ate(cond: () => unknown, ms = 8000, msg = 'condição não atingida') {
  const fim = Date.now() + ms;
  while (!(await cond())) { if (Date.now() > fim) throw new Error(msg); await espera(10); }
}
/** Banco vazio: PGlite em memória ou, com TESTE_DATABASE_URL, um banco novo no Postgres. */
export async function bancoDeTeste(): Promise<Banco> {
  const base = process.env.TESTE_DATABASE_URL;
  if (!base) return abrirBanco({});
  const pg = (await import('pg')).default, nome = `t_${randomBytes(6).toString('hex')}`, c = new pg.Client({ connectionString: base });
  await c.connect();
  await c.query(`create database ${nome}`);
  await c.end();
  const u = new URL(base);
  u.pathname = `/${nome}`;
  return abrirBanco({ url: u.href });
}
export async function subir(extra: Partial<Config> = {}, banco?: Banco, enviar: Contas['enviar'] = null) {
  const b = banco ?? (await bancoDeTeste());
  const cfg: Config = { porta: 0, dados: '', databaseUrl: '', marca: 'Teste', comissaoPct: 10, smtpUrl: '', remetente: '', urlPublica: 'http://teste', cookieSeguro: false,
    confiarProxy: false, contasTeste: false, adminSenha: '', segredo: 'x', fatorTempo: 1, atrasoRobo: 1, esperarAnimacao: false, limitarTaxa: false, ...extra };
  const s = await criarServidor(b, cfg, enviar);
  await new Promise<void>((ok) => s.http.listen(0, ok));
  return { ...s, b, url: `http://localhost:${(s.http.address() as AddressInfo).port}` };
}
export type Srv = Awaited<ReturnType<typeof subir>>;

export class Cliente {
  url: string; usuario: string; cookie = ''; id = 0; s!: Socket; visao: any = null; recebido: string[] = []; partidaId = '';
  constructor(url: string, usuario: string) { this.url = url; this.usuario = usuario; }
  async bruto(caminho: string, metodo = 'GET', corpo?: unknown, cab: Record<string, string> = {}) {
    const r = await fetch(`${this.url}/api${caminho}`, { method: metodo, headers: { 'content-type': 'application/json', cookie: this.cookie, ...cab }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).filter((x) => !x.endsWith('='));
    if (c.length) this.cookie = c.join('; ');
    return { status: r.status, corpo: (await r.json()) as any };
  }
  async api(caminho: string, metodo = 'GET', corpo?: unknown) {
    const r = await this.bruto(caminho, metodo, corpo);
    if (r.status >= 400) throw Object.assign(new Error(r.corpo.erro), { status: r.status, codigo: r.corpo.codigo });
    return r.corpo;
  }
  async cadastrar() {
    await this.api('/cadastro', 'POST', { nome: 'Pessoa Teste', usuario: this.usuario, email: `${this.usuario}@exemplo.invalid`, senha: SENHA, aceite: true });
    this.id = (await this.api('/eu')).id;
    await this.conectar();
    return this;
  }
  async conectar() {
    this.s = io(this.url, { extraHeaders: { cookie: this.cookie }, transports: ['websocket'], forceNew: true, reconnection: false });
    this.s.on('partida', (v) => {
      this.recebido.push(JSON.stringify(v));
      if (!this.visao || v.id !== this.visao.id || v.versao >= this.visao.versao) this.visao = v;
    });
    this.s.on('partida-iniciada', (p) => { this.partidaId = p.partidaId; });
    await new Promise<void>((ok, erro) => { this.s.once('connect', ok); this.s.once('connect_error', erro); });
  }
  enviar(acao: unknown, versao = this.visao.versao, acaoId: string = randomUUID(), partidaId = this.visao.id): Promise<any> {
    return this.s.emitWithAck('acao', { partidaId, acaoId, versao, acao });
  }
  saldo = async () => (await this.api('/carteira')).saldo as number;
}
export const jogadores = (url: string, nomes: string[]) => Promise.all(nomes.map((n) => new Cliente(url, n).cadastrar()));

export async function comecar(jogo: IdJogo, cs: Cliente[], o: object = { modo: 'amistosa', entrada: 0 }) {
  const s = await cs[0].api('/salas', 'POST', { jogo, publica: false, lugares: cs.length, ...o });
  for (const c of cs.slice(1)) await c.api(`/salas/${s.id}/entrar`, 'POST', {});
  await Promise.all(cs.map((c) => c.api(`/salas/${s.id}/pronto`, 'POST', { pronto: true, regras: MOTORES[jogo].versao })));
  await ate(() => cs.every((c) => c.visao?.status === 'ativa' && c.visao.id === cs[0].visao?.id));
  return cs[0].visao.id as string;
}
/** Cada cliente decide só com a própria visão, pela rede, até o fim. */
export async function jogarAteOFim(cs: Cliente[], s = 1, limite = 3000) {
  const r = semente(s);
  for (let i = 0; i < limite; i++) {
    if (cs.every((c) => c.visao.status !== 'ativa')) return cs[0].visao;
    const max = Math.max(...cs.map((c) => c.visao.versao));
    const c = cs.find((x) => x.visao.versao === max && x.visao.status === 'ativa' && x.visao.vez.includes(x.visao.assento));
    if (!c) { await espera(2); continue; }
    const v = c.visao, res = await c.enviar(ROBOS[v.jogo as IdJogo](v.estado, v.assento, r));
    if (!res.ok) throw new Error(`${v.jogo}: ${res.erro}`);
    await ate(() => c.visao.versao > v.versao);
  }
  throw new Error('partida não terminou');
}
