# Lock IN: estado do projeto

App pessoal para controlar treino e dieta: calcula gasto calórico, déficit e projeção de chegada à meta.
**`SPEC.md` é a fonte de verdade** (v0.7, decisões fechadas 1 a 45 na seção 11). Leia-o antes de propor mudanças.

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
| 4. Telas no computador (navegador) | ⏳ **Em andamento** (blocos A a D prontos: servidor, cadastro, dia a dia, resumos) |
| 5. Uso real por algumas semanas + calibração | Pendente |
| 6. Montar dieta e treino junto com o usuário (SPEC §3.8) | Pendente |
| 7. Nuvem e versão para celular (PWA), opções gratuitas | Pendente |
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
- **Fase 4, bloco B:** cadastro em 8 etapas no navegador (`servicos/fluxoCadastro.ts` + `web/cadastro.js`).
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

### O que falta

- **Fase 4:** telas no navegador, em blocos: A (servidor, atalho, casca) ✅ → B cadastro ✅ → C dia a dia ✅ →
  D resumos ✅ → E deslize e saldo → F ajustes.
  - telas de escolha de deslize e de saldo, que precisam gravar com `registrarEscolha`;
  - **Montador de treino** (próximo pedido do usuário, mesmo modelo do montador de dieta): primeira pergunta "já tem
    ficha?"; se sim, só dias e duração, com a musculação comum (02054) sem as 4 variantes confusas; se não, perguntas
    (dias livres, quantos dias, tempo, local, experiência, divisão ABC/ABCDE/corpo inteiro) e ficha pronta com
    séries e repetições de fonte publicada (ACSM) em `config/`.
  - Refazer a dieta depois do cadastro (bloco F), com o cuidado abaixo sobre os ids das refeições.
  - Montador de dieta, depois: medidas caseiras (colher, concha) além de gramas, e meta de proteína, ambas só com fonte.
  - **Cuidado no bloco F:** `salvarPlanoAlimentar` apaga e recria as refeições do plano (ids novos). Refeições
    registradas que substituem uma refeição do plano perdem a referência (`ON DELETE SET NULL`) e passariam a
    contar como extra. Editar o plano depois do cadastro precisa preservar os ids ou versionar o plano.
- **Ainda não implementado:** o fluxo que dispara deslize e saldo a partir do saldo acumulado (bloco E). O motor já tem os cálculos (`opcoesDeslize`, `opcoesSaldoPositivo`).
- **Em aberto no SPEC:** o limiar do aviso de divergência entre o peso real e o previsto (decidir na fase 5,
  junto com a calibração); objetivo por foto ou descrição do corpo desejado (item 9); objetivos além de
  emagrecer, como ganho de massa (item 10); sugestão da rotina pela profissão (item 11); a LGPD antes de
  abrir a outros.

## Onde ficam os arquivos

| Caminho | Conteúdo |
|---|---|
| `SPEC.md` | Especificação (fonte de verdade) |
| `config/parametros.json` | Todos os parâmetros numéricos, com fonte e status |
| `config/catalogo.json` | Rotina (§3.3) e atividades (Apêndice A), Compendium 2024 |
| `config/cardapio.json` | Cardápio base do montador de dieta: refeições com alimentos da TACO e restrições (decisão 45) |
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
| `servicos/apoioTestes.ts` | `cadastroCompleto()`: usuário pronto para testes de serviço |
| `servicos/taco.ts` | Base TACO: conversão da planilha, carga de `dados/taco.json`, busca e porção |
| `scripts/importar-taco.ts`, `scripts/xlsx.ts` | `npm run taco`: lê o .xlsx oficial (sem pacotes) e gera `dados/taco.json` |
| `servicos/fluxoCadastro.ts` | Etapas do cadastro para as telas: validação de entrada, rascunho da meta, revisão |
| `servidor/app.ts` | Servidor local (`node:http`, só 127.0.0.1): entrega `web/` e as operações `/api/...` |
| `servidor/iniciar.ts` | Liga o servidor e abre o navegador (`npm start`) |
| `servidor/carregador.mjs` | Deixa o Node rodar o TypeScript do projeto sem pacotes extras |
| `web/` | Telas em JS puro, sem cálculo (pedem tudo à `/api`): `app.js` (rotas), `ui.js` (utilidades), `cadastro.js` (inclui o montador de dieta), `dia.js` (painel e dia), `resumos.js`, `alimentos.js` (busca TACO) |
| `Abrir Lock IN.cmd` | O que o atalho da área de trabalho executa |
| `scripts/criar-atalho.mjs` | Cria o atalho "Lock IN" na área de trabalho (`npm run atalho`) |
| `*.test.ts` | Testes, ao lado de cada arquivo |
| `dados/` | Dados pessoais (SQLite). Fica fora do git; fazer backup (ex.: OneDrive) |

## Como rodar

Requisito: Node.js (v26 instalado). Na pasta `lock-in`:

```
npm install          # só na primeira vez, ou após mudar package.json
npm test             # roda todos os testes
npm run typecheck    # checa os tipos do TypeScript
npm start            # abre o app (servidor local + navegador em http://localhost:4321)
npm run atalho       # cria o atalho "Lock IN" na área de trabalho
npm run taco         # converte a planilha da TACO (dados/taco-original/) em dados/taco.json
```

**Abrir o app:** dois cliques no atalho "Lock IN" da área de trabalho. A janela preta abre minimizada e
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
