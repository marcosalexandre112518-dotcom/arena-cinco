# Plano de implementação

Plataforma web de jogos competitivos entre pessoas (P2P). **Esta versão é uma demonstração**: usa só créditos fictícios, sem depósito, pagamento, aposta ou saque.

## Arquitetura

```
navegador (React) ── HTTP /api ──┐
        └────── Socket.IO ───────┤
                                 ▼
                      servidor Node (TypeScript)
        contas · salas · partidas · carteira · administração
                 │                         │
          motores/ (regras puras)     PostgreSQL
```

| Decisão | Motivo |
|---|---|
| Node 24+ executando TypeScript direto | Sem etapa de build no servidor |
| React + Vite, servidos pelo mesmo processo | Uma porta e um comando |
| PostgreSQL. Sem `DATABASE_URL`, usa PGlite (Postgres embutido, dados em `dados/`) | Roda sem instalar banco; o SQL é o mesmo |
| Sem Redis | Um único processo atende a validação. Passa a ser necessário com mais de uma instância |
| Motores são funções puras `(estado, assento, ação, sorteio) → estado` | Testáveis sem rede; o servidor é o único que os executa para valer |
| Cada ação grava estado, evento e, se for a última, o acerto de créditos na mesma transação | Saldo, histórico e resultado não divergem |
| Carteira em partidas dobradas (toda transação soma zero) | Uma única consulta audita o sistema inteiro |
| Física da sinuca calculada só no servidor; o cliente reproduz os quadros | Os dois jogadores veem a mesma tacada |

## Decisões de regra

As variantes estão em `regulamentos/` e cada uma tem versão. Pontos em que a fonte deixava escolha:

- **Dama**: capítulo 5 das regras FMJD de 64 casas (variante brasileira). Pedra que passa pela última linha durante a captura continua como pedra.
- **Sueca**: o texto da Copag se contradiz sobre a carta de trunfo; vale a última carta do distribuidor. Não adotamos redistribuição por mão fraca, regra dos quatro ases nem ponto extra após 60 a 60.
- **Batalha Naval**: jogo básico do manual de 1967, um tiro por turno. O tipo do navio é informado no acerto, como no manual.
- **Sinuca**: bola 8 da WPA, texto em vigor desde 15/09/2025. A disputa pela saída vira sorteio.
- **Cartas de Cores**: baralho e regras próprios.

## Etapas

Marcadas em 24/12/2026, depois de `check`, `test:motores`, `test:servidor`, `test:postgres` e das quatro partes de `test:e2e` passarem.

- [x] 1. Arquitetura, contas de teste, lobby, navegação, banco e regulamentos
- [x] 2. Salas, tempo real, reconexão e Dama
- [x] 3. Batalha Naval e Sueca
- [x] 4. Cartas de Cores e Sinuca
- [x] 5. Carteira fictícia, ranking, histórico e administração
- [x] 6. Testes integrados, revisão em celular e documentação

## Critérios de aceite

- [x] Dama e Batalha Naval completas entre duas contas em navegadores diferentes
- [x] Sueca completa com quatro contas
- [x] Cartas de Cores: cores, números, ações, compra, turno e vitória
- [x] Sinuca: mira, força, colisões, caçapas, faltas, turnos e vitória
- [x] Servidor recusa jogada inválida, repetida e fora de turno
- [x] Reconexão não duplica ação nem muda resultado
- [x] Saldo e histórico conferem com o resultado
- [x] Regulamentos acessíveis antes e durante a partida
- [x] Interface correta em computador e celular
- [x] Nenhuma transação real, chave de pagamento ou dado pessoal de produção

## Fase bloqueada: operação com valor monetário

Não implementada e sem código preparatório. Só pode ser aberta depois de: escolha do país e da moeda, avaliação jurídica de cada jogo, autorizações aplicáveis, provedores elegíveis, verificação de idade e identidade, e auditoria de segurança.
