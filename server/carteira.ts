import { SALDO_INICIAL } from '../motores/politica.ts';
import type { Banco, Consulta } from './banco.ts';
import { Erro } from './erros.ts';

/** Contas: "u:<id>", "custodia" (entradas de partidas ativas), "plataforma" (comissão de exemplo) e "emissao" (origem dos créditos). */
export const conta = (usuarioId: number) => `u:${usuarioId}`;
type Movimento = { conta: string; valor: number };

/** Única porta de entrada para mexer em saldo. Devolve false se a chave já foi processada. */
export async function transferir(c: Consulta, chave: string, tipo: string, movs: Movimento[], partidaId: string | null = null): Promise<boolean> {
  const juntos = new Map<string, number>();
  for (const m of movs) {
    if (!Number.isSafeInteger(m.valor)) throw new Error('valor não inteiro na carteira');
    juntos.set(m.conta, (juntos.get(m.conta) ?? 0) + m.valor);
  }
  if ([...juntos.values()].reduce((a, b) => a + b, 0) !== 0) throw new Error('transação desequilibrada');
  const nova = await c.q('insert into transacoes(chave, tipo, partida_id) values ($1,$2,$3) on conflict do nothing returning chave', [chave, tipo, partidaId]);
  if (!nova.length) return false;
  for (const [ct, valor] of [...juntos].sort(([a], [b]) => (a < b ? -1 : 1))) { // ordem fixa evita impasse entre transações
    if (!valor) continue;
    await c.q('insert into carteiras(conta) values ($1) on conflict do nothing', [ct]);
    const [r] = await c.q(`update carteiras set saldo = saldo + $2 where conta = $1 and (saldo + $2 >= 0 or conta = 'emissao') returning saldo`, [ct, valor]);
    if (!r) throw new Erro('Saldo fictício insuficiente.', 409, 'saldo');
    await c.q('insert into lancamentos(chave, conta, valor, saldo_apos) values ($1,$2,$3,$4)', [chave, ct, valor, r.saldo]);
  }
  return true;
}
export const saldoDe = async (c: Consulta, id: number): Promise<number> =>
  (await c.q('select saldo from carteiras where conta = $1', [conta(id)]))[0]?.saldo ?? 0;

export const creditoInicial = (c: Consulta, id: number) =>
  transferir(c, `inicial:${id}`, 'credito_inicial', [{ conta: 'emissao', valor: -SALDO_INICIAL }, { conta: conta(id), valor: SALDO_INICIAL }]);

export const restaurar = (b: Banco, id: number) => b.tx(async (c) => {
  const [r] = await c.q('select saldo from carteiras where conta = $1 for update', [conta(id)]);
  if (r.saldo >= SALDO_INICIAL) throw new Erro(`A restauração serve para saldos abaixo de ${SALDO_INICIAL} moedas fictícias.`, 409);
  const [n] = await c.q('select coalesce(max(id),0)::int as n from lancamentos where conta = $1', [conta(id)]);
  const falta = SALDO_INICIAL - r.saldo;
  await transferir(c, `restauracao:${id}:${n.n}`, 'restauracao', [{ conta: 'emissao', valor: -falta }, { conta: conta(id), valor: falta }]);
  return SALDO_INICIAL;
});

/** Confere todo o razão. Usada nos testes e no painel administrativo. */
export async function conferirRazao(c: Consulta) {
  const [t] = await c.q('select coalesce(sum(saldo),0)::int as soma from carteiras');
  const tortas = await c.q('select chave from lancamentos group by chave having sum(valor) <> 0');
  const divergentes = await c.q(`select ct.conta from carteiras ct left join lancamentos l on l.conta = ct.conta group by ct.conta, ct.saldo having ct.saldo <> coalesce(sum(l.valor),0)`);
  const [cust] = await c.q(`select coalesce((select saldo from carteiras where conta='custodia'),0)::int as custodia,
    coalesce((select sum(p.entrada) from partidas p join participacoes x on x.partida_id = p.id where p.status='ativa'),0)::int as esperado`);
  return { ok: t.soma === 0 && !tortas.length && !divergentes.length && cust.custodia === cust.esperado, somaDasContas: t.soma,
    transacoesDesequilibradas: tortas.length, contasDivergentes: divergentes.length, ...cust };
}
