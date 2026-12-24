export class Erro extends Error {
  status: number;
  codigo: string;
  constructor(msg: string, status = 400, codigo = 'invalido') { super(msg); this.status = status; this.codigo = codigo; }
}
export function texto(v: unknown, campo: string, min: number, max: number): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) throw new Erro(`${campo}: use de ${min} a ${max} caracteres.`);
  return s;
}
export function numero(v: unknown, campo: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new Erro(`${campo}: valor inválido.`);
  return v;
}
