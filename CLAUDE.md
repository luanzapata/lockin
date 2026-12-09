# lockin: estado do projeto

App pessoal para controlar treino e dieta: calcula gasto calórico, déficit e projeção de chegada à meta.
**`SPEC.md` é a fonte de verdade** (v0.7, decisões fechadas 1 a 97 na seção 11). Leia-o antes de propor mudanças.

## Sobre o usuário

- É leigo em programação e em nutrição. Explique tudo em português simples.
- Não quer opinar em regras de cálculo. Adote o padrão recomendado ou o mais conservador, marque como
  "provisório" em `config/parametros.json`, registre a decisão no SPEC (seção 11) e informe no relatório.
  Pergunte só o que é preferência pessoal (custo, formato, rotina).
- O app não deve depender de um profissional de saúde. A revisão por nutricionista é opcional, mas o
  aviso "não substitui orientação profissional" permanece.
- Custo zero: nada de VPS ou serviço pago. A v1 roda localmente no PC.

## Situação das fases (SPEC seção 13)

| Fase | Situação |
|---|---|
| 0. Preparação (Node.js, git, estrutura) | ✅ Pronta |
| 1. Validação por profissional | Opcional; não bloqueia nada |
| 2. Motor de cálculo + testes | ✅ Pronta |
| 3. Banco de dados local + registros | ✅ Pronta |
| 4. Telas no computador (navegador) | ✅ Pronta (blocos A a F: servidor, cadastro, dia a dia, resumos, deslize e saldo, ajustes) |
| 5. Uso real por algumas semanas + calibração | ⏳ **Em andamento** (uso real desde 25/11/2026; calibrar após 2 a 3 semanas) |
| 6. Montar dieta e treino junto com o usuário (SPEC §3.8) | 🟡 Boa parte adiantada (montadores de dieta e de treino, ficha própria, cargas, ganhar massa e produtos de marca) |
| 7. Nuvem e versão para celular (PWA), opções gratuitas | 🟡 App do celular publicado em https://lockin-1d2.pages.dev (dados no aparelho, decisões 105 e 106); falta testar no iPhone e com amigos |
| 8. IA + Telegram | Pendente |
| 9. Contas, LGPD e abertura a outras pessoas | Pendente |

### O que já existe

- **Fase 2, motor** (`engine/`): basal (Mifflin-St Jeor; Katch-McArdle só com método confiável), idade, IMC,
  gasto do dia pelo orçamento de 24 h, escolha de variante por esforço, estados de treino, meta calórica
  semanal com TEF, déficit por data e por ritmo, semáforo, sugestão de data segura, peso tendência (média
  móvel de 7 dias), ritmo real (14 dias), projeção, status do dia e saldo, prazo de detalhamento,
  plausibilidade, deslize, saldo positivo e triagem.
- **Fase 3, banco** (`db/`): SQLite embutido no Node (`node:sqlite`), com migrações. Guarda perfil, triagem,
  pesos, metas versionadas, rotina de 24 h, dias da semana, treinos planejados, pedidos de atividade, plano
  alimentar, refeições, dias, ajustes de treino, escolhas e o histórico da configuração.
- **Fase 3, serviços** (`servicos/`): plano da semana, regras do cadastro (rotina que fecha, treino que cabe,
  meta segura) e o dia a dia ("algo mudou", "segui o plano", detalhar, fechar o dia).
- **Fase 4, bloco A:** servidor local, atalho na área de trabalho e casca visual.
- **Fase 4, bloco B:** cadastro em 7 etapas no navegador (corpo, saúde, objetivo, rotina, treinos, alimentação, revisão) (`servicos/fluxoCadastro.ts` + `web/cadastro.js`).
  A meta fica em `rascunho_meta` (migração 2) até a revisão final, que só salva se não estiver vermelha.
- **TACO** (decisões 28 e 37): busca de alimentos no plano alimentar; calorias pela quantidade em gramas,
  calculadas no motor (`kcalDaPorcao`). Planilha oficial em `dados/taco-original/`, convertida para
  `dados/taco.json` com `npm run taco` (ambos fora do git). `plano_item.taco_id` (migração 3).
- **Fase 4, bloco C:** painel (meta, semáforo, ritmo real, projeção, saldo da semana, últimos dias, avisos),
  "segui o plano", "algo mudou" com segundo toque, detalhar o dia (refeições trocadas/puladas/extras com
  TACO; treino feito com outra duração/não feito/trocado/extra; estimativa), "tem certeza?" da ingestão
  baixa e registro de peso (`servicos/registroDia.ts` + `web/dia.js`). Dias passados fecham sozinhos.
- **Fase 4, bloco D:** resumos diário, semanal e mensal (`servicos/resumos.ts`, regras em `engine/resumo.ts`,
  tela `web/resumos.js` com gráfico de peso em SVG, dica ao passar o mouse e tabela).
- **Montador de dieta** (decisão 45, trazido da fase 6 a pedido do usuário): na etapa de alimentação do cadastro, a
  pessoa escolhe "Monte minha dieta" (4 perguntas) ou "Já tenho minha dieta" (editor antigo). O motor
  (`engine/cardapio.ts`, `montarCardapio`) divide a meta entre as refeições (pesos do PAT em `parametros.json`) e
  ajusta as porções do cardápio base (`config/cardapio.json`, alimentos da TACO) em 3 opções por refeição. O plano
  guarda as opções (`plano_item.opcao`, migração 4) e conta a maior; as respostas ficam em `preferencia_dieta`.
- **Montador de treino** (decisão 46): na etapa de treinos, "já tenho meu treino" (formulário antigo, com a musculação comum
  já escolhida) ou "monte para mim" (6 perguntas). O motor (`engine/treino.ts`, `montarTreino`) escolhe a divisão, espalha
  os dias com 48 h entre treinos iguais e monta exercícios, séries e repetições pelas regras do ACSM em `config/treino.json`.
  Cada treino (A, B...) vira um treino planejado; os exercícios ficam em `ficha_exercicio` (migração 5).
- **Objetivo** (decisão 47): a etapa da meta pergunta o objetivo (emagrecer, trocar gordura por músculo, manter), com
  "não sei, me ajude" (`sugerirObjetivo`, IMC e cintura da OMS), o destino desenhado (faixa saudável, IMC, proteína da
  ISSN, chegada) e fotos de referência locais (`servicos/fotos.ts`, pasta `dados/fotos/`, sem IA). Manter e recomposição
  usam o modo `manter` (déficit zero, `deficitManutencao`); migração 6 refez a tabela `meta` com `objetivo`.
- **Ajustes de 24/11** (decisões 49 a 53): objetivo único "definir o corpo" no lugar de manter/recomposição; treino
  sem a pergunta do local (sempre academia); rotina por perguntas (`engine/rotinaSimples.ts`, migração 7); porções da
  dieta em medidas caseiras do IBGE (`medidas` em `config/cardapio.json`); sem etapa de preferências; visual escuro.
- **Gasto, macros e proteína** (decisões 54 a 57): a meta não dá veredito na etapa 3; a alimentação abre com o
  quadro basal + dia a dia + treinos, a meta de calorias, o semáforo completo e a meta de proteína
  (`balancoDoPlano`); cada opção mostra os macros (`macrosDaPorcao` em `engine/alimentos.ts`); o painel tem
  "Proteína de hoje" (`proteinaDoDia`, `marcarComida`, migração 8).
- **Painel e páginas** (decisões 58 a 62): menu lateral (`web/index.html`), painel B (`telaPainel` em `web/dia.js`),
  páginas Dieta e Treino (`telaPlano` em `web/cadastro.js`, reaproveitando as etapas), revisão em três blocos, rotina em
  blocos condicionais. Editar o plano alimentar mantém os ids das refeições (`salvarPlanoAlimentar`).
- **Ajustar o que comeu** (decisões 63 e 64): na linha do dia, "Ajustar quantidades" registra a refeição com o real
  (`ajustarRefeicaoDoDia`, rota `/api/dia/refeicao`); calorias marcadas ao lado da proteína.
- **Cardápio na meta e Perfil** (decisões 65 a 69): o montador mira a meta (até 3% abaixo, nunca abaixo do piso);
  "Ajustar o cardápio à meta" (`ajustarCardapioAMeta`, rota `/api/dieta/ajustar-a-meta`); medidas caseiras sempre;
  página Perfil (`web/perfil.js`, `perfilDoUsuario`, `mudarMeta`); o acompanhamento começa na primeira meta.
- **Lápis, resto do dia e ficha própria** (decisões 73 a 76): ✎ ao lado da opção marcada edita o que foi comido; as
  refeições que faltam se reajustam só para hoje (`restoDoDia` em `proteinaDoDia`); a pessoa monta a própria ficha
  (divisão → `modeloDeFicha` → `editorFicha`, `salvarFichaPropria`); registro de cargas por série (`servicos/cargas.ts`,
  `engine/progressao.ts`, migração 9, rotas `/api/cargas`). No lápis dá para trocar o alimento, e a refeição longe das
  opções da dieta gera aviso (`compararComAsOpcoes`, `previaRefeicaoDoDia`, decisão 77).
- **Déficit e pratos prontos** (decisões 78 a 80): a tela mostra "déficit de X kcal" ou "superávit de X kcal" com o
  planejado ao lado (`deficitFeito`, `deficitDoPeriodo` em `engine/resumo.ts`). Pratos prontos (pizza, sushi, pudim,
  sanduíche...) vêm da tabela do IBGE, POF 2008-2009 (`servicos/pof.ts`, `npm run pof`, `dados/pof.json`), buscada junto
  com a TACO (ids = código × 100 + preparação); medidas caseiras do IBGE para os mais comuns. Decisão 84: do IBGE entra
  só a seleção de `config/pof-selecao.json` (o que a TACO não tem); repetido, fica a TACO.
- **Fase 4, bloco E** (decisão 81): no começo da semana, o painel mostra a decisão da semana passada: deslize (mudar ou
  manter a data) ou saldo positivo (manter o plano ou usar parte da margem). `servicos/semanaPassada.ts`
  (`decisaoDaSemanaPassada`, `escolherDaSemanaPassada`, `margemDaSemana`), rota `/api/semana/escolha`, margem descontada
  da dívida por `saldoParaDecisao`. Teste da virada da semana: configurações `lockin-teste-semana-1` e `-2` (`LOCKIN_DATA`).
- **Fase 4, bloco F** (decisões 82 e 83): no Perfil, "Mudar a rotina" (rota `#/rotina`, `mudarRotina`, `/api/rotina`, mostra
  gasto e meta antes e depois), cintura e fotos de progresso (`registrarCinturaDoDia`, `/api/cintura`) e "Apagar e
  recomeçar" (`servicos/zerar.ts`, `/api/zerar`, exige ZERAR e guarda uma cópia do banco em `dados/` antes).
- **Visual 8-bit** (decisões 91 e 109; estilo "menu de RPG" com janelas azuis e seta ▶ dourada; ícone em pixel): molduras de pixel, números e títulos na fonte Press Start 2P, barras em blocos e ícones
  em pixel (`web/pixel.js`, `icone("moeda" | "frango" | "haltere" | "bandeira" | "balanca" | "calendario" | "prato")`).
- **Nível de definição e barra de progresso** (decisões 92 e 93): definir o corpo pode ter um nível de gordura (Saudável, Em forma,
  Bem definido, da ACE) e uma data; a gordura de hoje vem da medida confiável ou da cintura (RFM, `engine/gordura.ts`),
  o peso de chegada supõe a massa magra igual e a meta vira uma meta por data (mesmo semáforo). `niveisDeDefinicaoDoCadastro`
  (rota `/api/cadastro/objetivo/niveis`), `blocoDefinicao` em `web/cadastro.js`. No Perfil, a janela "Seu progresso"
  com a barra (`progressoDoPerfil`). Migração 10. O bonequinho (decisão 93) saiu do app por enquanto.
- **Painel com metas e treino na lateral** (decisões 95 e 96): janela "Metas de hoje" com quatro barras (calorias, proteína,
  gordura, carboidrato; amarelo → verde conforme enche, vermelho ao passar da meta; `metasDeMacros`), no lugar do anel; janela
  "Treino de hoje" separada das refeições, com "✓ Treinei" e "Não treinei hoje" (`marcarTreinoDoDia`).
- **Seus alimentos** (decisão 97): no Perfil, a pessoa cadastra o whey ou outro produto com os valores do rótulo
  (`servicos/alimentosProprios.ts`, migração 11, rotas `/api/alimentos/proprios`). Entram na base com id negativo e a porção
  como medida caseira (`baseComProprios`, `medidasComProprias`); o servidor junta à TACO e ao IBGE em `alimentos(o)`.
- **Ganhar massa** (decisão 111): objetivo "ganhar" com peso de chegada e dois ritmos (Iraki 2019: 0,25% ou 0,5% do peso por
  semana, comendo 10% ou 20% acima da manutenção). D negativo no motor (`engine/ganho.ts`, `planoDeGanho`); peso de chegada
  amarelo no sobrepeso e vermelho na obesidade (IMC 30, não salva). Migração 13. Bloco E não aparece para esse objetivo.
- **Proteína, definir e treinos** (decisões 112 a 114): com musculação na semana, proteína de 2,2 g/kg em qualquer objetivo
  (`fazMusculacao`); definir o corpo com cintura opcional (sem ela, gordura pelo IMC e pela idade, Deurenberg 1991) e o ritmo
  em % de gordura por semana e por mês (`ritmoDeGordura`, migração 14); "Sim, já tenho" a ficha abre um editor em branco.
- **Produtos de marca** (decisão 110): Bis, KitKat, Monster, Red Bull e outros com os números do rótulo e a fonte em
  `config/marcas.json` (`servicos/marcas.ts`); entram na base em `juntarBases` (ids acima de 990.000.000) e a unidade vira
  medida caseira em `medidasComProprias`.
- **Resumos e telas limpas** (decisões 98 a 101 e 103): proteína no dia e nos resumos; resumo do dia e da semana com Dieta
  (Comeu → Gastou → Proteína → Resultado, com a cor verde/amarelo/vermelho de `corDoDia`), Treino numa janela e um resumo
  escrito de até 2 frases (`feedbackDoDia`, `feedbackDaSemana` em `engine/resumo.ts`). Painel sem os quadrados do topo nem
  "Sua meta"/"Últimos dias"; refeição escolhida mostra kcal, P, C e G, com "Mostrar detalhes". Dieta esconde os botões do
  cadastro depois de escolhida; Perfil reorganizado.
- **Linha do dia sem botões** (decisão 118): sem "Segui o plano"/"Algo mudou" no painel; marcar todas as refeições confirma o
  dia (`marcarComida`), trilha horizontal de refeições no topo (`trilhaDoDia` em `web/dia.js`) e avisos de uma linha.
- **Escolher ou inserir e montar minha opção** (decisão 119): refeição do dia com "Escolher da dieta" / "Inserir manualmente";
  na Dieta, "Montar minha opção" com alvo, macros e "Ajustar ao alvo" (`ajudaParaOpcao`, `/api/dieta/ajuda-opcao`).
- **Treino sem dia fixo** (decisão 120): o cadastro pede só vezes por semana (`diasDaFrequencia`); o gasto de cada dia é a
  média dos treinos (`gastoMedioDoDia`); "Treinei" (escolhe o treino) ou "Não treinei" no painel (`cartaoTreino`,
  `marcarTreinoDoDia`, migração 15 `dia_treino`) muda a meta do dia e já ajusta as refeições que faltam (`metaDoDia`).
- **Água** (decisão 102): meta da EFSA, garrafa da pessoa, lembretes entre as refeições e barra em "Metas de hoje"
  (`engine/agua.ts`, `servicos/agua.ts`, migração 12, rotas `/api/agua`).
- **Cardio no Treino de hoje** (decisão 122): um só "+ Outro treino" (treinos da ficha, Cardio e "Outra atividade"); o Cardio pergunta
  tipo, velocidade/intensidade e minutos (`cardio` em `config/catalogo.json`, rotas `/api/dia/cardio`). Ganhar massa: a meta do dia sobe o
  gasto do cardio; emagrecer/definir: não muda, salvo se o déficit passar do limite do vermelho (`metaDoDiaComCardio`, `gastoRealDoDia`).
- **Busca enxuta** (decisão 121): só os itens da TACO em `naBusca` de `config/nomes-taco.json` aparecem na busca, com nomes simples
  ("Arroz branco, cozido", "Uva roxa"); os outros ficam na base marcados `foraDaBusca` (cardápio e dias registrados seguem iguais).
- **Uma meta só** (decisão 126): Perfil, Dieta e painel usam a meta da semana (`previaDaSemana` em `servicos/fluxoCadastro.ts`); o rascunho
  da meta só vale durante o cadastro; o Perfil recarrega ao salvar a meta; o treino do destino conta a musculação cadastrada
  (`musculacaoPorSemana`, `treinoDoDestino`); "Ajustar o cardápio" devolve `aindaLonge`; a barra de progresso explica quando anda.
- **Revisão de dezembro** (decisão 130): déficit da semana preso no limite seguro (`deficitMaximoSeguro`, `limite` em `planoDaSemana`);
  meta de cada dia (`metaDoDia`) e cardápio de cada dia (`planoDoDia`, migração 16); no celular, `naVez` e a chave `revisao` evitam
  que duas cópias do app gravem uma por cima da outra. Testes em `servicos/revisao.test.ts`.
- **Identidade** (decisão 48): nome "lockin" minúsculo desenhado em SVG no cabeçalho (`web/marca.svg`), logo de
  fechadura-pessoa (`web/icone.svg`), destaque vermelho em `web/estilo.css`.

### O que falta

- **Fase 5 (agora):** o usuário usa o app de verdade desde 25/11/2026. **`dados/lockin.sqlite` tem dados reais:**
  testes só no banco em memória (`lockin-teste`) ou nos bancos do scratchpad (`lockin-teste-semana-*`). Depois de 2 a 3
  semanas: comparar o peso real com o previsto, calibrar e decidir o limiar do aviso de divergência (item em aberto 8).
  Depois de mudar o código, o usuário precisa fechar e reabrir o app (a janela preta) para carregar a versão nova.
- **Próximo passo sugerido:** usar no celular pela rede Wi-Fi de casa, com código de acesso (o servidor hoje só aceita
  o próprio PC, 127.0.0.1). A nuvem e o PWA ficam para a fase 7.
- **Fase 4:** ✅ blocos A a F prontos.
  - Análise da foto por IA, item 9 (API paga; o usuário adiou). Ganhar massa entrou (decisão 111); falta o bloco E para ele.
  - Montador de dieta, depois: medidas caseiras (colher, concha) além de gramas, e meta de proteína, ambas só com fonte.
  - ~~Cuidado no bloco F (ids das refeições do plano)~~: resolvido pela decisão 59.
- **Em aberto no SPEC:** o limiar do aviso de divergência entre o peso real e o previsto (decidir na fase 5,
  junto com a calibração); objetivo por foto ou descrição do corpo desejado (item 9); sugestão da rotina pela profissão (item 11); a LGPD antes de
  abrir a outros.

## Onde ficam os arquivos

| Caminho | Conteúdo |
|---|---|
| `SPEC.md` | Especificação (fonte de verdade) |
| `config/parametros.json` | Todos os parâmetros numéricos, com fonte e status |
| `config/catalogo.json` | Rotina (§3.3) e atividades (Apêndice A), Compendium 2024 |
| `config/pof-selecao.json` | Itens do IBGE que entram (só o que falta na TACO) e nomes mais claros (decisão 84) |
| `config/nomes-taco.json` | Os 270 itens da TACO que aparecem na busca, com nome simples, e os básicos que vêm primeiro (decisões 86 e 121) |
| `config/tbca.json` | Tilápia, peixes regionais e comida japonesa da TBCA (USP), com o código de cada item (decisão 117) |
| `config/marcas.json` | Produtos de marca com o rótulo e a página consultada (decisão 110) |
| `config/cardapio.json` | Cardápio base do montador de dieta: refeições com alimentos da TACO e restrições (decisão 45) |
| `servicos/fotos.ts` | Fotos de referência do objetivo, só no computador (`dados/fotos/`) |
| `engine/objetivo.ts` | Faixa saudável, proteína por dia, sugestão de objetivo e progresso até a meta (decisões 47 e 53) |
| `engine/rotinaSimples.ts` | Monta as 24 h a partir das perguntas da rotina (decisão 50) |
| `config/treino.json` | Regras do montador de treino (ACSM), divisões e exercícios por grupo e local (decisão 46) |
| `engine/` | Motor de cálculo: funções puras, sem banco, telas ou IA. `engine/index.ts` exporta tudo |
| `engine/config.ts` | Carrega e valida parâmetros e catálogo (`PARAMETROS`, `CATALOGO`) |
| `db/migracoes.ts` | Estrutura do banco. Nunca altere uma migração já usada; acrescente outra |
| `db/conexao.ts` | `abrirBanco()`, `transacao()`; caminho padrão `dados/lockin.sqlite` |
| `db/*.ts` | Leitura e gravação por assunto (usuarios, pesos, metas, rotina, alimentacao, dias) |
| `servicos/semana.ts` | `planoDaSemana()`, `gastoDaSemana()` |
| `servicos/cadastro.ts` | `salvarRotina()`, `adicionarTreino()`, `previaDaMeta()`, `definirMeta()` |
| `servicos/diaADia.ts` | `algoMudou()`, `seguiOPlano()`, `alteracaoDetalhada()`, `fecharDia()` |
| `servicos/registroDia.ts` | Painel, check-in, "algo mudou", detalhes do dia, peso e fechamento automático |
| `servicos/resumos.ts` | `resumoDiario()`, `resumoSemanal()`, `resumoMensal()` |
| `servicos/zerar.ts` | Começar do zero: cópia do banco e limpeza dos dados (decisão 83) |
| `servicos/semanaPassada.ts` | Bloco E: decisão da semana passada (deslize ou saldo positivo) e margem liberada |
| `servicos/apoioTestes.ts` | `cadastroCompleto()`: usuário pronto para testes de serviço |
| `servicos/pof.ts`, `scripts/importar-pof.ts` | Pratos prontos do IBGE (POF 2008-2009): `npm run pof` lê `dados/pof-original/tabela1.txt` (texto do PDF) e gera `dados/pof.json` |
| `servicos/taco.ts` | Base TACO: conversão da planilha, carga de `dados/taco.json`, busca e porção |
| `scripts/importar-taco.ts`, `scripts/xlsx.ts` | `npm run taco`: lê o .xlsx oficial (sem pacotes) e gera `dados/taco.json` |
| `servicos/fluxoCadastro.ts` | Etapas do cadastro para as telas: validação de entrada, rascunho da meta, revisão |
| `servidor/app.ts` | Servidor local (`node:http`, só 127.0.0.1): entrega `web/` e as operações `/api/...` |
| `servidor/rotas.ts` | As operações `/api/...` sem nada do PC: usadas pelo servidor e pelo app do celular (decisão 106) |
| `celular/` | App do celular: `principal.ts` (motor no navegador, banco no aparelho, backup), `sqlite.ts` (node:sqlite sobre sql.js), `node-falso.ts` |
| `docs/plano-celular.md` | Plano do celular e da App Store, com custos e decisões |
| `servidor/iniciar.ts` | Liga o servidor e abre o navegador (`npm start`) |
| `servidor/carregador.mjs` | Deixa o Node rodar o TypeScript do projeto sem pacotes extras |
| `web/` | Telas em JS puro, sem cálculo (pedem tudo à `/api`): `app.js` (rotas), `ui.js` (utilidades), `cadastro.js` (inclui os montadores de dieta e de treino), `dia.js` (painel e dia), `resumos.js`, `alimentos.js` (busca TACO) |
| `Abrir lockin.cmd` | O que o atalho da área de trabalho executa |
| `scripts/criar-atalho.mjs` | Cria o atalho "lockin" na área de trabalho (`npm run atalho`; apaga o antigo "Lock IN") |
| `*.test.ts` | Testes, ao lado de cada arquivo |
| `dados/` | Dados pessoais (SQLite). Fica fora do git; fazer backup (ex.: OneDrive) |

## Como rodar

Requisito: Node.js (v26 instalado). Na pasta `lock-in`:

```
npm install          # só na primeira vez, ou após mudar package.json
npm test             # roda todos os testes
npm run typecheck    # checa os tipos do TypeScript
npm start            # abre o app (servidor local + navegador em http://localhost:4321)
npm run atalho       # cria o atalho "lockin" na área de trabalho
npm run taco         # converte a planilha da TACO (dados/taco-original/) em dados/taco.json
npm run pof          # converte a tabela do IBGE (dados/pof-original/) em dados/pof.json
npm run celular      # monta o app do celular em dist-celular/ (precisa de dados/taco.json e pof.json)
npm run celular:servir  # serve dist-celular/ em http://localhost:4395 para testar
```

**Abrir o app:** dois cliques no atalho "lockin" da área de trabalho. A janela preta abre minimizada e
precisa ficar aberta; fechar a janela fecha o app. Abrir de novo com o app já aberto só abre o navegador.

**Testar sem mexer nos dados reais:** `LOCKIN_BANCO=:memory: LOCKIN_PORTA=4399 npm start -- --sem-navegador`
(configuração `lockin-teste` em `.claude/launch.json`).

**Sem dependências de execução:** o Node 26 roda o TypeScript direto; `servidor/carregador.mjs` resolve os
imports sem extensão e os JSON. Não há framework de tela nem pacote extra.

Notas do ambiente (Windows):
- Se o PowerShell não achar `node` logo após instalar, recarregue o PATH ou abra um terminal novo.
- Mensagens de commit com aspas quebram no PowerShell 5.1. Use o Bash com `git commit -F arquivo`.
- Os avisos "LF will be replaced by CRLF" do git são inofensivos.

## Regras que não podem ser quebradas (SPEC §0, §2, §5 e §7)

1. **Nenhuma recomendação automática pode levar o usuário ao vermelho.** Opção "redistribuir" vermelha
   aparece bloqueada; meta vermelha não é salva. Há um teste de propriedade que garante isso.
2. **Nenhum cálculo é feito por IA.** A IA só interpreta texto ou foto e explica decisões que o motor já tomou.
   Ela não escolhe opções, não gera números e não libera planos bloqueados.
3. **O motor é feito de funções puras**, sem dependência de interface, banco de dados ou IA.
4. **Nenhum número fixo no código:** limites, pisos, constantes e MET ficam em `config/`, com a fonte indicada.
5. **Não invente valores.** Um MET ou atividade nova só entra com código e fonte. Regras técnicas sem número
   seguem o padrão recomendado e são registradas no SPEC.
6. **Cada regra do SPEC tem pelo menos um teste**, incluindo os três testes de propriedade da seção 10.
7. **Triagem:** menor de 18 anos, gravidez ou amamentação, transtorno alimentar ou condição que exija
   acompanhamento → nenhum plano de déficit é gerado.
8. **Peso-alvo com IMC abaixo de 18,5 é bloqueado.**
9. **Dia presumido nunca gera saldo positivo;** dia com alteração pendente não gera saldo e fica fora da
   calibração e das médias; a calibração usa só dias confirmados ou alterados.
10. **O app mede, acompanha e pode montar junto.** O usuário informa a dieta e o treino que já segue ou pede
    uma proposta. A proposta vem de regras determinísticas com fonte, parte dos números do motor, respeita
    os pisos e o semáforo e é sempre editável. A IA não monta dieta nem treino.
11. **Tom neutro:** sem bronca nem prêmio exagerado; nunca sugerir treinar mais para poder comer; sem
    conselho médico.
12. **Commits pequenos e descritivos**; não publicar nada sem aprovação do usuário.
