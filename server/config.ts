import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const RAIZ = resolve(import.meta.dirname, '..');
if (existsSync(join(RAIZ, '.env'))) process.loadEnvFile(join(RAIZ, '.env'));
const env = process.env;

export function lerConfig() {
  const dados = resolve(RAIZ, env.PASTA_DADOS || 'dados');
  const pct = Number(env.COMISSAO_EXEMPLO_PCT ?? 10);
  if (!Number.isInteger(pct) || pct < 0 || pct > 50) throw new Error('COMISSAO_EXEMPLO_PCT deve ser inteiro de 0 a 50.');
  return {
    porta: Number(env.PORTA || env.PORT || 4600),
    dados,
    databaseUrl: env.DATABASE_URL || '',
    marca: env.MARCA_NOME || 'Arena Cinco',
    comissaoPct: pct,
    smtpUrl: env.SMTP_URL || '',
    remetente: env.EMAIL_REMETENTE || '',
    urlPublica: env.URL_PUBLICA || env.RENDER_EXTERNAL_URL || '',
    cookieSeguro: env.COOKIE_SEGURO === 'sim',
    confiarProxy: env.CONFIAR_PROXY === 'sim',
    contasTeste: env.CONTAS_TESTE !== 'nao',
    adminSenha: env.ADMIN_SENHA || '',
    segredo: env.SEGREDO || segredoLocal(dados),
    // Encurtados só nos testes automatizados.
    fatorTempo: 1,
    atrasoRobo: 900,
    esperarAnimacao: true,
    limitarTaxa: true,
  };
}
export type Config = ReturnType<typeof lerConfig>;

function segredoLocal(dados: string): string {
  const arq = join(dados, 'segredo.txt');
  if (existsSync(arq)) return readFileSync(arq, 'utf8').trim();
  mkdirSync(dados, { recursive: true });
  const s = randomBytes(32).toString('hex');
  writeFileSync(arq, s, { mode: 0o600 });
  return s;
}
