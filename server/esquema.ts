export const ESQUEMA = `
create table if not exists usuarios (
  id int generated always as identity primary key,
  nome text not null, usuario text not null, usuario_chave text not null unique, email text not null unique,
  senha text not null, papel text not null default 'jogador' check (papel in ('jogador','moderador','admin')),
  avatar int not null default 0, conta_teste boolean not null default false, email_verificado_em timestamptz,
  perfil_publico boolean not null default true, historico_publico boolean not null default true,
  limite_partidas int, limite_novo int, limite_vigente_em timestamptz, lembrete_min int not null default 60, pausa_ate timestamptz,
  suspenso_em timestamptz, suspenso_motivo text, criado_em timestamptz not null default now());
create table if not exists sessoes (
  id int generated always as identity primary key, token text not null unique,
  usuario_id int not null references usuarios(id), escopo text not null, navegador text not null, origem text not null,
  criada_em timestamptz not null default now(), vista_em timestamptz not null default now(), expira_em timestamptz not null);
create table if not exists verificacoes (token text primary key, usuario_id int not null references usuarios(id), expira_em timestamptz not null);
create table if not exists favoritos (usuario_id int not null references usuarios(id), jogo text not null, primary key (usuario_id, jogo));

create table if not exists campeonatos (
  id int generated always as identity primary key, nome text not null, jogo text not null, tamanho int not null,
  criador_id int not null references usuarios(id), status text not null default 'inscricoes', campeao_id int references usuarios(id),
  criado_em timestamptz not null default now());
create table if not exists inscricoes (campeonato_id int not null references campeonatos(id), usuario_id int not null references usuarios(id), primary key (campeonato_id, usuario_id));
create table if not exists confrontos (
  id int generated always as identity primary key, campeonato_id int not null references campeonatos(id),
  fase int not null, posicao int not null, a_id int not null references usuarios(id), b_id int not null references usuarios(id),
  vencedor_id int references usuarios(id), partida_id uuid, unique (campeonato_id, fase, posicao));

create table if not exists partidas (
  id uuid primary key, jogo text not null, regras text not null, modo text not null check (modo in ('treino','amistosa','competitiva','campeonato')),
  entrada int not null default 0 check (entrada >= 0), comissao_pct int not null default 0,
  status text not null default 'ativa' check (status in ('ativa','concluida','cancelada')),
  estado jsonb not null, versao int not null default 0, resultado jsonb, motivo text, confronto_id int references confrontos(id),
  criada_em timestamptz not null default now(), terminada_em timestamptz);
create index if not exists partidas_status on partidas(status);
create table if not exists participacoes (
  partida_id uuid not null references partidas(id), assento int not null, usuario_id int references usuarios(id), robo text,
  resultado text, premio int not null default 0, elo_antes int, elo_depois int, primary key (partida_id, assento));
create index if not exists participacoes_usuario on participacoes(usuario_id);
create table if not exists eventos (
  id int generated always as identity primary key, partida_id uuid not null references partidas(id), versao int not null, acao_id text not null,
  assento int, tipo text not null, acao jsonb, textos jsonb not null, criado_em timestamptz not null default now(), unique (partida_id, acao_id));
create table if not exists classificacoes (
  usuario_id int not null references usuarios(id), jogo text not null, elo int not null default 1200,
  v int not null default 0, d int not null default 0, e int not null default 0, primary key (usuario_id, jogo));

-- Créditos fictícios em partidas dobradas: a soma dos valores de cada transação é zero.
create table if not exists carteiras (conta text primary key, saldo int not null default 0, check (saldo >= 0 or conta = 'emissao'));
create table if not exists transacoes (
  chave text primary key, tipo text not null, partida_id uuid references partidas(id), criado_em timestamptz not null default now());
create table if not exists lancamentos (
  id int generated always as identity primary key, chave text not null references transacoes(chave), conta text not null references carteiras(conta),
  valor int not null check (valor <> 0), saldo_apos int not null, unique (chave, conta));
create index if not exists lancamentos_conta on lancamentos(conta, id);

create table if not exists notificacoes (
  id int generated always as identity primary key, usuario_id int not null references usuarios(id), texto text not null, link text,
  lida boolean not null default false, criada_em timestamptz not null default now());
create table if not exists chamados (
  id int generated always as identity primary key, usuario_id int not null references usuarios(id), assunto text not null,
  status text not null default 'aberto', criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table if not exists mensagens (
  id int generated always as identity primary key, chamado_id int not null references chamados(id), autor_id int not null references usuarios(id),
  equipe boolean not null, texto text not null, criada_em timestamptz not null default now());
create table if not exists denuncias (
  id int generated always as identity primary key, partida_id uuid not null references partidas(id), autor_id int not null references usuarios(id),
  motivo text not null, detalhe text not null, status text not null default 'aberta', parecer text, criada_em timestamptz not null default now(),
  resolvida_em timestamptz, unique (partida_id, autor_id));
create table if not exists sinais (
  id int generated always as identity primary key, tipo text not null, usuario_id int references usuarios(id), partida_id uuid references partidas(id),
  detalhe text not null, criado_em timestamptz not null default now());
create table if not exists auditoria (
  id int generated always as identity primary key, autor_id int references usuarios(id), acao text not null, alvo text, fundamento text, criado_em timestamptz not null default now());
create table if not exists jogos (jogo text primary key, ativo boolean not null default true);
create table if not exists regras_versoes (jogo text not null, versao text not null, conteudo jsonb not null, codigo text not null, publicada_em timestamptz not null default now(), primary key (jogo, versao, codigo));
create table if not exists avisos (id int generated always as identity primary key, texto text not null, ativo boolean not null default true, criado_em timestamptz not null default now());

create or replace function somente_insercao() returns trigger language plpgsql as $$ begin raise exception 'registro imutável: %', tg_table_name; end $$;
create or replace trigger eventos_imutaveis before update or delete on eventos for each row execute function somente_insercao();
create or replace trigger lancamentos_imutaveis before update or delete on lancamentos for each row execute function somente_insercao();
create or replace trigger transacoes_imutaveis before update or delete on transacoes for each row execute function somente_insercao();
create or replace trigger auditoria_imutavel before update or delete on auditoria for each row execute function somente_insercao();
create or replace function resultado_final() returns trigger language plpgsql as $$ begin
  if old.status <> 'ativa' then raise exception 'partida encerrada não pode ser alterada'; end if; return new; end $$;
create or replace trigger partidas_resultado before update on partidas for each row execute function resultado_final();
`;
