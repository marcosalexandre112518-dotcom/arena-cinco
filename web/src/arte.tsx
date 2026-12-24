import type { ReactNode } from 'react';
import type { IdJogo } from '../../motores/tipos.ts';

/** Ilustrações próprias, desenhadas em SVG. */
export function Simbolo({ c, className }: { c: string; className?: string }) {
  const f: Record<string, ReactNode> = {
    B: <path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z" />,
    M: <path d="M2 9c3-4 6-4 9 0s6 4 11-1v5c-4 5-8 5-11 1s-6-4-9 0zm0 8c3-4 6-4 9 0s6 4 11-1v3c-5 4-8 4-11 1s-6-3-9 0z" />,
    F: <path d="M21 3C10 3 4 7 4 14c0 2 .5 3.5 1 4.500C8 13 12 10 16 8c-4 3-8 7-10 13h2c1-2 1.5-3 2-3 8 1 11-6 11-15z" />,
    S: <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v4h-2zm0 18h2v4h-2zM1 11h4v2H1zm18 0h4v2h-4zM3.5 5 5 3.500l3 3L6.5 8zm12.5 12.5 1.5-1.5 3 3-1.5 1.500zM3.5 19l3-3L8 17.500l-3 3zM16 6.500l3-3L20.5 5l-3 3z" />,
  };
  return <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>{f[c]}</svg>;
}
export const NAIPE: Record<string, string> = {
  O: 'M12 1.5 20 12l-8 10.500L4 12z',
  C: 'M12 21.500C4 15 2 11.5 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 3.5-2 7-10 13.500z',
  E: 'M12 1.500c7 6 9.5 9 9.5 12.500a4.7 4.7 0 0 1-8.3 3c.2 2.3 1 4 2.3 5.500h-7c1.3-1.5 2.1-3.2 2.3-5.500a4.7 4.7 0 0 1-8.3-3C2.5 10.5 5 7.5 12 1.500z',
  P: 'M12 1.500a4.8 4.8 0 0 1 4 7.5 4.9 4.9 0 1 1-2.8 7.800c.2 2.3 1 4.2 2.3 5.700h-7c1.3-1.5 2.1-3.4 2.3-5.700A4.9 4.9 0 1 1 8 9a4.8 4.8 0 0 1 4-7.500z',
};
export const Naipe = ({ n, className }: { n: string; className?: string }) => <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d={NAIPE[n]} /></svg>;

const Carta = ({ x, y, r, n, v }: { x: number; y: number; r: number; n: string; v: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`} fill={n === 'O' || n === 'C' ? '#b3261e' : '#1c2433'}>
    <rect x="-41" y="-58" width="82" height="116" rx="9" fill="#fbf7ee" stroke="#0b1220" strokeOpacity=".35" />
    <text x="-32" y="-31" fontSize="28" fontWeight="800">{v}</text><path d={NAIPE[n]} transform="translate(-22 -12) scale(1.95)" />
  </g>
);
const CORES_BOLA = ['#f7f3e8', '#f2c230', '#2b63c9', '#d8392f', '#6b3fa0', '#ec7c26', '#1f8a55', '#8e2a2a', '#181b22'];
export function Bola({ n, r = 10, girar = 0 }: { n: number; r?: number; girar?: number }) {
  const cor = CORES_BOLA[n > 8 ? n - 8 : n];
  return (
    <g transform={girar ? `rotate(${girar})` : undefined}>
      <circle r={r} fill={n > 8 ? '#f7f3e8' : cor} stroke="#0b1220" strokeOpacity=".35" strokeWidth={r * 0.06} />
      {n > 8 && <path d={`M${-r * 0.8} ${-r * 0.6}A${r} ${r} 0 0 1 ${r * 0.8} ${-r * 0.6}L${r * 0.8} ${r * 0.6}A${r} ${r} 0 0 1 ${-r * 0.8} ${r * 0.6}z`} fill={cor} />}
      {n > 0 && <><circle r={r * 0.52} fill="#f7f3e8" /><text textAnchor="middle" y={r * 0.27} fontSize={r * 0.76} fontWeight="800" fill="#181b22">{n}</text></>}
      <ellipse cx={-r * 0.35} cy={-r * 0.45} rx={r * 0.22} ry={r * 0.14} fill="#fff" opacity=".55" />
    </g>
  );
}
export const Pedra = ({ clara, dama }: { clara: boolean; dama: boolean }) => (
  <svg viewBox="0 0 40 40" className="peca" aria-hidden>
    <circle cx="20" cy="20" r="19" fill={clara ? '#f6ecd8' : '#23262f'} stroke={clara ? '#a08a66' : '#8790a5'} strokeWidth="1.6" /><circle cx="20" cy="20" r="13.5" fill="none" stroke={clara ? '#c9b48e' : '#4d5569'} strokeWidth="2" />
    {dama && <path d="M10.5 26.5 9 14.500l6 4.5 5-7.5 5 7.5 6-4.5-1.5 12z" fill={clara ? '#b0720f' : '#f2b94b'} />}
  </svg>
);

const ARTE: Record<IdJogo, ReactNode> = {
  sueca: <><rect width="480" height="220" fill="#1a5744" /><circle cx="240" cy="120" r="150" fill="#22705a" /><ellipse cx="240" cy="190" rx="170" ry="20" fill="#123f31" />
    <Carta x={138} y={126} r={-24} n="E" v="R" /><Carta x={205} y={106} r={-8} n="C" v="7" /><Carta x={274} y={106} r={8} n="P" v="V" /><Carta x={341} y={126} r={24} n="O" v="A" /></>,
  dama: <><rect width="480" height="220" fill="#4a3127" /><g transform="translate(240 118) scale(1 .56) rotate(45)">{Array.from({ length: 64 }, (_, i) => <rect key={i} x={(i % 8) * 46 - 184} y={(i >> 3) * 46 - 184} width="46" height="46" fill={((i >> 3) + i) % 2 ? '#7d5640' : '#d8c3a2'} />)}</g>
    {[[150, 88, 1], [240, 62, 0], [305, 100, 0], [208, 128, 1], [272, 152, 1], [360, 132, 0], [120, 146, 0]].map(([x, y, c], i) => <g key={i} transform={`translate(${x} ${y})`}><ellipse cy="11" rx="27" ry="16" fill={c ? '#b89d73' : '#0f1116'} /><ellipse rx="27" ry="16" fill={c ? '#f6ecd8' : '#2b303c'} /><ellipse rx="18" ry="10" fill="none" stroke={c ? '#c9b48e' : '#5a6379'} strokeWidth="2.5" /></g>)}</>,
  cores: <><rect width="480" height="220" fill="#221f3d" /><circle cx="90" cy="30" r="90" fill="#2e2954" /><circle cx="410" cy="200" r="110" fill="#2e2954" />
    {([['B', '#ef6a4c', '4', 120, 128, -20], ['M', '#58a8f2', '9', 200, 104, -7], ['F', '#5fc27e', '2', 282, 104, 7], ['S', '#f3c544', '7', 362, 128, 20]] as const).map(([s, c, n, x, y, r]) => <g key={s} transform={`translate(${x} ${y}) rotate(${r})`}><rect x="-44" y="-64" width="88" height="128" rx="13" fill={c} stroke="#f6f1e6" strokeWidth="5" /><text textAnchor="middle" y="20" fontSize="60" fontWeight="800" fill="#0f1520">{n}</text><g transform="translate(-36 -57)" color="#0f1520"><svg width="22" height="22" viewBox="0 0 24 24"><Simbolo c={s} /></svg></g></g>)}</>,
  sinuca: <><rect width="480" height="220" fill="#43291c" /><rect x="26" y="26" width="480" height="230" rx="10" fill="#15696b" /><circle cx="34" cy="34" r="25" fill="#0a0e15" /><path d="M66 196 470 26" stroke="#e0b67a" strokeWidth="9" strokeLinecap="round" transform="translate(180 90)" /><path d="M128 144 70 72" stroke="#fff" strokeOpacity=".5" strokeWidth="2" strokeDasharray="6 8" />
    {[[92, 98, 8], [146, 168, 0], [250, 74, 3], [318, 122, 11], [390, 66, 6], [300, 190, 14]].map(([x, y, n]) => <g key={n} transform={`translate(${x} ${y})`}><ellipse cx="5" cy="17" rx="20" ry="8" fill="#0c4546" /><Bola n={n} r={21} /></g>)}</>,
  naval: <><rect width="480" height="220" fill="#12355a" />{Array.from({ length: 13 }, (_, i) => <path key={i} d={`M${i * 40} 0V220`} stroke="#2a5f94" />)}{Array.from({ length: 6 }, (_, i) => <path key={i} d={`M0 ${i * 40 + 20}H480`} stroke="#2a5f94" />)}
    <path d="M86 40h142c20 0 30 20 30 20s-10 20-30 20H86c-10 0-10-40 0-40z" fill="#93a3ba" /><rect x="118" y="50" width="46" height="20" rx="4" fill="#66778f" /><circle cx="196" cy="60" r="8" fill="#66778f" /><path d="M286 140h100c18 0 28 20 28 20s-10 20-28 20H286c-10 0-10-40 0-40z" fill="#93a3ba" /><rect x="312" y="151" width="36" height="18" rx="4" fill="#66778f" />
    {[[340, 60], [140, 160], [60, 120], [420, 80]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="8" fill="#dbe8f7" />)}{[[300, 160], [220, 60]].map(([x, y]) => <g key={x} transform={`translate(${x} ${y})`}><circle r="17" fill="#d8392f" opacity=".35" /><circle r="9" fill="#ff6a5c" /></g>)}</>,
};
export const Arte = ({ jogo }: { jogo: IdJogo }) => <svg viewBox="0 0 480 220" preserveAspectRatio="xMidYMid slice" aria-hidden fontFamily="'Archivo Variable', sans-serif">{ARTE[jogo]}</svg>;

const TONS = ['#5b9bff', '#56d9a2', '#f2b94b', '#ff8a8a', '#b79bff', '#5fd0dd'];
export function Avatar({ n, nome, robo, t = 34 }: { n: number; nome: string; robo?: boolean; t?: number }) {
  const cor = robo ? '#8492ab' : TONS[n % 6];
  return (
    <svg viewBox="0 0 40 40" width={t} height={t} className="avatar" aria-hidden><rect width="40" height="40" rx="20" fill={cor} />{n >= 6 && !robo && <path d="M0 40 40 0v40z" fill="#0b1220" opacity=".16" />}
      {robo ? <g fill="#0b1220"><rect x="10" y="14" width="20" height="15" rx="4" /><path d="M19 8h2v7h-2z" /><circle cx="16" cy="21" r="2.2" fill={cor} /><circle cx="24" cy="21" r="2.2" fill={cor} /></g> : <text x="20" y="26.5" textAnchor="middle" fontSize="18" fontWeight="750" fill="#0b1220">{nome[0]?.toUpperCase()}</text>}</svg>
  );
}
export const Marca = () => <svg viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="8" fill="#5b9bff" /><path d="M16 5.5 26 13l-3.8 12H9.800L6 13z" fill="none" stroke="#0b1220" strokeWidth="3" strokeLinejoin="round" /><circle cx="16" cy="16.5" r="3" fill="#0b1220" /></svg>;
