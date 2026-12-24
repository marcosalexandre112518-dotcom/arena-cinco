import { SALDO_INICIAL } from '../motores/politica.ts';
import type { Secao } from './index.ts';

export type Documento = { id: string; titulo: string; versao: string; secoes: Secao[] };
export const AVISO_RASCUNHO = 'Rascunho de produto para ambiente de teste. Não é parecer jurídico e precisa de validação antes de qualquer uso comercial.';
const PENDENTE = '[a definir]';

export const DOCUMENTOS: Documento[] = [
  { id: 'termos', titulo: 'Termos de uso do protótipo', versao: '0.1', secoes: [
    { titulo: 'O que é', itens: ['Um ambiente de demonstração de jogos entre pessoas. Não há depósito, pagamento, aposta, prêmio em dinheiro ou saque.', 'A plataforma não joga contra você. Robôs aparecem só no treino, sempre identificados.'] },
    { titulo: 'Sua conta', itens: ['Uma conta por pessoa. Use dados de teste; não informe documentos.', 'Você responde pelo uso da sua senha e pode encerrar sessões abertas nas configurações.'] },
    { titulo: 'Disponibilidade', itens: ['O serviço pode parar, mudar ou ter dados apagados durante os testes. Partidas interrompidas seguem o regulamento do jogo.'] },
    { titulo: 'Suspensão', itens: ['Contas podem ser suspensas por violar a política de conduta. O motivo é registrado e informado, e cabe contestação pelo suporte.'] },
    { titulo: 'Campos pendentes', itens: [`Empresa responsável: ${PENDENTE}. País de operação e lei aplicável: ${PENDENTE}. Endereço e contato oficial: ${PENDENTE}. Idade mínima: ${PENDENTE}.`, 'A plataforma não possui nem alega licença ou autorização em qualquer país.'] },
  ] },
  { id: 'privacidade', titulo: 'Política de privacidade provisória', versao: '0.1', secoes: [
    { titulo: 'Dados que coletamos', itens: [
      'Cadastro: nome, nome de usuário, e-mail e senha (guardada só como código derivado, que não permite ler a senha).',
      'Uso: partidas, jogadas, créditos fictícios, favoritos, limites, chamados e denúncias.',
      'Segurança: data das sessões, navegador e um código derivado do endereço de rede. O endereço em si não é gravado no banco.',
    ] },
    { titulo: 'O que não pedimos', itens: ['CPF, passaporte, biometria, dados bancários ou foto de documento.'] },
    { titulo: 'Para que usamos', itens: ['Fazer os jogos funcionarem, manter histórico e ranking, atender chamados e investigar trapaças.', 'Não há publicidade nem ferramenta de rastreamento de terceiros.'] },
    { titulo: 'Quem vê', itens: ['Outras pessoas veem nome de usuário, avatar e estatísticas. Você pode esconder o perfil e o histórico nas configurações.', 'A administração vê dados da conta para moderar. Seu e-mail nunca aparece para outros jogadores.'] },
    { titulo: 'Cookies', itens: ['Um cookie de sessão, necessário para manter você conectado.'] },
    { titulo: 'Prazo e exclusão', itens: [`Prazo de guarda: ${PENDENTE}. Peça a exclusão da conta pelo suporte.`, `Responsável pelo tratamento e canal oficial: ${PENDENTE}.`] },
  ] },
  { id: 'conduta', titulo: 'Conduta, antifraude, disputas e suporte', versao: '0.1', secoes: [
    { titulo: 'Não é permitido', itens: ['Usar programas para jogar no seu lugar, explorar falhas ou tentar obter informação oculta.', 'Combinar resultados, usar mais de uma conta na mesma partida ou passar informação ao parceiro por fora.', 'Abandonar partidas de propósito para prejudicar alguém.'] },
    { titulo: 'Como detectamos', itens: ['O servidor registra sinais, como excesso de jogadas recusadas, contas da mesma rede na mesma partida e confrontos repetidos entre as mesmas pessoas.', 'Um sinal não é prova. Nenhuma punição é automática: uma pessoa da equipe examina e registra o fundamento.'] },
    { titulo: 'Disputas', itens: ['Abra o histórico, escolha a partida e use “Denunciar irregularidade”. Você recebe aviso quando houver resposta.', 'Resultados não são alterados pela administração.'] },
    { titulo: 'Suporte', itens: ['Os chamados ficam na página Suporte. Prazo de resposta: ' + PENDENTE + '.'] },
  ] },
  { id: 'moedas', titulo: 'Política de moedas fictícias', versao: '0.1', secoes: [
    { titulo: 'O que são', itens: ['Créditos de demonstração para testar o fluxo das salas. Não têm valor econômico.', 'Não podem ser comprados, vendidos, transferidos, trocados ou sacados.'] },
    { titulo: 'Como funcionam', itens: [`Cada conta começa com ${SALDO_INICIAL} moedas. Quem estiver abaixo disso pode restaurar o saldo inicial na Carteira de teste.`, 'A comissão mostrada é um percentual de exemplo, definido só para demonstrar o cálculo.', 'Empates e cancelamentos devolvem a entrada inteira.'] },
    { titulo: 'Futuro', itens: ['Uma eventual versão com valor monetário depende de definição de país, avaliação jurídica de cada jogo e autorizações. Saldos desta demonstração não serão convertidos.'] },
  ] },
  { id: 'jogo-responsavel', titulo: 'Jogo responsável', versao: '0.1', secoes: [
    { titulo: 'Seus limites', itens: ['Em Configurações você define um máximo de partidas por dia e um lembrete de tempo de uso.', 'Reduzir o limite vale na hora. Aumentar ou remover vale depois de 24 horas.'] },
    { titulo: 'Pausa', itens: ['Você pode se dar uma pausa de 1 a 30 dias. Durante a pausa não é possível entrar em salas, e ela não pode ser encurtada.'] },
    { titulo: 'Sinais de atenção', itens: ['Jogar para compensar derrotas, perder sono ou compromissos e esconder quanto joga são motivos para parar e conversar com alguém de confiança.', `Serviço de apoio local: ${PENDENTE}, conforme o país de operação.`] },
  ] },
];
