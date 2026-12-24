/** Testes pela interface: Chrome e Edge reais, servidor e banco descartáveis. Uso: e2e.ts [tabuleiro|cartas|telas|acoes] */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';
import { SENHA, subir } from './servidor-util.ts';

const parte = process.argv[2] ?? 'tudo', SAIDA = 'testes/saida';
mkdirSync(SAIDA, { recursive: true });
const s = await subir({ atrasoRobo: 60, esperarAnimacao: true }), erros: string[] = [];
const chrome = await chromium.launch({ channel: 'chrome' }), edge = await chromium.launch({ channel: 'msedge' });
const ok = (t: string) => console.log(`✔ ${t}`);

async function conta(b: Browser, usuario: string, celular = false): Promise<Page> {
  const cx = await b.newContext(celular ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'pt-BR' } : { viewport: { width: 1366, height: 860 }, locale: 'pt-BR' });
  const p = await cx.newPage();
  p.setDefaultTimeout(12000);
  p.on('console', (m) => { if (m.type() === 'error' && !/40[0-9]|422/.test(m.text())) erros.push(`${usuario}: ${m.text()}`); });
  p.on('pageerror', (e) => erros.push(`${usuario}: ${e.message}`));
  await p.goto(`${s.url}/cadastro`);
  await p.getByLabel('Nome', { exact: true }).fill('Pessoa Teste');
  await p.getByLabel('Nome de usuário').fill(usuario);
  await p.getByLabel('E-mail').fill(`${usuario}@exemplo.invalid`);
  await p.locator('input[name=senha]').fill(SENHA);
  await p.locator('input[name=aceite]').check();
  await p.getByRole('button', { name: 'Criar conta' }).click();
  await p.getByRole('heading', { name: /Escolha seu jogo/ }).waitFor();
  return p;
}
const pronto = async (p: Page) => { await p.getByRole('checkbox', { name: /Li e aceito/ }).check(); await p.getByRole('button', { name: 'Estou pronto' }).click(); };
async function abrir(ps: Page[], jogo: string, competitiva = false) {
  await ps[0].goto(`${s.url}/jogar/${jogo}`);
  if (competitiva) await ps[0].locator('.opcao', { hasText: 'Competitiva' }).click();
  await ps[0].getByRole('button', { name: 'Criar sala privada' }).click();
  const cod = await ps[0].locator('.codigo').innerText();
  for (const p of ps.slice(1)) { await p.goto(`${s.url}/salas`); await p.getByLabel('Código do convite').fill(cod); await p.getByRole('button', { name: 'Entrar na sala' }).click(); await p.locator('.codigo').waitFor(); }
  for (const p of ps) await pronto(p);
  for (const p of ps) await p.locator('.partida').waitFor();
}
const fim = (p: Page) => p.locator('.fim').isVisible();
/** Alterna entre as páginas; `vez` faz uma jogada pela interface de quem está na vez. */
async function disputar(ps: Page[], vez: (p: Page) => Promise<void>, limiteMs = 80_000) {
  const ate = Date.now() + limiteMs;
  while (!(await fim(ps[0]))) {
    if (Date.now() > ate) throw new Error('partida não terminou no prazo do teste');
    for (const p of ps) if (await p.locator('.situacao.minha').isVisible()) { await vez(p); break; }
  }
  for (const p of ps) await p.locator('.fim').waitFor();
}
/** Clique direto no elemento: a jogada passa pela interface, sem a espera de estabilidade a cada lance. */
const tocar = (p: Page, sel: string, qual = 'azar') => p.evaluate(([x, q]) => { const l = [...document.querySelectorAll<HTMLElement>(x)].filter((e) => !(e as HTMLButtonElement).disabled); const e = q === 'fim' ? l.at(-1) : l[Math.floor(Math.random() * l.length)]; e?.click(); return !!e; }, [sel, qual]);
const versao = async (p: Page) => p.locator('.jogadas li').count();
const mudou = async (p: Page, n: number) => { await p.waitForFunction((x) => document.querySelectorAll('.jogadas li').length !== x || !!document.querySelector('.fim') || !document.querySelector('.situacao.minha'), n, { timeout: 5000 }).catch(() => {}); };

async function tabuleiro() {
  const a = await conta(chrome, 'ana_chrome'), b = await conta(edge, 'bia_edge');
  await abrir([a, b], 'dama', true);
  await a.screenshot({ path: `${SAIDA}/dama.png` });
  let n = 0;
  await disputar([a, b], async (p) => {
    const antes = await versao(p);
    await tocar(p, '.tab-dama .movel');
    for (let i = 0; i < 12 && (await tocar(p, '.tab-dama .destino')); i++) await p.waitForTimeout(5);
    await mudou(p, antes);
    if (++n === 6) { await p.reload(); await p.locator('.tab-dama').waitFor(); ok('dama: recarregar a página no meio mantém a partida'); }
  });
  const casas = (p: Page) => p.locator('.tab-dama').evaluate((t) => [...t.querySelectorAll('[data-casa]')].map((e) => [(e as HTMLElement).dataset.casa, e.getAttribute('aria-label')!.replace(/,.*/, '')].join()).sort());
  assert.deepEqual(await casas(a), await casas(b));
  ok(`dama: Chrome x Edge até o fim (${n} lances): ${await a.locator('.fim').innerText().then((t) => t.split('\n')[0])}`);

  await abrir([a, b], 'naval');
  for (const p of [a, b]) { await p.getByRole('button', { name: 'Posicionar automaticamente' }).click(); if (p === a) await p.screenshot({ path: `${SAIDA}/naval-frota.png` }); await p.getByRole('button', { name: 'Confirmar frota' }).click(); }
  await a.locator('[data-tiro]').first().waitFor(); await b.locator('[data-tiro]').first().waitFor();
  n = 0;
  await disputar([a, b], async (p) => { const v = await versao(p); await tocar(p, '[data-tiro]'); await p.waitForTimeout(1); await tocar(p, '.mares .botao.prim'); await mudou(p, v); if (++n === 40) await a.screenshot({ path: `${SAIDA}/naval.png` }); });
  ok(`naval: Chrome x Edge até o fim (${n} tiros)`);

  await abrir([a, b], 'sinuca');
  await a.screenshot({ path: `${SAIDA}/sinuca-saida.png` });
  for (let i = 0; i < 4; i++) {
    await a.waitForFunction(() => !document.querySelector('.situacao')?.textContent?.includes('movimento')); await b.waitForFunction(() => !document.querySelector('.situacao')?.textContent?.includes('movimento'));
    const p = (await a.locator('.situacao.minha').isVisible()) ? a : b;
    if (await p.getByRole('heading', { name: 'Como a partida continua?' }).isVisible()) { await p.locator('.painel .linha .botao').first().click(); await p.waitForTimeout(150); continue; }
    if (await p.locator('.bola-b').count()) { await p.locator('.bola-b').first().click(); await p.getByLabel(/^Caçapa \(ou/).selectOption('2'); }
    const box = (await p.locator('.pano').boundingBox())!;
    await p.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.52);
    await p.getByLabel(/^Força/).fill(i ? '35' : '100');
    if (i === 1) await p.screenshot({ path: `${SAIDA}/sinuca.png` });
    await p.getByRole('button', { name: 'Dar a tacada' }).click();
    await p.getByText('Bolas em movimento…').waitFor();
  }
  for (const p of [a, b]) await p.waitForFunction(() => !document.querySelector('.situacao')?.textContent?.includes('movimento'), undefined, { timeout: 30000 });
  const pos = (p: Page) => p.locator('.pano [data-n]').evaluateAll((l) => l.map((g) => [g.getAttribute('data-n'), g.getAttribute('transform'), g.getAttribute('display')].join()));
  assert.deepEqual(await pos(a), await pos(b));
  await a.getByRole('button', { name: 'Desistir' }).click(); await a.locator('dialog').getByRole('button', { name: 'Desistir' }).click(); await b.getByText('Você venceu').waitFor();
  ok('sinuca: tacadas pela interface, mesma posição das bolas nos dois navegadores, desistência');
}
async function cartas() {
  const ps = await Promise.all([conta(chrome, 'ana'), conta(edge, 'bia'), conta(chrome, 'caio', true), conta(edge, 'davi')]);
  await abrir(ps, 'sueca', true);
  await ps[0].screenshot({ path: `${SAIDA}/sueca.png` });
  let n = 0;
  await disputar(ps, async (p) => { const v = await versao(p); await tocar(p, '.mao button'); await mudou(p, v); if (++n === 6) { await ps[0].screenshot({ path: `${SAIDA}/sueca.png` }); await ps[2].screenshot({ path: `${SAIDA}/sueca-celular.png`, fullPage: true }); } }, 110_000);
  const r = await Promise.all(ps.map((p) => p.locator('.fim h2').innerText()));
  assert.equal(r[0], r[2]); assert.equal(r[1], r[3]); assert.notEqual(r[0], r[1]);
  ok(`sueca: quatro contas até o fim (${n} cartas): ${r.join(', ')}`);
  await ps[0].goto(`${s.url}/jogar/cores`);
  await ps[0].locator('.opcao', { hasText: /^3$/ }).click();
  await ps[0].getByRole('button', { name: 'Criar sala privada' }).click();
  const cod = await ps[0].locator('.codigo').innerText();
  for (const p of ps.slice(1, 3)) { await p.goto(`${s.url}/salas`); await p.getByLabel('Código do convite').fill(cod); await p.getByRole('button', { name: 'Entrar na sala' }).click(); await p.locator('.codigo').waitFor(); }
  for (const p of ps.slice(0, 3)) await pronto(p);
  for (const p of ps.slice(0, 3)) await p.locator('.partida').waitFor();
  n = 0;
  await disputar(ps.slice(0, 3), async (p) => {
    const v = await versao(p);
    if (++n === 8) { await ps[0].screenshot({ path: `${SAIDA}/cores.png` }); await ps[2].screenshot({ path: `${SAIDA}/cores-celular.png`, fullPage: true }); }
    await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.mesa .botao')].find((x) => x.textContent === 'Avisar última carta')?.click());
    await p.waitForTimeout(5);
    if (await tocar(p, '.mao-cores button')) { await p.waitForTimeout(10); await tocar(p, 'dialog .botao[class*="c-"]'); }
    else await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.mesa .botao')].find((x) => /^(Comprar|Guardar)/.test(x.textContent!))?.click());
    await mudou(p, v);
  });
  ok(`cartas de cores: três contas até o fim (${n} ações)`);
}
async function telas() {
  await s.contas.cadastrar({ nome: 'Adm', usuario: 'chefe', email: 'c@x.invalid', senha: SENHA }, { papel: 'admin', teste: true });
  const [d, m] = await Promise.all([conta(chrome, 'dora'), conta(chrome, 'mel', true)]);
  await abrir([d, m], 'dama', true);
  await d.getByRole('button', { name: 'Desistir' }).click(); await d.locator('dialog').getByRole('button', { name: 'Desistir' }).click(); await m.getByText('Você venceu').waitFor();
  await m.getByRole('link', { name: 'Ver no histórico' }).click(); await m.getByRole('button', { name: 'Denunciar irregularidade' }).click(); await m.getByLabel('O que aconteceu?').fill('Desistiu logo no primeiro lance.'); await m.getByRole('button', { name: 'Enviar denúncia' }).click(); await m.getByText('Denúncia: em análise').waitFor();
  ok('denúncia pelo histórico');
  const paginas = ['/', '/jogar/sueca', '/salas', '/carteira', '/ranking', '/historico', '/perfil', '/suporte', '/configuracoes', '/notificacoes', '/campeonatos', '/regras/sinuca', '/documentos', '/documentos/termos', '/nao-existe'];
  await Promise.all([[d, 'pc'], [m, 'celular']].map(async ([p0, t]) => { const p = p0 as Page; for (const x of paginas) {
    await p.goto(s.url + x); await p.locator('h1').first().waitFor(); await p.waitForFunction(() => !document.querySelector('.carregando')); await p.waitForTimeout(80);
    const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (sobra > 0) erros.push(`${t} ${x}: rolagem horizontal de ${sobra}px`);
    const semNome = await p.evaluate(() => [...document.querySelectorAll('button, a, input, select, textarea')].filter((e) => !(e.textContent?.trim() || e.getAttribute('aria-label') || (e as HTMLInputElement).labels?.length || e.getAttribute('aria-hidden'))).map((e) => e.outerHTML.slice(0, 90)));
    if (semNome.length) erros.push(`${t} ${x}: controle sem nome ${semNome[0]}`);
    await p.screenshot({ path: `${SAIDA}/${t}${x.replaceAll('/', '-')}.png`, fullPage: true });
  } }));
  ok(`${paginas.length} páginas em computador e celular`);
  for (const [j, sel] of [['naval', '.mar'], ['sinuca', '.pano'], ['dama', '.tab-dama']]) {
    await m.goto(`${s.url}/jogar/${j}`); await m.locator('.opcao', { hasText: 'Treino' }).click(); await m.getByRole('button', { name: 'Começar treino' }).click(); await m.locator(sel).first().waitFor();
    if (j === 'naval') { await m.getByRole('button', { name: 'Posicionar automaticamente' }).click(); await m.getByRole('button', { name: 'Confirmar frota' }).click(); await m.locator('[data-tiro]').first().waitFor(); }
    await m.waitForTimeout(400);
    const sobra = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (sobra > 0) erros.push(`celular ${j}: rolagem horizontal de ${sobra}px`);
    await m.screenshot({ path: `${SAIDA}/celular-treino-${j}.png`, fullPage: true });
    await m.getByRole('button', { name: 'Desistir' }).click(); await m.locator('dialog').getByRole('button', { name: 'Desistir' }).click(); await m.locator('.fim').waitFor({ timeout: 20000 });
  }
  ok('treino no celular: naval, sinuca e dama');
  const cx = await chrome.newContext({ viewport: { width: 1366, height: 860 } }), a = await cx.newPage(); a.setDefaultTimeout(10000);
  await a.goto(`${s.url}/admin`); await a.getByLabel('Usuário').fill('chefe'); await a.getByLabel('Senha').fill(SENHA); await a.getByRole('button', { name: 'Entrar' }).click(); await a.getByText('Contas conferem').waitFor(); await a.screenshot({ path: `${SAIDA}/admin.png`, fullPage: true });
  for (const x of ['Partidas', 'Denúncias', 'Sinais', 'Usuários', 'Chamados', 'Conteúdo', 'Equipe', 'Auditoria']) { await a.getByRole('navigation').getByRole('button', { name: x }).click(); await a.waitForFunction(() => !document.querySelector('.carregando')); await a.screenshot({ path: `${SAIDA}/admin-${x}.png`, fullPage: true }); }
  await a.getByRole('navigation').getByRole('button', { name: 'Partidas' }).click(); await a.getByRole('button', { name: 'Revisar' }).last().click(); await a.getByText(/^Eventos \(/).waitFor();
  ok('painel administrativo: nove seções e revisão de partida');
  const e = await (await chrome.newContext({ viewport: { width: 1366, height: 860 } })).newPage(); await e.goto(`${s.url}/entrar`); await e.getByRole('heading', { name: 'Entre para jogar' }).waitFor(); const b = await e.getByRole('button', { name: 'Entrar' }).boundingBox(); assert.ok(b && b.y + b.height < 860, 'botão Entrar fora da primeira tela'); await e.screenshot({ path: `${SAIDA}/entrar.png` });
}
/** Percorre as ações de conta, carteira, suporte, campeonato e administração. */
async function acoes() {
  await s.contas.cadastrar({ nome: 'Adm', usuario: 'chefe', email: 'c@x.invalid', senha: SENHA }, { papel: 'admin', teste: true });
  const [p, q, r, t] = await Promise.all([conta(chrome, 'lia'), conta(edge, 'max'), conta(chrome, 'noa'), conta(edge, 'raul')]);
  const ir = (x: Page, c: string) => x.goto(s.url + c), bt = (x: Page, n: string | RegExp) => x.getByRole('button', { name: n }), ve = (x: Page, n: string | RegExp) => x.getByText(n).first().waitFor();
  await bt(p, 'Adicionar aos favoritos: Dama').click(); await bt(p, 'Remover dos favoritos: Dama').waitFor(); await p.locator('.opcao', { hasText: 'Só favoritos' }).click(); assert.equal(await p.locator('.jogo').count(), 1);
  await bt(p, 'Regras do jogo').click(); await p.locator('dialog h2').first().waitFor(); await p.keyboard.press('Escape'); await p.locator('dialog').waitFor({ state: 'detached' });
  ok('favoritos, filtro e regras em janela (fecha com Esc)');
  await ir(p, '/jogar/dama'); await bt(p, /^Encontrar adversário/).click(); await p.locator('.codigo').waitFor();
  await ir(q, '/salas'); await q.getByRole('listitem').getByRole('button', { name: 'Entrar' }).click(); await q.locator('.codigo').waitFor();
  await pronto(q); await bt(q, 'Cancelar pronto').click(); await bt(q, 'Estou pronto').waitFor(); await bt(q, 'Sair da sala').click(); await q.getByRole('heading', { name: 'Salas', exact: true }).waitFor(); await bt(p, 'Sair da sala').click(); await p.getByRole('heading', { name: 'Salas', exact: true }).waitFor();
  ok('sala pública: encontrar, entrar pela lista, cancelar pronto e sair');
  await abrir([p, q], 'dama', true); await bt(p, 'Desistir').click(); await p.locator('dialog').getByRole('button', { name: 'Continuar jogando' }).click(); await bt(p, 'Desistir').click(); await p.locator('dialog').getByRole('button', { name: 'Desistir' }).click(); await ve(p, 'Você perdeu');
  await ir(p, '/carteira'); await bt(p, /^Restaurar para/).click(); await p.locator('dialog').getByRole('button', { name: 'Restaurar', exact: true }).click(); await ve(p, 'Restauração do saldo de teste'); await p.getByRole('link', { name: 'Carteira de teste: 1000 moedas fictícias' }).waitFor();
  await p.getByLabel(/^Jogo/).selectOption('cores'); await p.getByLabel('Participantes').selectOption('4'); await ve(p, 'Entradas (4 × 100)');
  await ir(p, '/ranking'); await ve(p, '@max'); await p.locator('.opcao', { hasText: 'Dama' }).click(); await ve(p, '@max');
  await ir(p, '/historico'); await ve(p, 'Competitiva de demonstração');
  ok('carteira (restauração e simulador), ranking e histórico após a partida');
  await ir(p, '/suporte'); await p.getByLabel('Assunto').fill('Dúvida de teste'); await p.getByLabel('Mensagem').fill('Mensagem fictícia de teste.'); await bt(p, 'Enviar').click(); await bt(p, 'Dúvida de teste').waitFor();
  await ir(p, '/configuracoes'); await p.getByLabel('Nome', { exact: true }).fill('Lia Nova'); await bt(p, 'Avatar 4').click(); await bt(p, 'Salvar perfil').click(); await ve(p, 'Perfil salvo.');
  await p.getByLabel('Máximo de partidas em 24 horas').fill('5'); await bt(p, 'Salvar limites').click(); await ve(p, 'Limites salvos.'); await p.getByLabel('Máximo de partidas em 24 horas').fill('50'); await bt(p, 'Salvar limites').click(); await ve(p, 'O novo limite vale daqui a 24 horas.');
  await p.getByLabel('Senha atual').fill(SENHA); await p.getByLabel('Nova senha').fill(SENHA + 'x'); await bt(p, 'Alterar senha').click(); await ve(p, /Senha alterada/); await bt(p, 'Encerrar as outras').click(); await ve(p, 'Outras sessões encerradas.');
  await bt(p, 'Fazer uma pausa').click(); await bt(p, 'Começar a pausa').click(); await ve(p, /Você está em pausa até/); await ir(p, '/jogar/dama'); await p.locator('.opcao', { hasText: 'Treino' }).click(); await bt(p, 'Começar treino').click(); await ve(p, /pausa/i);
  ok('suporte, perfil, limites, senha, sessões e pausa');
  const c3 = await conta(chrome, 'sol'); await ir(q, '/campeonatos'); await q.getByLabel('Nome').fill('Copa de teste'); await bt(q, 'Criar e participar').click(); await ve(q, /Inscritos: 1 de 4/);
  for (const x of [r, t, c3]) { await ir(x, new URL(q.url()).pathname); await bt(x, 'Participar').click(); await x.waitForTimeout(100); }
  await q.reload(); await bt(q, 'Jogar confronto').click(); await q.locator('.codigo').waitFor(); await ve(q, 'Aguardando adversário');
  await q.screenshot({ path: `${SAIDA}/pc-sala.png` }); await ir(r, new URL(r.url()).pathname); await r.locator('.chaves').waitFor(); await r.screenshot({ path: `${SAIDA}/pc-chaves.png` });
  ok('campeonato: criação, inscrições, chaves e sala do confronto');
  const a = await (await chrome.newContext()).newPage(); a.setDefaultTimeout(10000); const aba = (n: string) => a.getByRole('navigation').getByRole('button', { name: n }).click();
  await ir(a, '/admin'); await a.getByLabel('Usuário').fill('chefe'); await a.getByLabel('Senha').fill(SENHA); await bt(a, 'Entrar').click(); await ve(a, 'Contas conferem');
  await aba('Chamados'); await bt(a, 'Abrir').click(); await a.getByLabel('Resposta').fill('Resposta da equipe.'); await bt(a, 'Responder').click(); await ve(a, 'respondido');
  await aba('Conteúdo'); await a.getByLabel('Novo aviso').fill('Aviso de teste no site'); await bt(a, 'Publicar').click(); await bt(a, 'Retirar').waitFor(); await bt(a, 'Pôr em manutenção').first().click(); await a.getByLabel('Fundamento').fill('teste de manutenção'); await bt(a, 'Confirmar').click(); await bt(a, 'Reabrir').waitFor();
  await ir(p, '/'); await ve(p, 'Aviso de teste no site'); await ve(p, 'Em manutenção'); await bt(a, 'Retirar').click(); await bt(a, 'Reabrir').click(); await a.getByLabel('Fundamento').fill('fim do teste'); await bt(a, 'Confirmar').click(); await a.waitForFunction(() => ![...document.querySelectorAll('button')].some((x) => x.textContent === 'Reabrir'));
  await aba('Usuários'); await a.getByLabel('Buscar por nome de usuário').fill('raul'); await a.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1); await bt(a, 'Suspender').click(); await a.getByLabel(/^Fundamento/).fill('Suspensão de teste.'); await bt(a, 'Confirmar').click(); await ve(a, 'Suspensa');
  await aba('Auditoria'); await ve(a, 'Suspensão de teste.');
  await ir(p, '/suporte'); await bt(p, 'Dúvida de teste').click(); await ve(p, 'Resposta da equipe.'); await p.getByLabel('Responder').fill('Obrigada!'); await p.locator('dialog').getByRole('button', { name: 'Enviar' }).click(); await ve(p, 'Obrigada!');
  ok('administração: resposta a chamado, aviso, manutenção, suspensão e auditoria');
  await ir(p, '/configuracoes'); await bt(p, 'Sair da conta').click(); await p.getByRole('heading', { name: 'Entre para jogar' }).waitFor(); await p.getByLabel('Usuário ou e-mail').fill('lia'); await p.getByLabel('Senha').fill('senha errada!'); await bt(p, 'Entrar').click(); await p.getByRole('alert').waitFor(); await p.getByLabel('Senha').fill(SENHA + 'x'); await bt(p, 'Entrar').click(); await p.getByRole('heading', { name: /Escolha seu jogo, Lia/ }).waitFor();
  ok('sair, senha errada recusada e entrar com a senha nova');
}
let cod = 0;
try {
  for (const [n, f] of Object.entries({ tabuleiro, cartas, telas, acoes })) if (parte === 'tudo' || parte === n) await f();
  assert.deepEqual(erros, [], 'erros de interface');
  ok('nenhum erro de console, de layout ou controle sem nome');
} catch (e) { console.error(e, erros); cod = 1; for (const [i, c] of [...chrome.contexts(), ...edge.contexts()].entries()) for (const p of c.pages()) await p.screenshot({ path: `${SAIDA}/falha-${parte}-${i}.png` }).catch(() => {}); }
await chrome.close(); await edge.close();
process.exit(cod);
