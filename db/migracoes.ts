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
  // 5: montador de treino (SPEC 3.8, decisão 46): exercícios da ficha de cada treino montado e respostas do questionário
  `
  CREATE TABLE ficha_exercicio (
    id INTEGER PRIMARY KEY,
    treino_id INTEGER NOT NULL REFERENCES treino_planejado(id) ON DELETE CASCADE,
    ordem INTEGER NOT NULL,
    grupo TEXT NOT NULL,
    nome TEXT NOT NULL,
    series INTEGER NOT NULL CHECK (series > 0),
    repeticoes TEXT NOT NULL,
    descanso TEXT NOT NULL
  );
  CREATE TABLE preferencia_treino (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    respostas_json TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  `,
  // 6: objetivo da meta (decisão 47): emagrecer, recomposição ou manter (modo "manter", sem data);
  //    medidas de cintura e fotos de referência guardadas só no computador
  `
  CREATE TABLE meta_nova (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    objetivo TEXT NOT NULL DEFAULT 'emagrecer' CHECK (objetivo IN ('emagrecer', 'recomposicao', 'manter')),
    peso_alvo_kg REAL NOT NULL CHECK (peso_alvo_kg > 0),
    modo TEXT NOT NULL CHECK (modo IN ('data', 'ritmo', 'manter')),
    data_alvo TEXT,
    ritmo_unidade TEXT CHECK (ritmo_unidade IN ('kg', 'percentual')),
    ritmo_valor REAL CHECK (ritmo_valor > 0),
    ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    versao_parametros TEXT NOT NULL,
    criada_em TEXT NOT NULL,
    CHECK (
      (objetivo = 'emagrecer' AND ((modo = 'data' AND data_alvo IS NOT NULL) OR (modo = 'ritmo' AND ritmo_unidade IS NOT NULL AND ritmo_valor IS NOT NULL)))
      OR (objetivo IN ('recomposicao', 'manter') AND modo = 'manter')
    )
  );
  INSERT INTO meta_nova (id, usuario_id, objetivo, peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor, ativa, versao_parametros, criada_em)
    SELECT id, usuario_id, 'emagrecer', peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor, ativa, versao_parametros, criada_em FROM meta;
  DROP TABLE meta;
  ALTER TABLE meta_nova RENAME TO meta;
  CREATE UNIQUE INDEX meta_uma_ativa ON meta(usuario_id) WHERE ativa = 1;

  CREATE TABLE medida_cintura (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    cm REAL NOT NULL CHECK (cm > 0),
    PRIMARY KEY (usuario_id, data)
  );

  CREATE TABLE foto (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL CHECK (tipo IN ('atual', 'objetivo')),
    data TEXT NOT NULL,
    arquivo TEXT NOT NULL,
    criado_em TEXT NOT NULL
  );
  `,
  // 7: respostas das perguntas da rotina (decisão 50), para mostrar de novo ao refazer
  `
  CREATE TABLE preferencia_rotina (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    respostas_json TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  `,
  // 8: proteína do dia (decisão 57): proteína dos alimentos registrados e a opção do plano que a pessoa comeu.
  //    A opção comida é só para acompanhar a proteína; não muda as calorias do dia.
  `
  ALTER TABLE refeicao_item ADD COLUMN taco_id INTEGER;
  ALTER TABLE refeicao_item ADD COLUMN proteina_g REAL CHECK (proteina_g >= 0);
  CREATE TABLE opcao_comida (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    plano_refeicao_id INTEGER NOT NULL REFERENCES plano_refeicao(id) ON DELETE CASCADE,
    opcao INTEGER NOT NULL CHECK (opcao > 0),
    PRIMARY KEY (usuario_id, data, plano_refeicao_id)
  );
  `,
  // 9: progressão de carga (decisão 76): repetições e peso de cada série, por exercício, em cada treino
  `
  CREATE TABLE serie_registrada (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    treino_id INTEGER REFERENCES treino_planejado(id) ON DELETE SET NULL,
    exercicio TEXT NOT NULL,
    serie INTEGER NOT NULL CHECK (serie > 0),
    repeticoes INTEGER NOT NULL CHECK (repeticoes >= 0),
    peso_kg REAL CHECK (peso_kg >= 0)
  );
  CREATE INDEX serie_registrada_exercicio ON serie_registrada(usuario_id, exercicio, data);
  `,
  // 10: definir o corpo com nível de definição (decisão 92): % de gordura do começo, meta de %, nível e data;
  //     e a tabela do bonequinho do Perfil (decisão 93; o bonequinho saiu do app, a tabela ficou sem uso)
  `
  CREATE TABLE meta_nova (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    objetivo TEXT NOT NULL DEFAULT 'emagrecer' CHECK (objetivo IN ('emagrecer', 'recomposicao', 'manter')),
    peso_alvo_kg REAL NOT NULL CHECK (peso_alvo_kg > 0),
    modo TEXT NOT NULL CHECK (modo IN ('data', 'ritmo', 'manter')),
    data_alvo TEXT,
    ritmo_unidade TEXT CHECK (ritmo_unidade IN ('kg', 'percentual')),
    ritmo_valor REAL CHECK (ritmo_valor > 0),
    gordura_inicial_pct REAL CHECK (gordura_inicial_pct > 0 AND gordura_inicial_pct < 100),
    gordura_alvo_pct REAL CHECK (gordura_alvo_pct > 0 AND gordura_alvo_pct < 100),
    gordura_nivel TEXT CHECK (gordura_nivel IN ('definido', 'em_forma', 'media')),
    gordura_metodo TEXT CHECK (gordura_metodo IN ('medida', 'cintura')),
    ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    versao_parametros TEXT NOT NULL,
    criada_em TEXT NOT NULL,
    CHECK (
      (objetivo = 'emagrecer' AND ((modo = 'data' AND data_alvo IS NOT NULL) OR (modo = 'ritmo' AND ritmo_unidade IS NOT NULL AND ritmo_valor IS NOT NULL)))
      OR (objetivo IN ('recomposicao', 'manter') AND modo = 'manter')
      OR (objetivo = 'recomposicao' AND modo = 'data' AND data_alvo IS NOT NULL AND gordura_inicial_pct IS NOT NULL
          AND gordura_alvo_pct IS NOT NULL AND gordura_nivel IS NOT NULL AND gordura_metodo IS NOT NULL)
    )
  );
  INSERT INTO meta_nova (id, usuario_id, objetivo, peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor, ativa, versao_parametros, criada_em)
    SELECT id, usuario_id, objetivo, peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor, ativa, versao_parametros, criada_em FROM meta;
  DROP TABLE meta;
  ALTER TABLE meta_nova RENAME TO meta;
  CREATE UNIQUE INDEX meta_uma_ativa ON meta(usuario_id) WHERE ativa = 1;

  CREATE TABLE avatar (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    aparencia_json TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  `,
  // 11: alimentos da própria pessoa (decisão 97), como o whey: nome, porção em gramas, medida caseira e os valores
  //     da porção. Editar cria uma versão nova e desliga a antiga, para os dias já registrados não mudarem.
  `
  CREATE TABLE alimento_proprio (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    medida TEXT NOT NULL,
    porcao_g REAL NOT NULL CHECK (porcao_g > 0),
    kcal REAL NOT NULL CHECK (kcal >= 0),
    proteina_g REAL NOT NULL CHECK (proteina_g >= 0),
    carboidrato_g REAL NOT NULL CHECK (carboidrato_g >= 0),
    gordura_g REAL NOT NULL CHECK (gordura_g >= 0),
    ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    criado_em TEXT NOT NULL
  );
  `,
  // 12: água (decisão 102): o tamanho da garrafa da pessoa e quantas garrafas ela marcou como bebidas em cada dia.
  `
  CREATE TABLE agua_garrafa (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    ml INTEGER NOT NULL CHECK (ml > 0)
  );
  CREATE TABLE agua_dia (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    garrafas INTEGER NOT NULL CHECK (garrafas >= 0),
    PRIMARY KEY (usuario_id, data)
  );
  `,
  // 13: ganho de massa (decisão 111): objetivo "ganhar", com peso de chegada e ritmo em % do peso por semana.
  `
  CREATE TABLE meta_nova (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    objetivo TEXT NOT NULL DEFAULT 'emagrecer' CHECK (objetivo IN ('emagrecer', 'recomposicao', 'manter', 'ganhar')),
    peso_alvo_kg REAL NOT NULL CHECK (peso_alvo_kg > 0),
    modo TEXT NOT NULL CHECK (modo IN ('data', 'ritmo', 'manter')),
    data_alvo TEXT,
    ritmo_unidade TEXT CHECK (ritmo_unidade IN ('kg', 'percentual')),
    ritmo_valor REAL CHECK (ritmo_valor > 0),
    gordura_inicial_pct REAL CHECK (gordura_inicial_pct > 0 AND gordura_inicial_pct < 100),
    gordura_alvo_pct REAL CHECK (gordura_alvo_pct > 0 AND gordura_alvo_pct < 100),
    gordura_nivel TEXT CHECK (gordura_nivel IN ('definido', 'em_forma', 'media')),
    gordura_metodo TEXT CHECK (gordura_metodo IN ('medida', 'cintura')),
    ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    versao_parametros TEXT NOT NULL,
    criada_em TEXT NOT NULL,
    CHECK (
      (objetivo = 'emagrecer' AND ((modo = 'data' AND data_alvo IS NOT NULL) OR (modo = 'ritmo' AND ritmo_unidade IS NOT NULL AND ritmo_valor IS NOT NULL)))
      OR (objetivo IN ('recomposicao', 'manter') AND modo = 'manter')
      OR (objetivo = 'recomposicao' AND modo = 'data' AND data_alvo IS NOT NULL AND gordura_inicial_pct IS NOT NULL
          AND gordura_alvo_pct IS NOT NULL AND gordura_nivel IS NOT NULL AND gordura_metodo IS NOT NULL)
      OR (objetivo = 'ganhar' AND modo = 'ritmo' AND ritmo_unidade = 'percentual' AND ritmo_valor IS NOT NULL)
    )
  );
  INSERT INTO meta_nova SELECT id, usuario_id, objetivo, peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor,
    gordura_inicial_pct, gordura_alvo_pct, gordura_nivel, gordura_metodo, ativa, versao_parametros, criada_em FROM meta;
  DROP TABLE meta;
  ALTER TABLE meta_nova RENAME TO meta;
  CREATE UNIQUE INDEX meta_uma_ativa ON meta(usuario_id) WHERE ativa = 1;
  `,
  // 14: definir o corpo sem a cintura (decisão 113): a gordura de hoje pode vir da estimativa pelo IMC (método "imc").
  `
  CREATE TABLE meta_nova (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    objetivo TEXT NOT NULL DEFAULT 'emagrecer' CHECK (objetivo IN ('emagrecer', 'recomposicao', 'manter', 'ganhar')),
    peso_alvo_kg REAL NOT NULL CHECK (peso_alvo_kg > 0),
    modo TEXT NOT NULL CHECK (modo IN ('data', 'ritmo', 'manter')),
    data_alvo TEXT,
    ritmo_unidade TEXT CHECK (ritmo_unidade IN ('kg', 'percentual')),
    ritmo_valor REAL CHECK (ritmo_valor > 0),
    gordura_inicial_pct REAL CHECK (gordura_inicial_pct > 0 AND gordura_inicial_pct < 100),
    gordura_alvo_pct REAL CHECK (gordura_alvo_pct > 0 AND gordura_alvo_pct < 100),
    gordura_nivel TEXT CHECK (gordura_nivel IN ('definido', 'em_forma', 'media')),
    gordura_metodo TEXT CHECK (gordura_metodo IN ('medida', 'cintura', 'imc')),
    ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    versao_parametros TEXT NOT NULL,
    criada_em TEXT NOT NULL,
    CHECK (
      (objetivo = 'emagrecer' AND ((modo = 'data' AND data_alvo IS NOT NULL) OR (modo = 'ritmo' AND ritmo_unidade IS NOT NULL AND ritmo_valor IS NOT NULL)))
      OR (objetivo IN ('recomposicao', 'manter') AND modo = 'manter')
      OR (objetivo = 'recomposicao' AND modo = 'data' AND data_alvo IS NOT NULL AND gordura_inicial_pct IS NOT NULL
          AND gordura_alvo_pct IS NOT NULL AND gordura_nivel IS NOT NULL AND gordura_metodo IS NOT NULL)
      OR (objetivo = 'ganhar' AND modo = 'ritmo' AND ritmo_unidade = 'percentual' AND ritmo_valor IS NOT NULL)
    )
  );
  INSERT INTO meta_nova SELECT id, usuario_id, objetivo, peso_alvo_kg, modo, data_alvo, ritmo_unidade, ritmo_valor,
    gordura_inicial_pct, gordura_alvo_pct, gordura_nivel, gordura_metodo, ativa, versao_parametros, criada_em FROM meta;
  DROP TABLE meta;
  ALTER TABLE meta_nova RENAME TO meta;
  CREATE UNIQUE INDEX meta_uma_ativa ON meta(usuario_id) WHERE ativa = 1;
  `,
  // 15: treino do dia (decisão 120): a pessoa diz se treinou (e qual treino, nos ajustes "feito") ou se descansou.
  //     Os treinos não ficam mais presos a dias da semana; a tabela treino_planejado_dia guarda só a frequência.
  `
  CREATE TABLE dia_treino (
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    resposta TEXT NOT NULL CHECK (resposta IN ('treinei', 'descanso')),
    atualizado_em TEXT NOT NULL,
    PRIMARY KEY (usuario_id, data)
  );
  `,
  // 16: histórico que não muda sozinho (decisão 130): desde que dia cada meta vale, refeição do plano desligada em vez
  //     de apagada e o cardápio que valia em cada dia passado (cada versão diferente é guardada uma vez só).
  `
  ALTER TABLE meta ADD COLUMN vigente_desde TEXT;
  ALTER TABLE plano_refeicao ADD COLUMN ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1));
  CREATE TABLE plano_versao (
    id INTEGER PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    conteudo_json TEXT NOT NULL,
    UNIQUE (usuario_id, conteudo_json)
  );
  ALTER TABLE dia ADD COLUMN plano_versao_id INTEGER REFERENCES plano_versao(id);
  `,
];
