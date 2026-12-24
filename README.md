# Arena Cinco (nome provisório)

Demonstração, em português do Brasil, de uma plataforma de jogos competitivos entre pessoas: Sueca, Dama, Cartas de Cores, Sinuca (bola 8) e Batalha Naval.

**Só usa moedas fictícias, sem valor econômico.** Não há depósito, Pix, pagamento nem saque. O projeto não é licenciado, homologado ou autorizado em nenhum país, e as políticas incluídas são rascunhos sem revisão jurídica.

## Como rodar

Requer Node.js 24 ou mais novo. Não precisa instalar banco de dados.

```
npm install
npm run build
npm start
```

Abra http://localhost:4600. A administração fica em http://localhost:4600/admin.

Na primeira execução o servidor cria seis contas fictícias e grava as senhas, sorteadas, em `dados/contas-teste.txt`:

| Usuário | Onde entra |
|---|---|
| `ana_teste`, `bruno_teste`, `carla_teste`, `diego_teste` | `/entrar` |
| `moderacao`, `administracao` | `/admin` |

Para testar partidas entre contas no mesmo computador, use navegadores diferentes ou janelas anônimas. Para sortear novas senhas, pare o servidor e rode `npm run contas-teste`.

Para apagar todos os dados da demonstração, pare o servidor e apague a pasta `dados`.

## Configuração

Opcional. Copie `.env.example` para `.env`: porta, nome da marca, percentual fictício de comissão, `DATABASE_URL` para PostgreSQL externo e SMTP para verificar e-mails. Sem SMTP, as contas funcionam e aparecem como "não verificado".

## Publicar a demonstração

O GitHub Pages não serve: ele só entrega arquivos estáticos, e as partidas dependem do servidor. O arquivo `render.yaml` descreve a hospedagem na Render, ligada ao repositório do GitHub:

1. Em https://dashboard.render.com, entre com o GitHub e escolha **New > Blueprint**.
2. Selecione este repositório e confirme. O link aparece no serviço `arena-cinco`.
3. A senha de `administracao` está em **Environment > ADMIN_SENHA**.

No plano gratuito, o site dorme após 15 minutos sem uso e leva cerca de um minuto para voltar. O banco gratuito expira 30 dias depois de criado.

## Testes

| Comando | O que cobre |
|---|---|
| `npm run check` | Tipos |
| `npm run test:motores` | Regras dos cinco jogos |
| `npm run test:servidor` | Partidas em rede, integridade, prazos, contas, campeonato, treino |
| `npm run test:postgres` | Os testes do servidor em um PostgreSQL real e temporário |
| `npm run test:e2e` | Interface no Chrome e no Edge instalados (rode `npm run build` antes). Aceita uma parte: `-- tabuleiro`, `cartas`, `telas` ou `acoes` |

Os testes usam bancos descartáveis e não tocam em `dados/`. As imagens das telas ficam em `testes/saida/`.

## Estrutura

- `motores/`: regras dos jogos, sem rede nem banco
- `regulamentos/`: textos versionados dos jogos e políticas provisórias
- `server/`: contas, salas, partidas, carteira e administração
- `web/`: interface
- `PLANO.md`: arquitetura, decisões e critérios de aceite
- `docs/OPERACAO-FUTURA.md`: o que precisa acontecer antes de qualquer operação com dinheiro

## Limites conhecidos

- Um único processo. Para mais de uma instância será preciso Redis ou equivalente.
- Sem recuperação de senha por e-mail e sem segundo fator de autenticação.
- Os sinais de conluio são indícios simples para revisão humana, não detecção de fraude.
- A física da sinuca é bidimensional: sem efeito lateral, massé ou salto.
- Os robôs servem para treino, não têm nível ajustável.
