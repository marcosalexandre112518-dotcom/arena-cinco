/** Recria as senhas das contas fictícias. Rode com o servidor parado se estiver usando o banco embutido. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirBanco } from './banco.ts';
import { lerConfig } from './config.ts';
import { Contas, criarContasTeste } from './contas.ts';

const cfg = lerConfig();
if (!cfg.contasTeste) throw new Error('CONTAS_TESTE=nao: contas fictícias desativadas neste ambiente.');
const b = await abrirBanco({ url: cfg.databaseUrl, pasta: cfg.dados });
const arq = join(cfg.dados, 'contas-teste.txt');
writeFileSync(arq, await criarContasTeste(b, new Contas(b, cfg, null)), { mode: 0o600 });
await b.fechar();
console.log(`Senhas renovadas em ${arq}`);
