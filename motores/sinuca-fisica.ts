/** Física 2D da mesa de 9 pés (medidas em metros). Determinística: mesma entrada, mesma saída. */
export const COMP = 2.54, LARG = 1.27, R = 0.028575;
export const X_COZINHA = COMP / 4, X_MARCA = (COMP * 3) / 4;
export const VEL_MAX = 7.5, VEL_MIN = 0.25;
const G = 9.81, ATRITO_DESLIZE = 0.2, ATRITO_ROLAMENTO = 0.013, REST_BOLA = 0.95, REST_TABELA = 0.8;
const DT = 1 / 1000, FPS = 30, TEMPO_MAX = 40;

export type Bola = { n: number; x: number; y: number; ativa: boolean };
export type Tacada = { angulo: number; forca: number; efeito: number }; // força 0..1; efeito -1 (recuo) a 1 (avanço)
export type Quadro = [n: number, x: number, y: number][]; // décimos de milímetro; x = -1: encaçapada
export type Simulacao = {
  bolas: Bola[];
  primeira: number | null; // primeira bola tocada pela branca
  primeiraNaCozinha: boolean; // tocou bola acima da linha sem a branca ter cruzado a linha
  encacapadas: { n: number; cacapa: number }[];
  tabelaDepois: boolean; // alguma bola foi à tabela após o primeiro contato
  bolasNaTabela: number; // quantas bolas numeradas tocaram tabela
  quadros: Quadro[];
  duracao: number;
};

const L2 = COMP / 2, B = 0.083, M = 0.0675;
export const CACAPAS = [
  { x: -0.018, y: -0.018, r: 0.0625, nome: 'canto superior esquerdo' },
  { x: L2, y: -0.035, r: 0.057, nome: 'meio superior' },
  { x: COMP + 0.018, y: -0.018, r: 0.0625, nome: 'canto superior direito' },
  { x: -0.018, y: LARG + 0.018, r: 0.0625, nome: 'canto inferior esquerdo' },
  { x: L2, y: LARG + 0.035, r: 0.057, nome: 'meio inferior' },
  { x: COMP + 0.018, y: LARG + 0.018, r: 0.0625, nome: 'canto inferior direito' },
];
type Seg = { x1: number; y1: number; x2: number; y2: number; tabela: number };
/** Seis tabelas e, em cada boca, o bico inclinado (142° nos cantos, 104° no meio). */
export const SEGMENTOS: Seg[] = (() => {
  const s: Seg[] = [], cx = 0.047, cy = 0.037, mx = 0.012, my = 0.0485;
  for (const [y, f] of [[0, -1], [LARG, 1]] as const) {
    const t = y ? 2 : 0;
    s.push({ x1: B, y1: y, x2: L2 - M, y2: y, tabela: t }, { x1: L2 + M, y1: y, x2: COMP - B, y2: y, tabela: t + 1 });
    s.push({ x1: B, y1: y, x2: B - cx, y2: y + f * cy, tabela: t }, { x1: L2 - M, y1: y, x2: L2 - M + mx, y2: y + f * my, tabela: t });
    s.push({ x1: L2 + M, y1: y, x2: L2 + M - mx, y2: y + f * my, tabela: t + 1 }, { x1: COMP - B, y1: y, x2: COMP - B + cx, y2: y + f * cy, tabela: t + 1 });
  }
  for (const [x, f] of [[0, -1], [COMP, 1]] as const) {
    const t = x ? 5 : 4;
    s.push({ x1: x, y1: B, x2: x, y2: LARG - B, tabela: t });
    s.push({ x1: x, y1: B, x2: x + f * cy, y2: B - cx, tabela: t }, { x1: x, y1: LARG - B, x2: x + f * cy, y2: LARG - B + cx, tabela: t });
  }
  return s;
})();

/** v = velocidade; s = velocidade de rolamento (igual a v quando a bola rola sem deslizar). */
type Corpo = { n: number; x: number; y: number; vx: number; vy: number; sx: number; sy: number; ativa: boolean; movendo: boolean; colada: Set<number> };

export function posicaoLivre(bolas: Bola[], x: number, y: number, ignorar = 0): boolean {
  return x >= R && x <= COMP - R && y >= R && y <= LARG - R
    && bolas.every((b) => !b.ativa || b.n === ignorar || Math.hypot(b.x - x, b.y - y) >= 2 * R - 1e-9);
}

export function simular(inicio: Bola[], t: Tacada, gravar = true): Simulacao {
  const cs: Corpo[] = inicio.map((b) => ({ ...b, vx: 0, vy: 0, sx: 0, sy: 0, movendo: false, colada: new Set<number>() }));
  for (const c of cs) if (c.ativa) {
    if (c.y - R < 1e-4) c.colada.add(c.x < L2 ? 0 : 1);
    if (LARG - c.y - R < 1e-4) c.colada.add(c.x < L2 ? 2 : 3);
    if (c.x - R < 1e-4) c.colada.add(4);
    if (COMP - c.x - R < 1e-4) c.colada.add(5);
  }
  const branca = cs.find((c) => c.n === 0)!;
  const v0 = VEL_MIN + (VEL_MAX - VEL_MIN) * t.forca ** 1.6;
  branca.vx = Math.cos(t.angulo) * v0; branca.vy = Math.sin(t.angulo) * v0;
  branca.sx = branca.vx * t.efeito; branca.sy = branca.vy * t.efeito;
  branca.movendo = true;

  const sim: Simulacao = { bolas: [], primeira: null, primeiraNaCozinha: false, encacapadas: [], tabelaDepois: false, bolasNaTabela: 0, quadros: [], duracao: 0 };
  const naTabela = new Set<number>();
  let cruzou = branca.x >= X_COZINHA;
  const ultimo = new Map<number, string>();
  const quadro = () => {
    const q: Quadro = [];
    for (const c of cs) {
      const p: [number, number] = c.ativa ? [Math.round(c.x * 10000), Math.round(c.y * 10000)] : [-1, -1];
      if (ultimo.get(c.n) !== p.join()) { ultimo.set(c.n, p.join()); q.push([c.n, ...p]); }
    }
    sim.quadros.push(q);
  };
  if (gravar) quadro();

  const passos = TEMPO_MAX / DT, porQuadro = Math.round(1 / FPS / DT);
  let k = 0;
  for (; k < passos; k++) {
    let algum = false;
    for (const c of cs) {
      if (!c.ativa || !c.movendo) continue;
      algum = true;
      const ux = c.vx - c.sx, uy = c.vy - c.sy, u = Math.hypot(ux, uy), d = ATRITO_DESLIZE * G * DT;
      if (u > 3.5 * d) { // deslizando: o atrito freia v e acelera o rolamento (5/2 da esfera maciça)
        c.vx -= (d * ux) / u; c.vy -= (d * uy) / u;
        c.sx += (2.5 * d * ux) / u; c.sy += (2.5 * d * uy) / u;
      } else {
        c.vx = c.sx = (5 * c.vx + 2 * c.sx) / 7; c.vy = c.sy = (5 * c.vy + 2 * c.sy) / 7;
        const v = Math.hypot(c.vx, c.vy), f = ATRITO_ROLAMENTO * G * DT;
        if (v <= f) { c.vx = c.vy = c.sx = c.sy = 0; c.movendo = false; }
        else { const m = 1 - f / v; c.vx = c.sx = c.vx * m; c.vy = c.sy = c.vy * m; }
      }
      c.x += c.vx * DT; c.y += c.vy * DT;
    }
    if (!algum) break;

    for (let volta = 0; volta < 12; volta++) {
      let bateu = false;
      for (let i = 0; i < cs.length; i++) {
        const a = cs[i];
        if (!a.ativa) continue;
        for (let j = i + 1; j < cs.length; j++) {
          const b = cs[j];
          if (!b.ativa || (!a.movendo && !b.movendo)) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
          if (d2 >= 4 * R * R) continue;
          const wx = b.vx - a.vx, wy = b.vy - a.vy, aprox = dx * wx + dy * wy;
          if (aprox >= 0) continue;
          // Recua ao instante exato do contato para obter a normal correta.
          const A = wx * wx + wy * wy, C = d2 - 4 * R * R;
          const tau = Math.min(DT, Math.max(0, (aprox + Math.sqrt(Math.max(0, aprox * aprox - A * C))) / A));
          a.x -= a.vx * tau; a.y -= a.vy * tau; b.x -= b.vx * tau; b.y -= b.vy * tau;
          const nx0 = b.x - a.x, ny0 = b.y - a.y, h = Math.hypot(nx0, ny0) || 1, nx = nx0 / h, ny = ny0 / h;
          const imp = ((1 + REST_BOLA) / 2) * ((a.vx - b.vx) * nx + (a.vy - b.vy) * ny);
          if (imp > 0) {
            a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny;
            a.movendo = b.movendo = true;
            bateu = true;
            if (sim.primeira === null && (a.n === 0 || b.n === 0)) {
              const alvo = a.n === 0 ? b : a;
              sim.primeira = alvo.n;
              sim.primeiraNaCozinha = !cruzou && alvo.x < X_COZINHA;
            }
          }
          a.x += a.vx * tau; a.y += a.vy * tau; b.x += b.vx * tau; b.y += b.vy * tau;
        }
      }
      if (!bateu) break;
    }

    for (const c of cs) {
      if (!c.ativa || !c.movendo) continue;
      if (c.n === 0 && c.x >= X_COZINHA) cruzou = true;
      if (c.x > 0.1 && c.x < COMP - 0.1 && c.y > 0.05 && c.y < LARG - 0.05) { c.colada.clear(); continue; }
      let cac = CACAPAS.findIndex((p) => (c.x - p.x) ** 2 + (c.y - p.y) ** 2 < p.r * p.r);
      if (cac < 0 && (c.x < -0.04 || c.y < -0.04 || c.x > COMP + 0.04 || c.y > LARG + 0.04)) {
        const ds = CACAPAS.map((p) => Math.hypot(c.x - p.x, c.y - p.y));
        cac = ds.indexOf(Math.min(...ds));
      }
      if (cac >= 0) {
        c.ativa = c.movendo = false;
        c.vx = c.vy = 0;
        sim.encacapadas.push({ n: c.n, cacapa: cac });
        continue;
      }
      for (const s of SEGMENTOS) {
        const ex = s.x2 - s.x1, ey = s.y2 - s.y1;
        const p = Math.max(0, Math.min(1, ((c.x - s.x1) * ex + (c.y - s.y1) * ey) / (ex * ex + ey * ey)));
        const dx = c.x - (s.x1 + p * ex), dy = c.y - (s.y1 + p * ey), d = Math.hypot(dx, dy);
        if (d >= R + 1e-4) { c.colada.delete(s.tabela); continue; }
        if (d >= R || d === 0) continue;
        const nx = dx / d, ny = dy / d, vn = c.vx * nx + c.vy * ny;
        c.x += nx * (R - d); c.y += ny * (R - d);
        if (vn >= 0) continue;
        c.vx -= (1 + REST_TABELA) * vn * nx; c.vy -= (1 + REST_TABELA) * vn * ny;
        const sn = c.sx * nx + c.sy * ny; // a borracha consome a maior parte do giro contra a tabela
        c.sx -= 0.7 * sn * nx; c.sy -= 0.7 * sn * ny;
        if (c.colada.has(s.tabela)) continue; // colada não conta como "ir à tabela" (WPA 2.7)
        if (c.n !== 0) naTabela.add(c.n);
        if (sim.primeira !== null) sim.tabelaDepois = true;
      }
    }
    if (gravar && k % porQuadro === porQuadro - 1) quadro();
  }
  if (gravar) quadro();
  sim.bolasNaTabela = naTabela.size;
  sim.duracao = k * DT;
  sim.bolas = cs.map(({ n, x, y, ativa }) => ({ n, x, y, ativa }));
  return sim;
}
