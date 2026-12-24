import { exigir, inteiro, objeto, type Evento, type Motor, type Resultado } from './tipos.ts';

/** Damas de 64 casas, variante brasileira (FMJD, regras oficiais de 64 casas, cap. 3 a 8 com as diferenças do cap. 5). */
export type Peca = 0 | 1 | 2 | -1 | -2; // positivo = brancas; módulo 2 = dama
export type Lance = { caminho: number[]; capturadas: number[] };
export interface EstadoDama {
  tab: Peca[]; // 64 casas; índice = linha * 8 + coluna; a1 = 0
  brancas: number; // assento das brancas
  turno: 1 | -1;
  posicoes: string[]; // desde o último lance irreversível
  semProgresso: number; // meios-lances só de damas, sem captura
  desdeMaterial: number; // meios-lances desde mudança de material
  naDiagonal: number; // meios-lances com a dama solitária na grande diagonal (8.6)
  proposta: number | null;
  ultimaProposta: [number, number]; // meio-lance da última proposta de cada assento
  lances: number;
  ultimo: Lance | null;
  notacao: string[];
  fim: Resultado | null;
}

export const casaEscura = (i: number) => ((i >> 3) + (i & 7)) % 2 === 0;
export const nomeCasa = (i: number) => 'abcdefgh'[i & 7] + ((i >> 3) + 1);
const DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const andar = (i: number, dl: number, dc: number): number => {
  const l = (i >> 3) + dl, c = (i & 7) + dc;
  return l < 0 || l > 7 || c < 0 || c > 7 ? -1 : l * 8 + c;
};
const cor = (p: Peca) => Math.sign(p);
const promove = (casa: number, lado: number) => (casa >> 3) === (lado === 1 ? 7 : 0);

function capturasDe(tab: Peca[], origem: number): Lance[] {
  const p = tab[origem], lado = cor(p), t = [...tab], out: Lance[] = [];
  t[origem] = 0; // a casa de origem fica vazia; as capturadas só saem no fim (4.11)
  const seguir = (casa: number, caminho: number[], cap: number[]) => {
    let continuou = false;
    for (const [dl, dc] of DIRS) {
      let i = andar(casa, dl, dc);
      if (Math.abs(p) === 2) while (i >= 0 && t[i] === 0) i = andar(i, dl, dc);
      if (i < 0 || t[i] === 0 || cor(t[i]) === lado || cap.includes(i)) continue;
      let j = andar(i, dl, dc);
      while (j >= 0 && t[j] === 0) {
        continuou = true;
        seguir(j, [...caminho, j], [...cap, i]);
        if (Math.abs(p) === 1) break;
        j = andar(j, dl, dc);
      }
    }
    if (!continuou && cap.length) out.push({ caminho, capturadas: cap });
  };
  seguir(origem, [origem], []);
  return out;
}

export function lancesLegais(tab: Peca[], lado: 1 | -1): Lance[] {
  const caps: Lance[] = [], simples: Lance[] = [];
  for (let i = 0; i < 64; i++) if (cor(tab[i]) === lado) caps.push(...capturasDe(tab, i));
  if (caps.length) {
    const max = Math.max(...caps.map((c) => c.capturadas.length)); // lei da maioria (5.1)
    return caps.filter((c) => c.capturadas.length === max);
  }
  for (let i = 0; i < 64; i++) {
    if (cor(tab[i]) !== lado) continue;
    for (const [dl, dc] of DIRS) {
      if (Math.abs(tab[i]) === 1) {
        if (dl !== lado) continue;
        const j = andar(i, dl, dc);
        if (j >= 0 && tab[j] === 0) simples.push({ caminho: [i, j], capturadas: [] });
      } else for (let j = andar(i, dl, dc); j >= 0 && tab[j] === 0; j = andar(j, dl, dc))
        simples.push({ caminho: [i, j], capturadas: [] });
    }
  }
  return simples;
}

export function executar(tab: Peca[], l: Lance): Peca[] {
  const t = [...tab], de = l.caminho[0], para = l.caminho.at(-1)!;
  const p = t[de];
  t[de] = 0;
  for (const c of l.capturadas) t[c] = 0;
  // Só promove quem PARA na última linha (3.6, 5.2 e 5.3).
  t[para] = Math.abs(p) === 1 && promove(para, cor(p)) ? ((2 * cor(p)) as Peca) : p;
  return t;
}

export function contar(tab: Peca[], lado: number) {
  let pedras = 0, damas = 0, casaDama = -1;
  tab.forEach((p, i) => {
    if (p === lado) pedras++;
    if (p === 2 * lado) { damas++; casaDama = i; }
  });
  return { pedras, damas, total: pedras + damas, casaDama };
}
const chave = (e: EstadoDama) => e.turno + e.tab.join('');

/** Situação de "três peças (com dama) contra uma dama", art. 8.6. Devolve a casa da dama solitária. */
function solitaria(tab: Peca[]): { forte: ReturnType<typeof contar>; casa: number } | null {
  const b = contar(tab, 1), p = contar(tab, -1);
  if (p.total === 1 && p.damas === 1) return { forte: b, casa: p.casaDama };
  if (b.total === 1 && b.damas === 1) return { forte: p, casa: b.casaDama };
  return null;
}

function empatePorRegra(e: EstadoDama): string | null {
  if (e.posicoes.filter((k) => k === e.posicoes.at(-1)).length >= 3) return 'mesma posição repetida três vezes';
  if (e.semProgresso >= 30) return '15 lances de cada lado só com damas e sem captura';
  const s = solitaria(e.tab);
  if (s) {
    if (s.forte.damas >= 3 && e.desdeMaterial >= 30) return 'três ou mais damas contra uma sem captura em 15 lances';
    if (s.forte.total === 3 && s.forte.damas >= 1 && e.naDiagonal >= 10) return 'três peças contra uma dama na grande diagonal por 5 lances';
    if (s.forte.total <= 2 && s.forte.damas >= 1 && e.desdeMaterial >= 10) return 'final de até duas peças contra uma dama por 5 lances';
  }
  const b = contar(e.tab, 1), p = contar(e.tab, -1), n = b.total + p.total;
  if (b.damas && p.damas) {
    if (n >= 4 && n <= 5 && e.desdeMaterial >= 60) return 'final de 4 ou 5 peças sem mudança em 30 lances';
    if (n >= 6 && n <= 7 && e.desdeMaterial >= 120) return 'final de 6 ou 7 peças sem mudança em 60 lances';
  }
  return null;
}

const ladoDe = (e: EstadoDama, assento: number) => (assento === e.brancas ? 1 : -1) as 1 | -1;
const assentoDe = (e: EstadoDama, lado: number) => (lado === 1 ? e.brancas : 1 - e.brancas);
const INTERVALO_PROPOSTA = 20;

export const dama: Motor<EstadoDama> = {
  id: 'dama', versao: 'dama-br-1.0', minJogadores: 2, maxJogadores: 2, segundosPorTurno: 90,

  criar(_n, sorteio) {
    const tab = Array<Peca>(64).fill(0);
    for (let i = 0; i < 64; i++) if (casaEscura(i)) { if (i < 24) tab[i] = 1; else if (i >= 40) tab[i] = -1; }
    const e: EstadoDama = {
      tab, brancas: sorteio(2), turno: 1, posicoes: [], semProgresso: 0, desdeMaterial: 0, naDiagonal: 0,
      proposta: null, ultimaProposta: [-INTERVALO_PROPOSTA, -INTERVALO_PROPOSTA], lances: 0, ultimo: null, notacao: [], fim: null,
    };
    e.posicoes.push(chave(e));
    return e;
  },

  vez: (e) => (e.fim ? [] : [assentoDe(e, e.turno)]),
  resultado: (e) => e.fim,
  semVersao: (_e, a) => (a as any)?.tipo === 'propor-empate',

  aplicar(e0, assento, bruto) {
    exigir(!e0.fim, 'A partida já terminou.');
    const a = objeto(bruto), e = structuredClone(e0), eventos: Evento[] = [];
    if (a.tipo === 'propor-empate') {
      exigir(e.proposta === null, 'Já existe uma proposta de empate aguardando resposta.');
      exigir(e.lances - e.ultimaProposta[assento] >= INTERVALO_PROPOSTA, 'Aguarde 10 lances para propor empate de novo.');
      e.proposta = assento;
      e.ultimaProposta[assento] = e.lances;
      return { estado: e, eventos: [{ assento, texto: 'propôs empate' }] };
    }
    if (a.tipo === 'responder-empate') {
      exigir(e.proposta !== null && e.proposta !== assento, 'Não há proposta de empate para responder.');
      exigir(typeof a.aceitar === 'boolean', 'Formato de ação inválido.');
      e.proposta = null;
      if (a.aceitar) e.fim = { tipo: 'empate', motivo: 'acordo entre os jogadores' };
      return { estado: e, eventos: [{ assento, texto: a.aceitar ? 'aceitou o empate' : 'recusou o empate' }] };
    }
    exigir(a.tipo === 'mover' && Array.isArray(a.caminho) && a.caminho.length >= 2 && a.caminho.length <= 14
      && a.caminho.every((c) => inteiro(c, 0, 63)), 'Formato de ação inválido.');
    exigir(assentoDe(e, e.turno) === assento, 'Não é a sua vez.');
    const pedido = a.caminho.join();
    const legais = lancesLegais(e.tab, e.turno);
    const l = legais.find((x) => x.caminho.join() === pedido);
    if (!l) {
      const captura = legais[0]?.capturadas.length;
      exigir(false, captura
        ? `Captura obrigatória: capture ${captura === 1 ? 'a peça' : `${captura} peças`}.` : 'Movimento inválido.');
    }
    const eraPedra = Math.abs(e.tab[l.caminho[0]]) === 1;
    e.tab = executar(e.tab, l);
    const promoveu = eraPedra && Math.abs(e.tab[l.caminho.at(-1)!]) === 2;
    const irreversivel = eraPedra || l.capturadas.length > 0;
    e.semProgresso = irreversivel ? 0 : e.semProgresso + 1;
    e.desdeMaterial = promoveu || l.capturadas.length ? 0 : e.desdeMaterial + 1;
    const s = solitaria(e.tab);
    const naDiag = s && s.casa % 9 === 0 && s.forte.total === 3 && s.forte.damas >= 1;
    e.naDiagonal = naDiag && e.desdeMaterial > 0 ? e.naDiagonal + 1 : 0;
    e.turno = -e.turno as 1 | -1;
    e.lances++;
    e.ultimo = l;
    if (irreversivel) e.posicoes = [];
    e.posicoes.push(chave(e));
    const nota = l.capturadas.length ? l.caminho.map(nomeCasa).join(':') : l.caminho.map(nomeCasa).join('-');
    e.notacao.push(nota);
    eventos.push({ assento, texto: nota + (promoveu ? ' (dama)' : '') });
    if (e.proposta !== null && e.proposta !== assento) {
      e.proposta = null;
      eventos.push({ assento, texto: 'recusou o empate ao jogar' });
    }

    const seguintes = lancesLegais(e.tab, e.turno);
    if (!seguintes.length) {
      const semPecas = contar(e.tab, e.turno).total === 0;
      e.fim = { tipo: 'vitoria', vencedores: [assento], motivo: semPecas ? 'capturou todas as peças' : 'adversário sem movimentos' };
    } else {
      const motivo = empatePorRegra(e);
      // Os artigos 8.6 e 8.7 ressalvam a posição vencedora: captura disponível adia o empate.
      if (motivo && !seguintes[0].capturadas.length) e.fim = { tipo: 'empate', motivo };
    }
    return { estado: e, eventos };
  },

  visao(e, assento) {
    const minha = !e.fim && assentoDe(e, e.turno) === assento;
    const { posicoes: _p, ...resto } = e;
    return { ...resto, meuLado: ladoDe(e, assento), legais: minha ? lancesLegais(e.tab, e.turno) : [],
      podeProporEmpate: !e.fim && e.proposta === null && e.lances - e.ultimaProposta[assento] >= INTERVALO_PROPOSTA };
  },

  retirar(e0, assento, motivo) {
    const e = structuredClone(e0);
    e.fim = { tipo: 'vitoria', vencedores: [1 - assento], motivo };
    return { estado: e, eventos: [{ assento, texto: `perdeu: ${motivo}` }] };
  },
};
