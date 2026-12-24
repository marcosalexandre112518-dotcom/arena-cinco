/** Conta única da distribuição de créditos fictícios, usada pelo servidor e pelo simulador da carteira. Só inteiros. */
export function calcularAcerto(entrada: number, jogadores: number, vencedores: number, comissaoPct: number) {
  const total = entrada * jogadores;
  const comissaoCheia = Math.floor((total * comissaoPct) / 100);
  // O que não divide por igual volta para os vencedores, nunca para a plataforma.
  const premio = Math.min(Math.ceil((total - comissaoCheia) / vencedores), Math.floor(total / vencedores));
  return { total, premio, comissao: total - premio * vencedores };
}
