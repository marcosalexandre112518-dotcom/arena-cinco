import { ENTRADAS, RECONEXAO_S, RETOMADA_S } from '../motores/politica.ts';
import { MOTORES } from '../motores/index.ts';
import { MAO_INICIAL, PENALIDADE_AVISO, BARALHO } from '../motores/cores.ts';
import type { IdJogo } from '../motores/tipos.ts';

export type Secao = { titulo: string; itens: string[] };
export type Regulamento = {
  id: IdJogo; nome: string; resumo: string; modalidade: string; jogadores: string; versao: string;
  fonte: { texto: string; url?: string }; secoes: Secao[];
};
const seg = (id: IdJogo) => MOTORES[id].segundosPorTurno;

const finais = (id: IdJogo, o: { tempo: string; desistencia?: string; saida?: string }): Secao[] => [
  { titulo: 'Tempo de jogada', itens: [`Cada vez dura até ${seg(id)} segundos, contados pelo servidor. ${o.tempo}`] },
  { titulo: 'Desistência', itens: [o.desistencia ?? 'Quem desiste perde a partida. A desistência pede confirmação e não pode ser desfeita.'] },
  { titulo: 'Desconexão', itens: [
    `Quem perde a conexão tem ${RECONEXAO_S} segundos para voltar. O relógio da vez continua correndo durante a ausência.`,
    `Ao voltar, a partida continua do ponto registrado no servidor. Vencido o prazo, ${o.saida ?? 'o ausente perde por abandono'}.`,
    'Se todos os participantes estiverem desconectados quando o prazo vencer, a partida é cancelada e as entradas fictícias são devolvidas.',
    `Se o servidor reiniciar, a partida é retomada e todos têm ${RETOMADA_S} segundos para voltar. Se não puder ser retomada, é cancelada com devolução.`,
  ] },
  { titulo: 'Créditos fictícios', itens: [
    `Partidas amistosas e de treino não usam créditos. Salas competitivas de demonstração usam entrada de ${ENTRADAS.join(', ')} moedas fictícias, sem valor econômico.`,
    'Vitória: o total das entradas, menos a comissão de exemplo, vai para quem venceu. Empate ou cancelamento: devolução integral, sem comissão.',
  ] },
  { titulo: 'Controvérsias', itens: [
    'Vale o registro do servidor: cada jogada fica gravada com horário e ordem.',
    'Pelo histórico, qualquer participante pode denunciar uma irregularidade. A equipe examina os registros. Ninguém da administração pode alterar o resultado de uma partida.',
  ] },
];
const perdeNoTempo = 'Esgotado o tempo, quem estava na vez perde a partida.';

export const REGULAMENTOS: Record<IdJogo, Regulamento> = {
  sueca: {
    id: 'sueca', nome: 'Sueca', modalidade: 'Cartas em duplas', jogadores: '4 jogadores', versao: MOTORES.sueca.versao,
    resumo: 'Duas duplas, quarenta cartas e um naipe que manda na mesa.',
    fonte: { texto: 'Regras publicadas pela Copag, com as escolhas de variante indicadas aqui', url: 'https://blog.copag.com.br/blog/regras/sueca' },
    secoes: [
      { titulo: 'Objetivo', itens: ['Ser a primeira dupla a marcar 4 pontos de jogo, somando mais da metade dos 120 pontos em cada mão.'] },
      { titulo: 'Participantes', itens: ['Quatro pessoas em duas duplas. Parceiros sentam em lados opostos da mesa. A dupla é definida pelo lugar escolhido na sala.'] },
      { titulo: 'Materiais', itens: [
        'Baralho de 40 cartas: sem 8, 9, 10 e curingas.',
        'Força em cada naipe, da maior para a menor: Ás, 7, Rei, Valete, Dama, 6, 5, 4, 3, 2.',
        'Valor: Ás 11, 7 vale 10, Rei 4, Valete 3, Dama 2. As outras valem zero. Total de 120 pontos.',
      ] },
      { titulo: 'Preparação', itens: [
        'O servidor sorteia o primeiro distribuidor e embaralha com gerador aleatório seguro. O corte é dispensado.',
        'Cada pessoa recebe 10 cartas. A última carta do distribuidor é mostrada a todos e seu naipe é o trunfo.',
        'A cada mão, a distribuição passa para a pessoa à direita.',
      ] },
      { titulo: 'Ordem das jogadas', itens: ['O jogo corre para a direita (sentido anti-horário).', 'Começa quem está à direita do distribuidor. Depois, quem vence a vaza começa a próxima.'] },
      { titulo: 'Ações permitidas', itens: [
        'Na sua vez, jogar uma carta.',
        'Quem tem carta do naipe que abriu a vaza deve jogar esse naipe. Quem não tem pode jogar qualquer carta, inclusive trunfo.',
        'Vence a vaza o trunfo mais forte. Sem trunfo na mesa, vence a carta mais forte do naipe que a abriu.',
      ] },
      { titulo: 'Ações proibidas', itens: [
        'Deixar de acompanhar o naipe tendo como fazê-lo (renúncia). O sistema recusa a jogada, então não há penalidade a aplicar.',
        'Mostrar cartas ou combinar jogadas com o parceiro. A mesa não tem conversa. Combinar por fora viola a política de conduta.',
      ] },
      { titulo: 'Pontuação da mão', itens: ['De 61 a 90 pontos: 1 ponto de jogo.', 'De 91 a 119: 2 pontos.', '120: 4 pontos, encerrando a partida.', '60 a 60: ninguém pontua e a próxima mão vale o normal.'] },
      { titulo: 'O que esta variante não usa', itens: ['Pedido de nova distribuição por mão fraca, regra dos quatro ases e ponto extra depois de um 60 a 60.'] },
      { titulo: 'Vitória e empate', itens: ['Vence a primeira dupla que chegar a 4 pontos. A partida não termina empatada.'] },
      ...finais('sueca', { tempo: 'Esgotado o tempo, a dupla de quem estava na vez perde a partida.', desistencia: 'Quem desiste encerra a partida com derrota para a própria dupla.', saida: 'a dupla do ausente perde por abandono' }),
    ],
  },
  dama: {
    id: 'dama', nome: 'Dama', modalidade: 'Tabuleiro', jogadores: '2 jogadores', versao: MOTORES.dama.versao,
    resumo: 'O clássico brasileiro de 64 casas, com captura obrigatória e lei da maioria.',
    fonte: { texto: 'Federação Mundial de Damas (FMJD), regras oficiais de 64 casas, com o capítulo 5 (variante brasileira)', url: 'https://www.fmjd.org/downloads/64cb/Official_Rules_of_the_game_in_64_classic_draughts.pdf' },
    secoes: [
      { titulo: 'Objetivo', itens: ['Capturar ou bloquear todas as peças adversárias.'] },
      { titulo: 'Participantes', itens: ['Duas pessoas. O servidor sorteia quem joga com as brancas.'] },
      { titulo: 'Materiais', itens: ['Tabuleiro de 8 por 8, usando só as 32 casas escuras. Doze pedras para cada lado.'] },
      { titulo: 'Preparação', itens: ['As pedras ocupam as três primeiras linhas de cada lado. A primeira casa à esquerda de cada pessoa é escura.'] },
      { titulo: 'Ordem das jogadas', itens: ['As brancas começam. Depois, um lance de cada vez.'] },
      { titulo: 'Ações permitidas', itens: [
        'A pedra anda uma casa em diagonal, para a frente.',
        'A dama anda quantas casas livres quiser na diagonal, para a frente ou para trás.',
        'Pedras e damas capturam para a frente e para trás, saltando para uma casa livre atrás da peça adversária. A dama captura à distância e escolhe em qual casa livre parar.',
        'Se depois de um salto houver outra captura, a sequência continua no mesmo lance.',
        'Pedra que termina o lance na última linha vira dama.',
      ] },
      { titulo: 'Regras de captura', itens: [
        'Capturar é obrigatório.',
        'Havendo mais de uma opção, vale a que captura mais peças. Pedras e damas contam igual, e entre opções de mesmo número a escolha é livre.',
        'Durante a sequência pode-se passar mais de uma vez pela mesma casa vazia, nunca pela mesma peça. As capturadas saem do tabuleiro só no fim.',
        'Pedra que passa pela última linha no meio da captura e ainda pode capturar como pedra continua, e segue sendo pedra.',
        'Se dali só pudesse continuar como dama, ela para e é promovida. A captura como dama fica para um próximo lance.',
      ] },
      { titulo: 'Ações proibidas', itens: ['Mover fora da vez, ignorar uma captura ou parar no meio dela. O sistema recusa essas jogadas, sem penalidade.'] },
      { titulo: 'Vitória', itens: ['Quando a outra pessoa fica sem peças, fica sem movimentos na sua vez, desiste ou estoura o tempo.'] },
      { titulo: 'Empate', itens: [
        'Por acordo. Cada pessoa pode propor uma vez a cada 10 lances próprios; jogar sem responder equivale a recusar.',
        'A mesma posição, com a mesma pessoa na vez, pela terceira vez.',
        '15 lances de cada lado só com damas, sem captura.',
        'Três ou mais damas contra uma dama sozinha: 15 lances sem capturá-la.',
        'Três peças (ao menos uma dama) contra uma dama que se mantém na grande diagonal: 5 lances.',
        'Duas damas, dama e pedra ou uma dama, contra uma dama: 5 lances.',
        'Os dois lados com dama e sem captura nem promoção: 30 lances com 4 ou 5 peças no tabuleiro, 60 lances com 6 ou 7.',
        'Um lance, nesta contagem, é uma jogada de cada pessoa. A contagem recomeça quando as peças em jogo mudam. Se houver captura disponível, o empate espera por ela.',
      ] },
      ...finais('dama', { tempo: perdeNoTempo }),
    ],
  },
  cores: {
    id: 'cores', nome: 'Cartas de Cores', modalidade: 'Cartas de descarte', jogadores: '2 a 4 jogadores', versao: MOTORES.cores.versao,
    resumo: 'Combine cores e números, vire o jogo com as cartas de ação e esvazie a mão primeiro.',
    fonte: { texto: 'Jogo autoral desta plataforma, com nome provisório' },
    secoes: [
      { titulo: 'Objetivo', itens: ['Ser a primeira pessoa a jogar todas as cartas da mão.'] },
      { titulo: 'Participantes', itens: ['De 2 a 4 pessoas, cada uma por si.'] },
      { titulo: 'Materiais', itens: [
        `Baralho de ${BARALHO.length} cartas em quatro cores, cada uma com seu símbolo: Brasa (chama), Maré (onda), Folha (folha) e Sol (sol).`,
        'Em cada cor: números de 1 a 9, duas cópias de cada (18 cartas), 2 Bloqueios, 2 Inversões e 2 Compra 2.',
        'Curingas: 4 Prismas e 4 Prismas +3.',
      ] },
      { titulo: 'Preparação', itens: [`Cada pessoa recebe ${MAO_INICIAL} cartas. Uma carta de número abre a mesa.`, 'O servidor embaralha e sorteia quem começa.'] },
      { titulo: 'Ordem das jogadas', itens: ['O sentido inicial é o horário. A Inversão troca o sentido.'] },
      { titulo: 'Ações permitidas', itens: [
        'Jogar uma carta da cor vigente, do mesmo número ou do mesmo símbolo de ação da carta da mesa, ou um curinga.',
        'Sem carta que sirva, comprar uma. Se ela servir, pode ser jogada na hora ou guardada, passando a vez. Se não servir, a vez passa.',
      ] },
      { titulo: 'Cartas de ação', itens: [
        'Bloqueio: a próxima pessoa perde a vez. Com dois jogadores, quem jogou joga de novo.',
        'Inversão: troca o sentido. Com dois jogadores, funciona como Bloqueio.',
        'Compra 2: a próxima pessoa compra 2 cartas e perde a vez.',
        'Prisma: serve sobre qualquer carta e escolhe a próxima cor.',
        'Prisma +3: escolhe a próxima cor, e a próxima pessoa compra 3 e perde a vez. Só pode ser jogado por quem não tem na mão carta da cor vigente.',
        'Efeitos valem igual com 2, 3 ou 4 jogadores, salvo o indicado acima. Penalidades não se acumulam nem podem ser repassadas.',
      ] },
      { titulo: 'Aviso de última carta', itens: [
        'Ao jogar a penúltima carta, ligue o botão “Avisar última carta”.',
        `Quem não avisa compra ${PENALIDADE_AVISO} cartas na mesma hora.`,
      ] },
      { titulo: 'Ações proibidas', itens: ['Comprar tendo carta que serve, passar sem comprar, jogar outra carta depois de comprar. O sistema recusa essas jogadas.'] },
      { titulo: 'Monte esgotado', itens: ['As cartas descartadas, menos a da mesa, são embaralhadas e formam novo monte.', 'Se não houver o que comprar, a pessoa passa. Se todos passarem em seguida, vence quem tiver menos cartas.'] },
      { titulo: 'Vitória e empate', itens: ['Vence na hora quem joga a última carta, mesmo que seja de ação. O efeito dela não se aplica.', 'Só há empate se a rodada travar com duas ou mais pessoas com a menor quantidade de cartas.'] },
      ...finais('cores', { tempo: 'Esgotado o tempo, quem estava na vez sai da partida com derrota.', desistencia: 'Quem desiste sai com derrota e suas cartas voltam ao monte. Os demais continuam. Restando uma pessoa, ela vence.', saida: 'o ausente sai com derrota e os demais continuam' }),
    ],
  },
  sinuca: {
    id: 'sinuca', nome: 'Sinuca', modalidade: 'Bola 8', jogadores: '2 jogadores', versao: MOTORES.sinuca.versao,
    resumo: 'Limpe seu grupo, cante a caçapa e feche com a bola 8.',
    fonte: { texto: 'WPA Rules of Play, em vigor desde 15/09/2025, seções 1 a 4', url: 'https://www.wpapool.com/wp-content/uploads/2026/01/2026.01.02-WPA-Rules.pdf' },
    secoes: [
      { titulo: 'Objetivo', itens: ['Encaçapar as sete bolas do seu grupo e, depois, a bola 8 na caçapa cantada.'] },
      { titulo: 'Participantes', itens: ['Duas pessoas. A partida tem uma única mesa.'] },
      { titulo: 'Materiais', itens: ['Mesa de 9 pés com seis caçapas, bola branca e 15 bolas: lisas (1 a 7), a 8 e listradas (9 a 15).', 'O movimento das bolas é calculado pelo servidor e reproduzido igual para as duas pessoas.'] },
      { titulo: 'Preparação', itens: ['As bolas são armadas em triângulo, com a 8 no centro e uma de cada grupo nos cantos da base. O restante é sorteado.', 'Um sorteio do servidor substitui a disputa inicial pela saída.'] },
      { titulo: 'Tacada de saída', itens: [
        'A branca parte de qualquer ponto atrás da linha de saída. Não se canta bola.',
        'Caiu bola sem falta: a mesma pessoa continua e a mesa segue aberta.',
        'Não caiu bola e menos de quatro bolas numeradas foram à tabela: o adversário escolhe entre aceitar a mesa, rearmar e sair, ou rearmar e devolver a saída.',
        'Bola 8 encaçapada sem falta: quem saiu escolhe entre recolocar a 8 e continuar, ou rearmar e sair de novo.',
        'Bola 8 encaçapada com falta: o adversário escolhe entre recolocar a 8 e jogar com a branca na mão atrás da linha, ou rearmar e sair.',
        'Outra falta: o adversário aceita a mesa ou joga com a branca na mão atrás da linha. Se a branca caiu, resta a segunda opção.',
      ] },
      { titulo: 'Mesa aberta e grupos', itens: [
        'Depois da saída, a mesa está aberta: pode-se tocar primeiro qualquer bola, menos a 8.',
        'Os grupos são definidos quando alguém encaçapa legalmente a bola cantada na caçapa cantada.',
        'Se um grupo inteiro já tiver caído com a mesa aberta, é permitido cantar a 8.',
      ] },
      { titulo: 'Ordem das jogadas', itens: ['Continua na mesa quem encaçapa a bola cantada na caçapa cantada sem falta. Outras bolas que caírem ficam fora.', 'Quem declara defesa passa a vez no fim da tacada.'] },
      { titulo: 'Ações permitidas', itens: [
        'Escolher mira, força e efeito vertical; cantar bola e caçapa ou declarar defesa.',
        'Com a branca na mão atrás da linha e todas as bolas legais também atrás dela, pedir a recolocação da mais próxima da linha.',
        'Propor impasse. Se a outra pessoa aceitar, a mesa é rearmada e quem deu a saída original sai de novo.',
      ] },
      { titulo: 'Faltas e penalidades', itens: [
        'Encaçapar a branca.', 'Não tocar em nenhuma bola, ou tocar primeiro uma que não seja do seu grupo (ou a 8, na hora dela).',
        'Depois do contato, nenhuma bola cair nem ir à tabela. Bola que já estava encostada na tabela só conta se sair e voltar.',
        'Com a branca atrás da linha, tocar primeiro uma bola que também está atrás dela sem cruzar a linha.', 'Estourar o tempo.',
        'Penalidade: o adversário joga com a branca na mão, em qualquer ponto livre da mesa.',
      ] },
      { titulo: 'Ações proibidas', itens: ['Cantar bola que não seja sua, colocar a branca sobre outra bola ou jogar fora da vez. O sistema recusa.', 'Faltas físicas do jogo presencial (dois toques, condução, bola que salta da mesa) não ocorrem na mesa virtual.'] },
      { titulo: 'Vitória', itens: ['Encaçapar a 8 na caçapa cantada, sem falta, com o grupo já limpo antes da tacada.', 'Perde quem encaçapa a 8 com falta, antes de limpar o grupo ou em caçapa não cantada. Isso não vale para a saída.'] },
      { titulo: 'Empate', itens: ['Não há empate.'] },
      ...finais('sinuca', { tempo: 'Esgotado o tempo, é falta. Dois estouros seguidos da mesma pessoa encerram a partida com derrota.' }),
    ],
  },
  naval: {
    id: 'naval', nome: 'Batalha Naval', modalidade: 'Estratégia', jogadores: '2 jogadores', versao: MOTORES.naval.versao,
    resumo: 'Esconda sua frota, leia o mar adversário e afunde os cinco navios.',
    fonte: { texto: 'Manual do jogo clássico, edição retrô de 1967 (Hasbro), jogo básico', url: 'https://instructions.hasbro.com/en-us/instruction/battleship-game-retro-series-1967-edition' },
    secoes: [
      { titulo: 'Objetivo', itens: ['Afundar os cinco navios adversários primeiro.'] },
      { titulo: 'Participantes', itens: ['Duas pessoas.'] },
      { titulo: 'Materiais', itens: ['Uma grade de 10 por 10 para cada pessoa: linhas de A a J, colunas de 1 a 10.', 'Frota: Porta-aviões (5 casas), Encouraçado (4), Cruzador (3), Submarino (3) e Contratorpedeiro (2).'] },
      { titulo: 'Preparação', itens: [
        'Posicione os navios na horizontal ou na vertical, à mão ou no automático. Eles podem encostar, mas não se sobrepor nem sair da grade.',
        'Depois de confirmada, a frota não muda.', 'O servidor sorteia quem atira primeiro.',
      ] },
      { titulo: 'Ordem das jogadas', itens: ['Um tiro por vez. A vez passa sempre, mesmo no acerto.'] },
      { titulo: 'Ações permitidas', itens: ['Atirar em uma coordenada ainda não usada.', 'O resultado sai na hora: água, ou acerto com o tipo do navio atingido. O navio afunda quando todas as suas casas são atingidas, e isso é anunciado.'] },
      { titulo: 'Ações proibidas', itens: ['Repetir coordenada, atirar fora da grade ou fora da vez. O sistema recusa, sem penalidade.', 'Tentar ver a frota adversária. As posições dela não são enviadas ao seu navegador até o fim da partida.'] },
      { titulo: 'Vitória e empate', itens: ['Vence quem afunda a frota inteira primeiro. Não há empate.'] },
      ...finais('naval', { tempo: 'No posicionamento, a frota é colocada automaticamente ao fim do prazo. Durante os tiros, quem estoura o tempo perde a partida.' }),
    ],
  },
};
