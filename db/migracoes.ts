/**
 * Estrutura do banco (SPEC 9). Cada item da lista é uma "migração": uma mudança de estrutura
 * aplicada uma única vez, em ordem. Nunca altere uma migração já publicada; acrescente uma nova.
 *
 * Convenções: datas "AAAA-MM-DD"; momentos em ISO 8601 UTC; peso sempre em kg; energia em kcal;
 * tempo em minutos inteiros; booleanos como 0/1. Todo registro pertence a um usuário.
 */
export const MIGRACOES: string[] = [
  `
  CREATE TABLE usuario (
    id INTEGER PRIMARY KEY,
    criado_em TEXT NOT NULL
  );

  -- SPEC 3.1, 3.6, 3.7 e progresso do cadastro (SPEC 3)
  CREATE TABLE perfil (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    sexo TEXT CHECK (sexo IN ('masculino', 'feminino')),
    nascimento TEXT,
    altura_cm REAL CHECK (altura_cm > 0),
    gordura_percentual REAL CHECK (gordura_percentual > 0 AND gordura_percentual < 100),
    gordura_metodo TEXT,
    unidade TEXT NOT NULL DEFAULT 'kg' CHECK (unidade IN ('kg', 'lb')),
    fuso TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    idioma TEXT NOT NULL DEFAULT 'pt-BR',
    triagem_gravidez_amamentacao INTEGER CHECK (triagem_gravidez_amamentacao IN (0, 1)),
    triagem_transtorno_alimentar INTEGER CHECK (triagem_transtorno_alimentar IN (0, 1)),
    triagem_condicao_saude INTEGER CHECK (triagem_condicao_saude IN (0, 1)),
    triagem_respondida_em TEXT,
    etapa_cadastro TEXT NOT NULL DEFAULT 'corpo',
    atualizado_em TEXT NOT NULL
  );

  -- SPEC 3.1: o peso é uma série de registros com data (um por dia; registrar de novo substitui)
  CREATE TABLE registro_peso (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    kg REAL NOT NULL CHECK (kg > 0),
    registrado_em TEXT NOT NULL,
    PRIMARY KEY (usuario_id, data)
  );

  -- SPEC 3.2 e 9: meta versionada; só uma ativa por usuário
  CREATE TABLE meta (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    peso_alvo_kg REAL NOT NULL CHECK (peso_alvo_kg > 0),
    modo TEXT NOT NULL CHECK (modo IN ('data', 'ritmo')),
    data_alvo TEXT,
    ritmo_unidade TEXT CHECK (ritmo_unidade IN ('kg', 'percentual')),
    ritmo_valor REAL CHECK (ritmo_valor > 0),
    ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    versao_parametros TEXT NOT NULL,
    criada_em TEXT NOT NULL,
    CHECK ((modo = 'data' AND data_alvo IS NOT NULL) OR (modo = 'ritmo' AND ritmo_unidade IS NOT NULL AND ritmo_valor IS NOT NULL))
  );
  CREATE UNIQUE INDEX meta_uma_ativa ON meta(usuario_id) WHERE ativa = 1;

  -- SPEC 3.3: dois perfis de dia, cada um com seu orçamento de 24 h
  CREATE TABLE perfil_dia_bloco (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL CHECK (tipo IN ('util', 'folga')),
    codigo TEXT NOT NULL,
    minutos INTEGER NOT NULL CHECK (minutos > 0),
    PRIMARY KEY (usuario_id, tipo, codigo)
  );

  -- SPEC 3.3: quais dias da semana usam cada perfil (0 = segunda ... 6 = domingo)
  CREATE TABLE dia_semana_tipo (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    dia_semana INTEGER NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    tipo TEXT NOT NULL CHECK (tipo IN ('util', 'folga')),
    PRIMARY KEY (usuario_id, dia_semana)
  );

  -- SPEC 3.4: rotina de treino planejada
  CREATE TABLE treino_planejado (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    codigo TEXT NOT NULL,
    minutos INTEGER NOT NULL CHECK (minutos > 0),
    esforco INTEGER NOT NULL CHECK (esforco BETWEEN 1 AND 10),
    grupo_muscular TEXT,
    aproximado INTEGER NOT NULL DEFAULT 0 CHECK (aproximado IN (0, 1)),
    atividade_real TEXT,
    ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    criado_em TEXT NOT NULL
  );
  CREATE TABLE treino_planejado_dia (
    treino_id INTEGER NOT NULL REFERENCES treino_planejado(id) ON DELETE CASCADE,
    dia_semana INTEGER NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    PRIMARY KEY (treino_id, dia_semana)
  );

  -- SPEC 3.4: pedidos de atividades que faltam no catálogo
  CREATE TABLE pedido_atividade (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    codigo_aproximado TEXT,
    criado_em TEXT NOT NULL
  );

  -- SPEC 3.5: plano alimentar por tipo de dia
  CREATE TABLE plano_refeicao (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    tipo_dia TEXT NOT NULL CHECK (tipo_dia IN ('util', 'folga')),
    nome TEXT NOT NULL,
    ordem INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE plano_item (
    id INTEGER PRIMARY KEY,
    refeicao_id INTEGER NOT NULL REFERENCES plano_refeicao(id) ON DELETE CASCADE,
    alimento TEXT NOT NULL,
    quantidade REAL NOT NULL CHECK (quantidade > 0),
    unidade TEXT NOT NULL,
    kcal REAL NOT NULL CHECK (kcal >= 0)
  );

  -- SPEC 6.2 e 9: dia registrado. Dia sem linha nesta tabela é "presumido".
  CREATE TABLE dia (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('confirmado', 'alterado', 'pendente', 'presumido')),
    o_que_mudou TEXT CHECK (o_que_mudou IN ('comida', 'treino', 'ambos')),
    estimativa INTEGER NOT NULL DEFAULT 0 CHECK (estimativa IN (0, 1)),
    ingestao_baixa_confirmada INTEGER NOT NULL DEFAULT 0 CHECK (ingestao_baixa_confirmada IN (0, 1)),
    gasto_real REAL,
    ingestao REAL,
    deficit_planejado REAL,
    saldo REAL,
    fechado_em TEXT,
    atualizado_em TEXT NOT NULL,
    PRIMARY KEY (usuario_id, data)
  );

  -- SPEC 6.3: ajustes de treino no dia (feito com ajuste, não feito, trocado, extra)
  CREATE TABLE treino_ajuste (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('feito', 'nao_feito', 'trocado', 'extra')),
    treino_planejado_id INTEGER REFERENCES treino_planejado(id),
    codigo TEXT,
    minutos INTEGER CHECK (minutos > 0),
    esforco INTEGER CHECK (esforco BETWEEN 1 AND 10),
    criado_em TEXT NOT NULL,
    CHECK (tipo = 'extra' OR treino_planejado_id IS NOT NULL),
    CHECK (tipo NOT IN ('trocado', 'extra') OR (codigo IS NOT NULL AND minutos IS NOT NULL))
  );
  CREATE INDEX treino_ajuste_dia ON treino_ajuste(usuario_id, data);

  -- SPEC 6.1 e 9: refeições realizadas (registro só das exceções). Uma refeição pode substituir
  -- uma refeição do plano (ex.: "jantei fora" no lugar do jantar planejado) ou ser extra.
  -- Pular uma refeição = registrar a substituição com 0 kcal.
  CREATE TABLE refeicao (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    nome TEXT NOT NULL,
    substitui_plano_refeicao_id INTEGER REFERENCES plano_refeicao(id) ON DELETE SET NULL,
    criado_em TEXT NOT NULL
  );
  CREATE INDEX refeicao_dia ON refeicao(usuario_id, data);
  CREATE TABLE refeicao_item (
    id INTEGER PRIMARY KEY,
    refeicao_id INTEGER NOT NULL REFERENCES refeicao(id) ON DELETE CASCADE,
    alimento TEXT NOT NULL,
    quantidade REAL CHECK (quantidade > 0),
    unidade TEXT,
    kcal REAL NOT NULL CHECK (kcal >= 0),
    origem TEXT NOT NULL CHECK (origem IN ('manual', 'estimativa', 'base_nutricional'))
  );

  -- SPEC 6.4, 6.5 e 9: histórico das escolhas de deslize e de saldo
  CREATE TABLE escolha (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('deslize', 'saldo')),
    opcoes_json TEXT NOT NULL,
    recomendada TEXT,
    escolhida TEXT NOT NULL,
    criado_em TEXT NOT NULL
  );

  -- SPEC 9: histórico da configuração de parâmetros (uma cópia de cada versão usada)
  CREATE TABLE configuracao_historico (
    versao TEXT PRIMARY KEY,
    conteudo_json TEXT NOT NULL,
    registrado_em TEXT NOT NULL
  );
  `,
  // 2: rascunho da meta durante o cadastro (SPEC decisão 32: a meta só é salva na revisão final)
  `
  CREATE TABLE rascunho_meta (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    definicao_json TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  `,
  // 3: item do plano alimentar ligado a um alimento da TACO (decisão 28); kcal recalculada pela quantidade
  `
  ALTER TABLE plano_item ADD COLUMN taco_id INTEGER;
  `,
  // 4: montador de dieta (SPEC 3.8, decisão 45): opções equivalentes por refeição e respostas do questionário
  `
  ALTER TABLE plano_item ADD COLUMN opcao INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE plano_item ADD COLUMN opcao_nome TEXT;
  CREATE TABLE preferencia_dieta (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    respostas_json TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  `,
];
