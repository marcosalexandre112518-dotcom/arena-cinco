import { COMP, CACAPAS, LARG, posicaoLivre, R, simular, X_COZINHA, X_MARCA, type Bola, type Simulacao } from './sinuca-fisica.ts';
import { embaralhar, exigir, inteiro, objeto, type Evento, type Motor, type Resultado, type Sorteio } from './tipos.ts';

/** Bola 8 conforme WPA Rules of Play (texto em vigor desde 15/09/2025), seções 1 a 4. */
export type Grupo = 'lisas' | 'listradas';
export const NOME_OPCAO = {
  aceitar: 'Aceitar a mesa como está',
  'rearmar-eu': 'Rearmar e dar a saída',
  'rearmar-rival': 'Rearmar e o adversário dá nova saída',
  'reposicionar-8': 'Recolocar a bola 8 e continuar',
  'mao-cozinha': 'Bola branca na mão, atrás da linha de saída',
} as const;
export type Opcao = keyof typeof NOME_OPCAO;
export interface EstadoSinuca {
  bolas: Bola[];
  fase: 'saida' | 'jogo' | 'escolha';
  vez: number;
  quebrador: number;
  grupos: [Grupo | null, Grupo | null];
  mao: 'cozinha' | 'livre' | null; // branca na mão de quem joga
  opcoes: Opcao[];
  propostaImpasse: number | null;
  tempos: [number, number]; // estouros de tempo seguidos
  tacadas: number;
  ultima: { assento: number; faltas: string[]; encacapadas: { n: number; cacapa: number }[] } | null;
  fim: Resultado | null;
}

export const grupoDe = (n: number): Grupo | null => (n >= 1 && n <= 7 ? 'lisas' : n >= 9 ? 'listradas' : null);
const NOME_GRUPO: Record<Grupo, string> = { lisas: 'lisas (1 a 7)', listradas: 'listradas (9 a 15)' };
export const restantes = (bolas: Bola[], g: Grupo) => bolas.filter((b) => b.ativa && grupoDe(b.n) === g).length;
const outro = (g: Grupo): Grupo => (g === 'lisas' ? 'listradas' : 'lisas');

/** Bolas que podem ser cantadas (4.4 e 4.6). */
export function cantaveis(e: Pick<EstadoSinuca, 'bolas' | 'grupos' | 'fase'>, assento: number): number[] {
  if (e.fase !== 'jogo') return [];
  const g = e.grupos[assento];
  const vivas = e.bolas.filter((b) => b.ativa && b.n > 0).map((b) => b.n);
  if (g) return restantes(e.bolas, g) ? vivas.filter((n) => grupoDe(n) === g) : [8];
  const limpo = !restantes(e.bolas, 'lisas') || !restantes(e.bolas, 'listradas');
  return vivas.filter((n) => n !== 8 || limpo);
}

export function armar(sorteio: Sorteio): Bola[] {
  const lisas = embaralhar([1, 2, 3, 4, 5, 6, 7], sorteio), listradas = embaralhar([9, 10, 11, 12, 13, 14, 15], sorteio);
  const cantos = embaralhar([lisas.pop()!, listradas.pop()!], sorteio), resto = embaralhar([...lisas, ...listradas], sorteio);
  const bolas: Bola[] = [{ n: 0, x: X_COZINHA - 0.06, y: LARG / 2, ativa: true }];
  const passo = 2 * R + 0.00012;
  for (let l = 0; l < 5; l++) for (let i = 0; i <= l; i++) {
    const n = l === 2 && i === 1 ? 8 : l === 4 && i === 0 ? cantos[0] : l === 4 && i === 4 ? cantos[1] : resto.pop()!;
    const folga = () => (sorteio(101) - 50) * 1e-6; // até 0,05 mm: nenhum triângulo real é idêntico
    bolas.push({ n, x: X_MARCA + l * passo * (Math.sqrt(3) / 2) + folga(), y: LARG / 2 + (i - l / 2) * passo + folga(), ativa: true });
  }
  return bolas.sort((a, b) => a.n - b.n);
}

/** Recoloca uma bola na marca do pé ou o mais perto possível dela, sobre a linha longa (1.5). */
export function recolocar(bolas: Bola[], n: number) {
  const b = bolas.find((x) => x.n === n)!;
  const xs: number[] = [];
  for (let x = X_MARCA; x <= COMP - R; x += 0.0005) xs.push(x);
  for (let x = X_MARCA; x >= R; x -= 0.0005) xs.push(x);
  const outras = bolas.filter((o) => o.n !== n);
  b.x = xs.find((x) => posicaoLivre(outras, x, LARG / 2, -1)) ?? X_MARCA;
  b.y = LARG / 2;
  b.ativa = true;
}

function novaSaida(e: EstadoSinuca, quebrador: number, sorteio: Sorteio) {
  Object.assign(e, { bolas: armar(sorteio), fase: 'saida', vez: quebrador, quebrador, grupos: [null, null], mao: 'cozinha', opcoes: [], propostaImpasse: null });
}
function posicaoReserva(bolas: Bola[], cozinha: boolean) {
  const b = bolas[0];
  for (let i = 0; i < 4000; i++) {
    const x = R + ((i * 0.037) % ((cozinha ? X_COZINHA - 0.001 : COMP - R) - R)), y = LARG / 2 + (((i * 0.083) % 1) - 0.5) * (LARG - 2 * R);
    if (posicaoLivre(bolas, x, y)) { b.x = x; b.y = y; break; }
  }
  b.ativa = true;
}
function darMao(e: EstadoSinuca, tipo: 'cozinha' | 'livre') {
  e.mao = tipo;
  if (!e.bolas[0].ativa || !posicaoLivre(e.bolas, e.bolas[0].x, e.bolas[0].y) || (tipo === 'cozinha' && e.bolas[0].x >= X_COZINHA))
    posicaoReserva(e.bolas, tipo === 'cozinha');
}
/** 1.6: com a branca presa à cozinha e todas as bolas legais também lá, pode pedir a recolocação da mais próxima da linha. */
export function reposicionavel(e: EstadoSinuca): number | null {
  if (e.fase !== 'jogo' || e.mao !== 'cozinha') return null;
  const legais = e.bolas.filter((b) => cantaveis(e, e.vez).includes(b.n));
  return legais.length && legais.every((b) => b.x < X_COZINHA) ? legais.reduce((m, b) => (b.x > m.x ? b : m)).n : null;
}

export const sinuca: Motor<EstadoSinuca> = {
  id: 'sinuca', versao: 'bola8-wpa-1.0', minJogadores: 2, maxJogadores: 2, segundosPorTurno: 75,

  criar(_n, sorteio) {
    const e = { tempos: [0, 0], tacadas: 0, ultima: null, fim: null } as unknown as EstadoSinuca;
    novaSaida(e, sorteio(2), sorteio);
    return e;
  },
  vez: (e) => (e.fim ? [] : [e.vez]),
  resultado: (e) => e.fim,
  semVersao: (_e, a) => (a as any)?.tipo === 'propor-impasse',

  aplicar(e0, assento, bruto, sorteio) {
    exigir(!e0.fim, 'A partida já terminou.');
    const a = objeto(bruto), e = structuredClone(e0), eventos: Evento[] = [];
    if (a.tipo === 'propor-impasse') {
      exigir(e.fase === 'jogo' && e.propostaImpasse === null, 'Não é possível propor impasse agora.');
      e.propostaImpasse = assento;
      return { estado: e, eventos: [{ assento, texto: 'propôs impasse (rearmar a mesa)' }] };
    }
    if (a.tipo === 'responder-impasse') {
      exigir(e.propostaImpasse !== null && e.propostaImpasse !== assento, 'Não há proposta de impasse para responder.');
      exigir(typeof a.aceitar === 'boolean', 'Formato de ação inválido.');
      e.propostaImpasse = null;
      if (a.aceitar) novaSaida(e, e.quebrador, sorteio); // 4.11
      return { estado: e, eventos: [{ assento, texto: a.aceitar ? 'aceitou o impasse: nova saída' : 'recusou o impasse' }] };
    }
    exigir(['tacada', 'escolher', 'reposicionar'].includes(a.tipo as string), 'Formato de ação inválido.');
    exigir(e.vez === assento, 'Não é a sua vez.');
    if (a.tipo === 'escolher') {
      exigir(e.fase === 'escolha' && e.opcoes.includes(a.opcao as Opcao), 'Opção indisponível.');
      escolher(e, assento, a.opcao as Opcao, sorteio);
      e.tempos[assento] = 0;
      return { estado: e, eventos: [{ assento, texto: NOME_OPCAO[a.opcao as Opcao].toLowerCase() }] };
    }
    if (a.tipo === 'reposicionar') {
      const n = reposicionavel(e);
      exigir(n !== null, 'Recolocação indisponível nesta posição.');
      recolocar(e.bolas, n);
      return { estado: e, eventos: [{ assento, texto: `pediu a recolocação da bola ${n}` }] };
    }

    exigir(e.fase !== 'escolha', 'Escolha primeiro como a partida continua.');
    const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
    exigir(num(a.angulo, -7, 7) && num(a.forca, 0, 1) && num(a.efeito, -1, 1), 'Mira ou força inválida.');
    if (a.branca !== undefined) {
      const p = objeto(a.branca);
      exigir(e.mao, 'A bola branca não está na mão.');
      exigir(num(p.x, 0, COMP) && num(p.y, 0, LARG), 'Posição inválida para a branca.');
      exigir(e.mao !== 'cozinha' || p.x < X_COZINHA, 'A branca deve ficar atrás da linha de saída.');
      exigir(posicaoLivre(e.bolas, p.x, p.y), 'Posição ocupada ou fora da mesa.');
      Object.assign(e.bolas[0], { x: p.x, y: p.y });
    } else if (e.mao === 'cozinha' && e.bolas[0].x >= X_COZINHA) e.bolas[0].x = X_COZINHA - 0.001;
    const saida = e.fase === 'saida', seguranca = !saida && a.seguranca === true;
    if (!saida && !seguranca) {
      exigir(inteiro(a.bola, 1, 15) && inteiro(a.cacapa, 0, 5), 'Cante a bola e a caçapa, ou declare defesa.');
      exigir(cantaveis(e, assento).includes(a.bola), 'Essa bola não pode ser cantada agora.');
    }
    const antes = structuredClone(e);
    const sim = simular(e.bolas, { angulo: a.angulo, forca: a.forca, efeito: a.efeito });
    e.bolas = sim.bolas;
    e.mao = null;
    e.tacadas++;
    e.tempos[assento] = 0;
    if (e.propostaImpasse !== null && e.propostaImpasse !== assento) e.propostaImpasse = null;
    const caiu = sim.encacapadas.map((x) => x.n);
    const faltas = apurarFaltas(antes, assento, sim, seguranca ? null : (a.bola as number));
    e.ultima = { assento, faltas, encacapadas: sim.encacapadas };
    const alvo = saida ? 'saída' : seguranca ? 'defesa' : `bola ${a.bola} na caçapa do ${CACAPAS[a.cacapa as number].nome}`;
    const numeradas = caiu.filter((n) => n);
    eventos.push({ assento, texto: `${alvo}${numeradas.length ? ` · caíram ${numeradas.join(', ')}` : ''}${faltas.length ? ` · falta: ${faltas.join(', ')}` : ''}` });
    if (saida) apurarSaida(e, assento, sim, faltas);
    else apurarJogo(e, antes, assento, sim, faltas, seguranca, a.bola as number, a.cacapa as number, eventos);
    return { estado: e, eventos, animacao: { quadros: sim.quadros, duracao: sim.duracao, inicio: antes.bolas } };
  },

  visao: (e, assento) => ({ ...e, cantaveis: !e.fim && e.vez === assento ? cantaveis(e, assento) : [],
    reposicionavel: !e.fim && e.vez === assento ? reposicionavel(e) : null }),

  retirar(e0, assento, motivo) {
    const e = structuredClone(e0);
    e.fim = { tipo: 'vitoria', vencedores: [1 - assento], motivo };
    return { estado: e, eventos: [{ assento, texto: `perdeu: ${motivo}` }] };
  },
  tempoEsgotado(e0, assento, sorteio) { // 3.14: falta comum; o segundo estouro seguido encerra
    if (e0.tempos[assento] >= 1) return sinuca.retirar(e0, assento, 'dois tempos esgotados seguidos', sorteio);
    const e = structuredClone(e0);
    e.tempos[assento]++;
    e.ultima = { assento, faltas: ['tempo esgotado'], encacapadas: [] };
    e.vez = 1 - assento;
    if (e.fase === 'escolha') { e.fase = 'jogo'; e.opcoes = []; if (!e.bolas[8].ativa) recolocar(e.bolas, 8); darMao(e, 'livre'); }
    else if (e.fase === 'saida') e.quebrador = e.vez;
    else darMao(e, 'livre');
    return { estado: e, eventos: [{ assento, texto: 'tempo esgotado: falta' }] };
  },
};

export function apurarFaltas(antes: EstadoSinuca, assento: number, sim: Simulacao, cantada: number | null): string[] {
  const f: string[] = [];
  if (sim.encacapadas.some((x) => x.n === 0)) f.push('branca encaçapada'); // 3.1
  if (sim.primeira === null) f.push('nenhuma bola tocada'); // 3.3
  else {
    if (antes.fase === 'jogo') { // 3.2
      const g = antes.grupos[assento];
      const legais = cantaveis(antes, assento);
      const ok = g ? legais.includes(sim.primeira)
        : cantada === 8 ? sim.primeira === 8 // reivindicou o grupo já encaçapado (4.4)
        : sim.primeira !== 8 || (cantada === null && legais.includes(8));
      if (!ok) f.push(`tocou primeiro a bola ${sim.primeira}`);
    }
    if (!sim.encacapadas.length && !sim.tabelaDepois) f.push('nenhuma bola foi à tabela após o contato'); // 3.3
  }
  if (antes.mao === 'cozinha' && sim.primeiraNaCozinha) f.push('jogou em bola atrás da linha de saída'); // 3.11
  return f;
}

function apurarSaida(e: EstadoSinuca, assento: number, sim: Simulacao, faltas: string[]) {
  const rival = 1 - assento, caiu = sim.encacapadas.map((x) => x.n), numeradas = caiu.filter((n) => n);
  const escolha = (quem: number, opcoes: Opcao[]) => { e.fase = 'escolha'; e.vez = quem; e.opcoes = opcoes; };
  if (caiu.includes(8)) {
    if (faltas.length) escolha(rival, ['mao-cozinha', 'rearmar-eu']); // 4.3(f)
    else escolha(assento, ['reposicionar-8', 'rearmar-eu']); // 4.3(e)
    return;
  }
  const ilegal = !numeradas.length && sim.bolasNaTabela < 4; // 4.3(d)
  if (!ilegal && !faltas.length) {
    e.fase = 'jogo';
    if (!numeradas.length) e.vez = rival; // 4.3(c)
    return;
  }
  const brancaCaiu = caiu.includes(0), ops: Opcao[] = [];
  if (!brancaCaiu) ops.push('aceitar');
  if (faltas.length) ops.push('mao-cozinha'); // 4.3(h)
  if (ilegal) ops.push('rearmar-eu', 'rearmar-rival');
  escolha(rival, ops);
  if (ops.length === 1) { e.fase = 'jogo'; e.opcoes = []; darMao(e, 'cozinha'); }
}

function escolher(e: EstadoSinuca, assento: number, op: Opcao, sorteio: Sorteio) {
  if (op === 'rearmar-eu') return novaSaida(e, assento, sorteio);
  if (op === 'rearmar-rival') return novaSaida(e, 1 - assento, sorteio);
  if (!e.bolas[8].ativa) recolocar(e.bolas, 8);
  e.fase = 'jogo';
  e.opcoes = [];
  if (op === 'mao-cozinha') darMao(e, 'cozinha');
}

function apurarJogo(e: EstadoSinuca, antes: EstadoSinuca, assento: number, sim: Simulacao, faltas: string[], seguranca: boolean,
  bola: number, cacapa: number, eventos: Evento[]) {
  const rival = 1 - assento, oito = sim.encacapadas.find((x) => x.n === 8);
  if (oito) { // 4.8
    const erro = faltas.length ? 'encaçapou a bola 8 com falta'
      : !cantaveis(antes, assento).includes(8) ? 'encaçapou a bola 8 antes de limpar o grupo'
      : seguranca || bola !== 8 || oito.cacapa !== cacapa ? 'encaçapou a bola 8 em caçapa não cantada' : null;
    e.fim = erro ? { tipo: 'vitoria', vencedores: [rival], motivo: `adversário ${erro}` }
      : { tipo: 'vitoria', vencedores: [assento], motivo: 'encaçapou a bola 8' };
    return;
  }
  if (faltas.length) { e.vez = rival; darMao(e, 'livre'); return; } // 4.9
  const acertou = !seguranca && sim.encacapadas.some((x) => x.n === bola && x.cacapa === cacapa);
  if (acertou && !e.grupos[assento]) { // 4.4
    const g = grupoDe(bola)!;
    e.grupos[assento] = g;
    e.grupos[rival] = outro(g);
    eventos.push({ assento, texto: `ficou com as bolas ${NOME_GRUPO[g]}` });
  }
  if (!acertou) e.vez = rival; // 4.5
}
