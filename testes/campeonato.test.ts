import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ate, Cliente, espera, jogadores, subir, type Srv } from './servidor-util.ts';

let s: Srv, cs: Cliente[];
before(async () => { s = await subir(); cs = await jogadores(s.url, ['ana', 'bia', 'caio', 'davi']); });
after(async () => { cs.forEach((c) => c.s.close()); await s.fechar(); await s.b.fechar(); });

test('campeonato de 4 pessoas: chaves, avanço e campeão', async () => {
  const { id } = await cs[0].api('/campeonatos', 'POST', { nome: 'Copa Teste', jogo: 'naval', tamanho: 4 });
  for (const c of cs.slice(1)) await c.api(`/campeonatos/${id}/inscrever`, 'POST', {});
  await assert.rejects(cs[0].api(`/campeonatos/${id}/inscrever`, 'POST', {}), /encerradas/);
  for (const fase of [1, 2]) {
    const k = await cs[0].api(`/campeonatos/${id}`);
    for (const f of k.confrontos.filter((x: any) => x.fase === fase)) {
      const [a, b] = [f.a_id, f.b_id].map((x) => cs.find((c) => c.id === x)!), fora = cs.find((c) => c !== a && c !== b)!;
      const sala = await a.api(`/confrontos/${f.id}/jogar`, 'POST', {});
      await assert.rejects(fora.api(`/salas/${sala.id}/entrar`, 'POST', {}), /reservada/);
      await b.api(`/confrontos/${f.id}/jogar`, 'POST', {});
      for (const c of [a, b]) await c.api(`/salas/${sala.id}/pronto`, 'POST', { pronto: true, regras: sala.regras });
      await ate(() => a.visao.status === 'ativa' && a.visao.id === b.visao.id);
      await b.api(`/partidas/${b.visao.id}/desistir`, 'POST', { confirmo: true });
      await ate(() => a.visao.status === 'concluida');
    }
  }
  const k = await cs[0].api(`/campeonatos/${id}`);
  assert.equal(k.status, 'concluido');
  assert.equal(k.campeao, cs.find((c) => c.id === k.confrontos.at(-1).a_id)!.usuario);
  await espera(20);
});
