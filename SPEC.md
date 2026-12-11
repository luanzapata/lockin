# lockin — Especificação do projeto

Versão 0.7 · 24 de novembro de 2026 · Rascunho para validação

lockin (escrito assim, tudo minúsculo; decisão 48) é um aplicativo de uso pessoal (com potencial de abrir para outras pessoas no futuro) para controlar treinos e dieta com precisão. Ele calcula gasto calórico e déficit, mostra o quanto o usuário está perto ou longe da meta e entrega resumos diários, semanais e mensais.

Este arquivo é a fonte de verdade do projeto. Substitui a versão 0.1 do documento criado na conversa.

**Mudanças da v0.4:** a v1 passa a rodar localmente no computador, sem custo de hospedagem; nuvem, celular e Telegram ficam para depois da validação. Stack definida (seção 11). Novas decisões fechadas sobre treino, intensidade, semana, semáforo e deslizes (seção 11).

**Mudanças da v0.5:** o app deve funcionar sem depender de um profissional. Os parâmetros de segurança usam referências gerais conservadoras; a revisão por nutricionista passa a ser opcional. Detalhes técnicos de cálculo seguem o padrão recomendado (o usuário delegou essas decisões). Novas decisões fechadas 13 a 16.

**Mudanças da v0.6:** além de acompanhar o plano que o usuário já tem, o app passa a oferecer **montar a dieta e o treino junto com o usuário** (fase 6, depois do uso real). A base nutricional é a TACO, já na fase 4. Novas decisões fechadas 27 a 44 e novos itens em aberto 9 a 11.

**Mudanças da v0.7:** a pedido do usuário, o **montador de dieta** entra já na fase 4, no cadastro, antes do uso real: perguntas simples (quantas refeições, estilo, alergias, o que não come) e opções prontas para cada refeição (decisão 45). O **montador de treino** entra junto, no mesmo modelo: "já tenho minha ficha" (só dias e duração) ou "monte para mim" (cinco perguntas e ficha de academia pronta com regras do ACSM) (decisões 46 e 49). A meta vira **objetivo**: emagrecer ou definir o corpo (decisão 49), com ajuda para quem não sabe escolher, o destino desenhado (faixa saudável, IMC, proteína, chegada) e fotos de referência guardadas só no computador (decisão 47). Nova identidade: nome lockin, logo de fechadura com forma de pessoa, cor vermelha e visual escuro (decisões 48 e 53). A rotina passa a ser por perguntas (decisão 50), as porções da dieta em medidas caseiras do IBGE (decisão 51) e a etapa de preferências sai (decisão 52). A meta só recebe veredito depois de rotina e treinos (decisão 54); a alimentação mostra a conta do gasto, os macros e a meta de proteína, e o painel acompanha a proteína do dia (decisões 55 a 57). Rotina em blocos condicionais, painel com menu lateral, páginas de Dieta e Treino e revisão em três blocos (decisões 58 a 62).

---

## 0. Como usar este arquivo com o Claude Code

1. Leia este arquivo inteiro antes de propor qualquer coisa.
2. Proponha um plano de construção por fases (ver seção 13) e espere aprovação antes de escrever código.
3. Comece pelo motor de cálculo, com testes automatizados, antes de qualquer interface.
4. O motor de cálculo é feito de funções puras, sem dependência de interface, banco de dados ou IA.
5. Nenhum cálculo é feito por IA. IA só interpreta texto/foto e explica decisões já tomadas pelo motor.
6. Todo parâmetro numérico (limites do semáforo, pisos, constantes, valores MET) fica em arquivo de configuração versionado, com a fonte indicada. Nunca escreva esses valores direto no código.
7. Não invente valores. Se faltar um MET, um parâmetro ou uma regra, pergunte.
8. Cada regra escrita neste arquivo vira pelo menos um teste. Use o exemplo da seção 4.3 como primeiro caso de referência.
9. Faça commits pequenos e descritivos.
10. A regra de segurança da seção 5 é inviolável: nenhuma recomendação automática pode levar o usuário ao vermelho.

---

## 1. Visão e formato

- **v1 local, no computador, custo zero:** o app roda no PC e é usado pelo navegador. Os dados ficam num arquivo de banco SQLite dentro da pasta do projeto (recomendado: pasta sincronizada no OneDrive como backup). Sem servidor, VPS ou serviço pago. O usuário registra as mudanças e vê os resumos no computador.
- **Depois da validação:** publicação na nuvem (com planos gratuitos sempre que possível) e versão para celular (PWA responsivo), com um único código e um único banco de dados.
- **v1 de uso pessoal**, mas com o modelo de dados já preparado para vários usuários (todo registro pertence a um usuário).
- **Canal de conversa:** Telegram (bot) em fase posterior. WhatsApp fica como possibilidade futura, se o app for aberto a outras pessoas (ver seção 7).
- **App nativo** e abertura a outras pessoas só depois de validar o app no uso real. O motor fica separado da interface, então trocar a tela não exige refazer a lógica.

## 2. Princípios

1. **Cálculo é código determinístico.** Basal, gasto, déficit, projeção e semáforo são funções testadas.
2. **IA só interpreta e explica.** Nunca calcula nem escolhe recomendações.
3. **Parâmetros de segurança em configuração**, com referências gerais conservadoras. O app funciona sem acompanhamento profissional para adultos que passam na triagem; a revisão por um profissional é opcional e altera só a configuração, não o código.
4. **Estimativa é tratada como estimativa.** O app calibra o gasto estimado com a tendência real do peso.
5. **Tom neutro.** Mensagens informam, não culpam nem premiam em excesso.
6. **Segurança antes de meta.** Uma meta insegura não é aceita, nem como padrão nem por redistribuição automática.
7. **O app mede e acompanha, e pode montar junto.** O usuário pode informar a dieta e o treino que já segue ou pedir que o app monte uma proposta com ele. A proposta é gerada por regras determinísticas com fonte, parte dos números do motor, respeita os limites de segurança e é sempre editável pelo usuário. Não é prescrição individual de nutricionista ou educador físico, e o app deixa isso claro.

---

## 3. Cadastro inicial

O cadastro é dividido em etapas curtas, com progresso salvo. Perguntas opcionais podem ser respondidas depois do primeiro plano gerado.

### 3.1 Dados do corpo

| Dado | Uso |
|---|---|
| Sexo biológico | Fórmula do metabolismo basal |
| Data de nascimento (não a idade) | A idade se atualiza sozinha |
| Altura | Basal e IMC |
| Peso atual | Primeiro ponto do histórico de peso |
| % de gordura (opcional) + método de medição | Ver regra de Katch-McArdle na seção 4.1 |

O peso não é um campo fixo do perfil: é uma **série de registros com data**.

### 3.2 Objetivo e meta

- **Objetivo (decisões 47 e 49):** emagrecer, ou definir o corpo (manter o peso, perder gordura e ganhar músculo: a recomposição). Ganhar massa (decisão 111): peso de chegada e um de dois ritmos, com superávit. Quem não sabe escolher recebe uma sugestão pelo IMC e, se informar, pela cintura, com o motivo.
- **Destino:** a tela mostra onde a pessoa está e onde quer chegar: peso e IMC de hoje e do destino, a faixa de peso saudável para a altura, a data de chegada (emagrecer), a proteína por dia, as calorias (quando a rotina estiver preenchida) e o papel do treino.
- **Fotos (opcional):** uma de hoje e uma do corpo desejado, guardadas só no computador, como referência visual. Sem análise por IA por enquanto (item em aberto 9).
- **Emagrecer** tem peso-alvo.
- O usuário escolhe **definir por data** (quero chegar a X kg até o dia Y) **ou por ritmo** (quero perder Z% do peso por semana). O semáforo de segurança aparece em tempo real enquanto ele ajusta.
- **Validação:** se o peso-alvo resultar em IMC abaixo de 18,5, o app bloqueia antes de gerar qualquer plano (decisão 17).
- **No cadastro**, a etapa da meta mostra uma prévia; a meta é salva na revisão final, depois da rotina e dos treinos, quando o semáforo completo está disponível (decisão 32).
- **Definir o corpo** não tem peso-alvo nem data: o peso de referência é o peso tendência do dia em que a meta é definida, e o déficit é zero (a meta calórica é o gasto do dia com TEF).
- **Futuro (em aberto, item 9):** análise da foto por IA, só para descrever e classificar o objetivo.

### 3.3 Rotina fora do treino: orçamento de 24 horas

**Por perguntas (decisão 50):** o usuário não distribui as 24 horas à mão. Ele responde o que mais pesa no gasto: horas de sono, o tipo de trabalho (sentado no escritório, estudando, dirigindo, em pé com pouco ou muito movimento, trabalho físico moderado ou pesado) e as horas, o deslocamento (dirigindo, de ônibus ou a pé) e o tempo, e as tarefas de casa. O app monta o orçamento de 24 h com as categorias abaixo e põe o resto do dia em "Sentado, descanso ou TV" (o lado conservador). Existem **dois perfis de dia: dia útil e dia de folga**, cada um com seu orçamento, e o usuário escolhe quais dias da semana usam cada perfil.

Os valores MET abaixo vêm do Compendium of Physical Activities 2024 (ver Apêndice A):

| Categoria | Código | MET |
|---|---|---|
| Dormindo | 07030 | 1,0 |
| Sentado, descanso ou TV | 07020 | 1,0 |
| Sentado, trabalho no computador | 11582 | 1,3 |
| Sentado, estudando | 09060 | 1,5 |
| Passageiro (carro, ônibus, trem) | 16015 | 1,3 |
| Dirigindo carro | 16010 | 2,0 |
| Em pé, parado ou conversando | 07040 | 1,3 |
| Em pé, tarefa leve (balcão, caixa) | 11600 | 1,8 |
| Em pé, esforço leve a moderado (enfermagem, cozinha, arrumação) | 11610 | 3,3 |
| Tarefas domésticas, esforço moderado | 05030 | 3,3 |
| Caminhada lenta (cerca de 3 a 4 km/h) | 17152 | 2,8 |
| Caminhada moderada (4,5 a 5,5 km/h) | 17190 | 3,8 |
| Trabalho físico, esforço moderado | 11476 | 4,5 |
| Trabalho físico, esforço vigoroso | 11477 | 6,5 |
| Carregando cargas pesadas | 11050 | 8,0 |

Turnos ou rotina irregular e passos por dia (como conferência) ficam para depois.

### 3.4 Rotina de treino planejada

Para cada treino: atividade (da tabela do Apêndice A), dias da semana, duração e intensidade. Pode haver mais de um treino no mesmo dia. Opcionalmente, o grupo muscular treinado.

- **Intensidade:** o usuário informa um esforço de 1 a 10. O app agrupa em leve (1 a 3), moderada (4 a 6) e vigorosa (7 a 10), limites em configuração. Quando a atividade tem variantes por esforço, o app usa a variante correspondente. Se não existir variante para o nível informado (por exemplo, esforço leve em HIIT, que só tem moderado e vigoroso), o app mostra as variantes existentes e **o usuário escolhe**. Atividades com um único valor usam sempre esse valor. Quando velocidade ou carga definem o MET (corrida, bicicleta ergométrica), elas mandam, e o esforço serve de conferência.
- **Grupo muscular:** é informação extra (equilíbrio da semana, volume por grupo, descanso). **Não entra na fórmula de calorias**, porque a tabela de MET não distingue grupo muscular.

**As atividades de cada usuário são escolhidas dentro do app, nesta etapa do cadastro**, logo depois dos dados do corpo (3.1) e da meta (3.2). A tabela do Apêndice A é apenas o **catálogo** de onde o usuário escolhe; nenhuma atividade pessoal fica escrita neste arquivo.

**Atividade fora do catálogo:** se o usuário pratica algo que não está na lista (por exemplo padel, beach tennis, CrossFit, treino funcional, jiu-jítsu), o app deixa escolher uma **atividade aproximada** do catálogo e marca o treino como "estimativa menos precisa". O app também registra o pedido da atividade que faltou, para o catálogo ser ampliado depois (com código e MET da fonte, nunca com valor inventado).

Essa rotina forma o **plano**. O que o usuário registra no dia a dia forma o **realizado**.

**Duas formas de preencher (decisão 27):** o usuário insere o treino que já faz (só atividade, dias e duração; os exercícios da ficha não entram na conta) ou pede que o app **monte o treino com ele** (ver 3.8 e decisão 46). Na musculação, a opção comum (02054) já vem escolhida e as outras ficam em "meu treino é diferente", com explicação em português simples.

### 3.5 Plano alimentar

O usuário informa o plano alimentar que já segue, por tipo de dia (útil e folga): refeições, alimentos e quantidades. Os alimentos são buscados na **TACO** (decisão 28); alimento que não está lá entra à mão, marcado como "manual". O usuário pode também pedir que o app **monte a dieta com ele** (ver 3.8 e decisão 45). Em qualquer caso, o app confere se o total calórico do plano bate com a meta diária calculada e avisa se a diferença for grande, para o usuário descobrir cedo se o plano não leva à data escolhida.

### 3.6 Triagem de saúde

Um plano de déficit **não é gerado automaticamente** nestes casos, e o app explica que é necessário acompanhamento profissional:

- Menor de 18 anos.
- Gravidez ou amamentação.
- Histórico de transtorno alimentar.
- Condições de saúde que exijam acompanhamento (por exemplo diabetes, doença renal, uso de certos medicamentos).

A triagem entra já na v1.

### 3.7 Preferências

Não há etapa de preferências no cadastro (decisão 52): vale o padrão do Brasil, horário de Brasília (define quando o dia fecha), peso em kg e português.

### 3.8 Montar junto com o usuário (fase 6)

Os montadores são opcionais: a opção "já tenho minha dieta / meu treino" continua sempre disponível. Toda proposta é editável e passa pelas mesmas conferências do plano informado (meta calórica, pisos, treino que cabe na rotina).

**Montador de dieta (decisão 29):**

- O usuário responde quatro perguntas: quantas refeições faz por dia (3, 4 ou 5), como come (de tudo, vegetariano ou vegano), alergias ou intolerâncias e o que não come ou não gosta (decisão 45).
- O app propõe **3 opções para cada refeição**, com alimentos da TACO e quantidades em medidas caseiras (2 ovos, 1 pão francês, 1 concha de feijão), com as gramas aproximadas ao lado (decisão 51), que somam a meta calórica do motor, sem nunca ficar abaixo do piso calórico. As opções de uma refeição são equivalentes em calorias: no dia a dia o usuário come qualquer uma, e o plano conta a maior delas.
- Metas de macronutrientes (por exemplo, proteína por kg de peso) só entram com fonte publicada, em `config/`.
- O usuário troca alimentos e ajusta quantidades; o app recalcula o total na hora, com proteína, carboidrato e gordura de cada opção e a meta de proteína do dia (decisão 56).

**Montador de treino (decisão 30):**

- O usuário informa os dias em que pode treinar, quantos dias quer treinar, o tempo por sessão, o nível de experiência e a divisão preferida (ou deixa o app escolher) (decisão 46). O objetivo é emagrecer, o único que o motor trata hoje (item em aberto 10).
- O app propõe divisão (por exemplo, corpo inteiro, superior/inferior, ABC), exercícios, séries e repetições a partir de referências publicadas (por exemplo, posicionamentos do ACSM), guardadas em `config/` com a fonte. Nenhuma regra sem fonte.
- As calorias do treino continuam vindo do MET do catálogo (seção 4.2). O grupo muscular passa a servir para equilibrar a semana.
- O usuário troca exercícios e ajusta a proposta; o treino montado vira o treino planejado da seção 3.4.

**Assertividade:** as propostas devem seguir o objetivo do usuário o máximo possível. Objetivos além de emagrecer (ganho de massa, recomposição) dependem do item em aberto 10.

---

## 4. Motor de cálculo

### 4.1 Metabolismo basal (TMB)

Padrão: **Mifflin-St Jeor**.

- Homens: TMB = 10 × peso (kg) + 6,25 × altura (cm) − 5 × idade + 5
- Mulheres: TMB = 10 × peso (kg) + 6,25 × altura (cm) − 5 × idade − 161

**Katch-McArdle** (TMB = 370 + 21,6 × massa magra em kg) só é usada quando o percentual de gordura vem de um método confiável: DEXA, bioimpedância clínica ou dobras cutâneas medidas por profissional. Nos demais casos (balança doméstica, fita métrica, estimativa visual), o app mantém o Mifflin-St Jeor e, no máximo, mostra o Katch como comparação, sem usá-lo no cálculo.

O app pode oferecer, como recurso opcional, a estimativa de gordura pelas medidas de fita (método da Marinha dos EUA), apenas como informação. Essa estimativa não entra no basal, porque tem erro conhecido de cerca de 3 a 4 pontos percentuais.

O basal é recalculado quando o peso tendência muda de forma relevante.

### 4.2 Gasto do dia (sem o efeito térmico dos alimentos)

A unidade de energia do dia é o **MET-hora individual = TMB ÷ 24**. O gasto antes do TEF é:

**G = (TMB ÷ 24) × soma de (MET × horas) das 24 horas do dia**

- O orçamento de 24 h do perfil do dia (útil ou folga) já inclui o tempo em que o usuário estaria sentado.
- Quando há treino, as horas do treino **substituem horas da categoria "Sentado"** (padrão) e o treino entra com o MET da atividade. Assim não há dupla contagem.
- Se o treino não for feito, as horas continuam na categoria "Sentado".
- A categoria substituída é **"Sentado, descanso ou TV"** (configurável).
- Se o treino ultrapassar as horas dessa categoria, o app **não aceita o treino** e pede que o usuário ajuste o orçamento de 24 h daquele tipo de dia. Nada é retirado automaticamente de outras categorias.

### 4.3 Efeito térmico dos alimentos (TEF) e meta calórica

O gasto total inclui o TEF: **Gasto total = G + t × ingestão**, com **t = 10%** (parâmetro em configuração).

O déficit desejado D (kcal/dia) é o déficit sobre o gasto total. Isolando a ingestão:

**Meta calórica = (G − D) ÷ (1 − t)**

Exemplo de referência (primeiro caso de teste): G = 2.400 kcal, D = 500 kcal, t = 0,10.

- Meta calórica = (2.400 − 500) ÷ 0,90 = 2.111,1 kcal
- TEF = 0,10 × 2.111,1 = 211,1 kcal
- Gasto total = 2.400 + 211,1 = 2.611,1 kcal
- Déficit = 2.611,1 − 2.111,1 = 500 kcal ✔

Déficit diário necessário:

- **Energia a eliminar** = (peso tendência atual − peso-alvo) × 7.700 kcal/kg (constante em configuração; é uma aproximação).
- **D** = energia a eliminar ÷ dias restantes até a data-alvo.

A meta calórica é **fixa dentro da semana (de segunda a domingo)**, calculada sobre o gasto médio previsto da semana. Treinos realizados, perdidos ou extras alteram o gasto real do dia, e portanto o déficit realizado, mas não a meta de ingestão.

### 4.4 Déficit realizado e saldo

- **Gasto total real do dia** = G real (com os treinos efetivamente feitos) + t × ingestão real.
- **Déficit realizado** = gasto total real − ingestão real.
- **Saldo do dia** = déficit realizado − D (positivo: déficit maior que o planejado; negativo: déficit menor que o planejado; decisão 78).
- Dias presumidos usam a ingestão do plano; dias com alteração usam a ingestão registrada.
- O saldo acumulado alimenta os fluxos da seção 6.

### 4.5 Ritmo necessário (modo por data)

Ritmo semanal necessário (%) = (kg a perder ÷ dias restantes × 7 ÷ peso tendência atual) × 100. Esse valor define a cor do semáforo.

### 4.6 Modo por ritmo

O usuário escolhe o ritmo semanal (em kg ou %), e o app calcula o déficit diário e a data projetada de chegada. O semáforo vale igualmente.

### 4.7 Peso tendência e projeção

- O peso do dia oscila (água, alimentação, sono). O motor trabalha com a **média móvel** dos registros de peso (janela provisória: 7 dias, em configuração).
- **Projeção de chegada** = data estimada em que o peso tendência alcança o peso-alvo mantendo o ritmo real atual.
- O painel mostra três números: **meta** (data e déficit exigido), **ritmo real** e **projeção**.

---

## 5. Semáforo de segurança

| Cor | Condição | Mensagem |
|---|---|---|
| Verde | Ritmo necessário até ~0,75% do peso por semana | Meta tranquila e sustentável |
| Amarelo | De ~0,75% a 1% por semana | Meta agressiva, exige disciplina |
| Vermelho | Acima de 1% por semana, **ou** meta calórica abaixo do piso mínimo, **ou** déficit acima do limite proporcional | Risco de perda de massa muscular e de prejuízo à saúde. O app sugere uma data mais distante |

Nos limites exatos fica a cor mais segura: exatamente 0,75% é verde e exatamente 1,0% é amarelo. Só passar do limite muda a cor.

O limite de déficit proporcional (25%) é medido sobre o **gasto total com TEF**.

Parâmetros em configuração (propostas iniciais, a validar com um nutricionista):

| Parâmetro | Valor inicial proposto |
|---|---|
| Limite verde / amarelo | 0,75% do peso por semana |
| Limite amarelo / vermelho | 1,0% do peso por semana |
| Piso calórico absoluto | 1.200 kcal (mulheres) e 1.500 kcal (homens), como referência geral |
| Déficit máximo em relação ao gasto | 25% (proposta) |
| Energia por kg de gordura | 7.700 kcal |
| TEF | 10% da ingestão |
| IMC mínimo aceito para o peso-alvo | 18,5 |

As referências gerais tratam 0,5% a 1% do peso por semana como faixa usual de perda, e o cálculo percentual pode perder precisão em pesos corporais muito altos. Esses valores são ponto de partida, não regra oficial.

O semáforo vale em todo o ciclo: o app reavalia a cor sempre que a meta é recalculada.

---

## 6. Fluxos do dia a dia

### 6.1 Modelo "plano por padrão, registro só das exceções"

Cada dia já nasce com o plano alimentar e o treino do seu tipo de dia. O usuário só interfere quando acontece algo esporádico.

### 6.2 Status do dia

| Status | Como surge | Confiança |
|---|---|---|
| **Confirmado** | O usuário toca em "segui o plano" no check-in do fim do dia | Alta |
| **Alterado** | O usuário registrou uma exceção com detalhes | Alta |
| **Alteração pendente** | O usuário tocou em "algo mudou" e ainda não detalhou | Nenhuma até detalhar |
| **Presumido** | Nenhuma interação; o app assume o plano | Baixa |

Regras:

- **Botão de um toque "algo mudou"**, disponível durante o dia, com um segundo toque opcional (*comida*, *treino* ou *os dois*).
- **Lembrete à noite**, antes do resumo diário, e outro na manhã seguinte (horário em configuração, no fuso do usuário). No máximo dois lembretes por dia pendente.
- **Prazo para detalhar uma alteração pendente: até o fim do dia seguinte** (configuração). Depois disso, o dia fica como "sem detalhes".
- **Saída rápida:** se o usuário não lembra exatamente o que comeu, pode usar uma estimativa ("refeição fora de casa, tamanho médio"), que fecha o dia com confiança menor.
- **Dia com alteração pendente não conta como plano cumprido:** não gera saldo positivo nem negativo, fica fora da calibração e das médias, e a projeção de chegada continua funcionando (ela depende do peso). O resumo semanal mostra "alteração sem detalhes". Se o usuário detalhar depois, o dia vira Alterado e o saldo é recalculado.
- **Dia presumido nunca cria saldo positivo**, no máximo saldo zero.
- **Calibração usa apenas dias confirmados ou alterados.**
- **Após 3 dias presumidos seguidos** (configuração), o app pede uma confirmação.
- **Conferência pelo peso:** se o ritmo real do peso divergir muito do que o plano previa, o app avisa que algo pode estar fora do registro.
- Dia sem nenhum registro e sem confirmação não é tratado como "comi zero".
- **Checagem de plausibilidade** ao fechar um dia: se a ingestão ficar muito abaixo do esperado (por exemplo, menos da metade do basal), o app pergunta "tem certeza?" antes de aceitar. Jejum real ou dia de doença continuam possíveis, com confirmação explícita.

### 6.3 Estados de treino

| Situação | Efeito |
|---|---|
| Treino feito como planejado | Conta as calorias previstas, com duração e intensidade ajustáveis pelo usuário |
| Treino não feito | As horas voltam a "Sentado"; as calorias do treino saem do gasto real e entram no saldo |
| Treino extra (corrida, futebol etc.) | Soma as calorias da atividade registrada |
| Treino trocado | Substitui uma atividade por outra no mesmo dia |

### 6.4 Deslize (saldo acumulado negativo)

O motor gera **duas opções** com números exatos:

- **A) Estender a data:** nova data = data atual + dívida ÷ déficit diário planejado.
- **B) Redistribuir nos dias restantes:** novo déficit diário = déficit atual + dívida ÷ dias restantes.

Regras de recomendação (parâmetros em configuração):

- Recomenda **redistribuir** quando a opção B mantém o semáforo no verde e o aumento do déficit diário é pequeno (limite provisório: até +150 kcal/dia, a validar).
- Recomenda **estender a data** quando o usuário já está no amarelo, quando redistribuir o levaria ao amarelo, ou quando os deslizes se repetem (provisório: 2 ou mais deslizes em 14 dias, em configuração).
- Se redistribuir resultar em **vermelho**, a opção B aparece **bloqueada**, com o motivo. O app nunca empurra o usuário ao vermelho por conta própria.

O usuário pode escolher **qualquer uma das opções liberadas**. A escolha fica registrada no histórico. A IA explica a recomendação em linguagem natural, mas **não escolhe a opção nem gera números**.

### 6.5 Saldo positivo (treino extra ou semana acima do esperado)

- O app mostra o saldo e parabeniza de forma leve no nível diário, mas a **decisão de usar a margem é semanal**, porque a estimativa de calorias de treino tem erro relevante.
- O usuário escolhe entre **manter o plano** (a meta chega X dias mais perto, com X = saldo ÷ déficit diário planejado) e **usar parte da margem** (por exemplo, um item de uma base nutricional), mantendo parte do adiantamento.
- **Limite:** no máximo cerca de 50% do saldo pode ser oferecido para consumo (configuração).
- Padrão: o saldo adianta a meta. Liberar calorias é opção explícita do usuário.

Exemplo de mensagem: "Essa semana você queimou 1.000 kcal acima do esperado. Você pode manter o plano e chegar 2 dias mais perto, ou usar parte dessa margem e ainda ficar cerca de 1,4 dia mais perto."

### 6.6 Resumos

- **Diário:** ingestão, gasto, déficit realizado vs planejado, saldo, status do dia, cor do semáforo.
- **Semanal:** treinos planejados vs feitos, calorias de treino previstas vs reais, treinos extras, efeito líquido, meta semanal batida ou não, impacto na data projetada.
- **Mensal:** tendência do peso, ritmo real, projeção, aderência e histórico das escolhas.

### 6.7 Linguagem das mensagens

- Neutra e informativa: "o prazo se estendeu em 3 dias", "sua margem desta semana é de 600 kcal".
- Preferir "margem" e "saldo" a "recompensa" e "merecido".
- O app **nunca** sugere treinar mais para poder comer, e não usa tom de bronca em deslizes.
- As mensagens não dão aconselhamento médico.

---

## 7. IA e canais de conversa

**O que a IA faz:**

- Interpretar texto ou foto de refeição e devolver itens estruturados (alimento e quantidade estimada). O usuário **confirma e pode editar** antes de salvar.
- Buscar o alimento em uma **base nutricional** (TACO, USDA ou Open Food Facts), que fornece os valores. A IA não inventa calorias.
- Escrever a explicação de recomendações e resumos a partir de números e decisões já produzidos pelo motor.
- Futuro (em aberto, item 9): ajudar a descrever o objetivo a partir de uma foto ou descrição do corpo desejado, sem gerar o peso-alvo.

**O que a IA não faz:**

- Calcular basal, gasto, déficit, metas ou datas.
- Escolher a opção recomendada de deslize ou de saldo.
- Alterar parâmetros de segurança ou liberar planos bloqueados pela triagem.
- Dar conselho médico ou nutricional individualizado.
- Montar a dieta ou o treino: os montadores da seção 3.8 são regras determinísticas.

**Canais:** o canal conversacional é um front-end a mais, que chama as mesmas operações do motor ("registrar alteração", "registrar treino", "confirmar dia", "consultar resumo"), exatamente como o PWA.

- **Telegram** (bot) é o canal inicial: gratuito e sem as restrições abaixo.
- **WhatsApp** fica como possibilidade futura, só se o app for aberto a outras pessoas. Pontos verificados em novembro de 2026: só pela API oficial do WhatsApp Business; desde 15/01/2026 a Meta proíbe chatbots de IA de uso geral (bots para tarefas específicas continuam permitidos); a janela de resposta é de 24 h desde a última mensagem do usuário, e fora dela só mensagens-modelo aprovadas; desde 01/10/2026 respostas dentro da janela passam a ser cobradas por mensagem (com franquia gratuita mensal segundo provedores). Valores variam por país e provedor.
- Vincular o número/conta do canal ao usuário de forma segura e tratar dados de saúde conforme a LGPD.

---

## 8. Calibração com dados reais

O questionário e as tabelas MET dão apenas um **ponto de partida**, porque pessoas tendem a superestimar a própria atividade. A calibração:

- Começa depois de cerca de 2 a 3 semanas com registros consistentes de peso e ingestão (critério de "consistente" em aberto, seção 11).
- Compara o gasto estimado com o gasto **observado**: ingestão média menos a variação do peso tendência convertida em energia.
- Ajusta o gasto estimado de forma gradual, com limite de mudança por ciclo, e registra cada ajuste.
- Usa apenas dias confirmados ou alterados.

---

## 9. Modelo de dados (resumo)

- **Usuário** e **perfil** (sexo, nascimento, altura, preferências, resultado da triagem, método de medição de gordura).
- **Registro de peso** (usuário, data, valor).
- **Meta** (peso-alvo, modo data ou ritmo, data-alvo ou ritmo, parâmetros usados, versão).
- **Perfil de dia** (útil e folga) com o orçamento de 24 h e a atribuição dos dias da semana.
- **Plano alimentar** por tipo de dia.
- **Treino planejado** e **treino realizado** (atividade, código do Compendium, duração, esforço, grupo muscular opcional, data).
- **Refeição** e **itens** (alimento, quantidade, calorias, origem do dado).
- **Dia** (status: confirmado, alterado, alteração pendente ou presumido; gasto real; ingestão; saldo; prazo de detalhamento).
- **Escolha** (deslize ou saldo: opções oferecidas, recomendada, escolhida, data).
- **Configuração** de parâmetros, com histórico de alterações e fonte de cada valor.

## 10. Testes

- **Casos de referência:** perfis calculados manualmente (basal, gasto, TEF, déficit, projeção), começando pelo exemplo da seção 4.3.
- **Um teste por regra** escrita neste arquivo (semáforo, bloqueio da redistribuição, saldo, status do dia, dia presumido).
- **Casos de borda:** orçamento de 24 h que não fecha, treino maior que as horas disponíveis, meta já atingida, IMC do peso-alvo abaixo de 18,5, mudança de fuso, alteração detalhada depois do prazo.
- **Testes de propriedade:** estender a data nunca aumenta o déficit diário; nenhuma recomendação automática resulta em vermelho; dia presumido nunca gera saldo positivo.

## 11. Decisões

**Fechadas**

1. Dia registrado: modelo de plano por padrão com os quatro status e check-in de um toque; prazo de detalhamento até o fim do dia seguinte.
2. TEF incluído, a 10% da ingestão, com a meta calórica = (G − D) ÷ (1 − t).
3. Basal: Mifflin-St Jeor por padrão; Katch-McArdle só com percentual de gordura de método confiável.
4. Valores MET: tabela curada a partir do Compendium 2024 (Apêndice A), com código de cada atividade.
5. Canal de conversa: Telegram agora; WhatsApp só no futuro.
6. Atividades do usuário: escolhidas dentro do app, no cadastro, a partir do catálogo do Apêndice A, com atividade aproximada para o que não estiver na lista.
7. Stack: TypeScript em todo o projeto. v1 local com banco SQLite e testes automatizados; sem custo de hospedagem. Na fase de nuvem, a avaliar opções gratuitas (por exemplo Vercel + Supabase).
8. Horas de treino saem de "Sentado, descanso ou TV"; treino que não cabe é recusado e o usuário ajusta o orçamento de 24 h.
9. Esforço sem variante correspondente: o usuário escolhe entre as variantes existentes.
10. Semana de segunda a domingo.
11. Limites exatos do semáforo ficam na cor mais segura (0,75% verde; 1,0% amarelo). O limite de 25% usa o gasto total com TEF.
12. Deslizes repetidos: 2 ou mais em 14 dias (provisório).
13. Basal recalculado toda segunda-feira, junto com a meta semanal, usando o peso tendência do dia.
14. Aviso do plano alimentar quando o total diferir mais de 10% da meta calórica.
15. Ritmo real medido nos últimos 14 dias (variação do peso tendência); sem dados suficientes, a projeção mostra "dados insuficientes".
16. Plausibilidade: o app pede confirmação quando a ingestão do dia fica abaixo de metade do basal.
17. Peso-alvo com IMC abaixo de 18,5 é **bloqueado** (não só alertado), pelo princípio 6.
18. Prazos em dias (estender a data, modo por ritmo, projeção) são arredondados para cima.
19. Escolha automática de variante só nos grupos em que todas as variantes são por esforço (leve, moderada, vigorosa). Nos grupos por velocidade, carga ou modalidade (corrida, bicicleta ergométrica, tênis etc.) o usuário escolhe.
20. Treino extra também ocupa tempo de "Sentado, descanso ou TV", como o treino planejado.
21. Deslize: com aumento acima do limite de redistribuição, mesmo no verde, recomenda estender a data. Se a meta atual já estiver no vermelho, não há recomendação automática e a meta precisa ser refeita com data mais distante.
22. Registro de comida só das exceções: uma refeição registrada substitui uma refeição do plano ou é extra; pular uma refeição = substituí-la com 0 kcal. Ingestão de um dia alterado = plano − refeições substituídas + refeições registradas. Dias confirmados e presumidos usam o plano.
23. A triagem de saúde precisa estar respondida e liberada antes de qualquer meta ou plano.
24. Se não houver registro de peso na janela da média móvel, o plano da semana usa a tendência do registro mais recente.
25. Meta vermelha não é salva: o app mostra a primeira data segura (fora do vermelho) e a primeira data verde. Antes de a rotina estar preenchida, a prévia da meta avalia só o ritmo; o semáforo completo vem com a rotina.
26. Banco de dados: SQLite embutido no Node.js, num único arquivo local (`dados/lockin.sqlite`), fora do histórico do git.
27. O app passa a montar a dieta e o treino junto com o usuário, além de aceitar os que ele já segue (seção 3.8). Entra na fase 6, depois do uso real, para que os montadores partam de um cálculo já conferido com o peso real. As telas da fase 4 já deixam lugar para o botão "montar comigo".
28. Base nutricional: **TACO** (Tabela Brasileira de Composição de Alimentos, NEPA/UNICAMP, 4ª edição), gratuita e com alimentos brasileiros. Entra na fase 4, para buscar alimentos no plano alimentar e nas refeições. Alimento fora da TACO entra à mão, com origem "manual". USDA e Open Food Facts ficam como complemento futuro.
29. Montador de dieta: proposta determinística a partir da meta calórica do motor e dos alimentos escolhidos pelo usuário, nunca abaixo do piso calórico; macronutrientes só com fonte em configuração.
30. Montador de treino: divisão, exercícios, séries e repetições a partir de referências publicadas, guardadas em configuração com a fonte; calorias continuam pelo MET.
31. Lembretes na v1 local: avisos no painel ao abrir o app (dia pendente, prazo de detalhamento, dias presumidos seguidos). Lembretes enviados no horário (noite e manhã) chegam com o Telegram.
32. No cadastro, a etapa da meta mostra uma prévia (só pelo ritmo, decisão 25) e a meta é salva na revisão final, depois da rotina e dos treinos.
33. A v1 local abre por um atalho na área de trabalho que inicia um servidor local (só no próprio PC, sem internet) e abre o navegador.
34. Na v1 local o peso é sempre em kg; a opção em libras aparece desativada até as telas fazerem a conversão.
35. Na triagem, a pergunta sobre gravidez ou amamentação só aparece para o sexo biológico feminino; para o masculino a resposta é "não".
36. A rotina de 24 h começa vazia. A sugestão de distribuição inicial pela profissão (seção 3.3) fica para depois, porque exige valores com fonte (item em aberto 11).
37. TACO na prática: a planilha oficial (`Taco-4a-Edicao.xlsx`, nepa.unicamp.br) é convertida para `dados/taco.json` pelo comando `npm run taco`, fora do git como os demais dados locais. Entram os 591 alimentos que têm energia na tabela; os 6 sem energia analisada (por exemplo leite de vaca integral) ficam de fora, e o usuário digita as calorias à mão. Valores "NA" ficam vazios e "Tr" (traços) conta como zero. Item do plano escolhido na TACO usa gramas, guarda o número do alimento e tem as calorias calculadas pelo motor (proporção do valor por 100 g); a tela não calcula.
38. Na primeira semana de uso, se ainda não houver peso registrado antes da segunda-feira, o plano da semana usa o primeiro registro de peso (complementa a decisão 24).
39. Fechamento dos dias: um dia passado sem registro é fechado sozinho como presumido quando o app é aberto; qualquer mudança num dia (hoje ou passado) o refecha na hora. Se a mudança deixa a ingestão abaixo do limite de plausibilidade, o fechamento antigo é desfeito e o dia fica fora do saldo até o usuário confirmar ou corrigir. O acompanhamento começa no dia em que a meta atual foi salva.
40. Saída rápida ("não lembro direito"): o usuário informa um valor aproximado e marca como estimativa; o dia fica com confiança menor. Não há um valor padrão de "refeição média", porque exigiria número sem fonte.
41. "Segui o plano" num dia com exceções registradas apaga essas exceções. Detalhar um dia substitui todas as exceções dele; sem nenhuma exceção, o dia volta a ser confirmado.
42. Resumos (6.6): contam só dias dentro do acompanhamento; hoje entra apenas se já tiver registro. Totais de treino da semana usam só os dias já fechados, como o saldo. O impacto na data é saldo ÷ déficit diário planejado (regra de 6.5), mostrado com uma casa decimal ("cerca de 1,4 dia").
43. Meta da semana batida: a soma dos saldos dos dias contabilizados da semana não é negativa (o déficit realizado alcançou o planejado). Sem dia contabilizado, ainda não há resposta.
44. Aderência (resumo mensal): dias registrados (confirmados ou alterados) sobre o total, e dias contabilizados que alcançaram o déficit planejado (saldo ≥ 0). Presumidos e alterações sem detalhes aparecem à parte.
45. Montador de dieta (complementa as decisões 27 e 29), pedido pelo usuário em 24/11/2026 e trazido para a fase 4, no cadastro, antes do uso real:
    - **Perguntas:** quantidade de refeições (3, 4 ou 5), estilo (de tudo, vegetariano, vegano), alergias e o que a pessoa não come. Tudo o que for marcado fica de fora; as respostas ficam guardadas para refazer depois.
    - **Opções:** 3 por refeição (preferência do usuário), tiradas de um cardápio base em `config/cardapio.json` com alimentos da TACO. Almoço e jantar (e os dois lanches) começam em opções diferentes; "ver outras opções" troca só a refeição pedida. Sem opção possível, o app explica e não inventa refeição.
    - **Divisão da meta entre as refeições:** pesos do Programa de Alimentação do Trabalhador (Portaria Interministerial MTE/MS nº 66/2006): refeição principal 30% a 40% e desjejum ou lanche 15% a 20% do valor energético do dia; adotado o ponto médio (35 e 17,5), normalizado para a quantidade de refeições. Provisório.
    - **Porções:** os alimentos ajustáveis de cada opção são multiplicados pelo mesmo fator; salada, legumes e azeite ficam fixos. As gramas são arredondadas para múltiplos de 5 g e, se faltar, completadas no alimento menos calórico, então nenhuma opção fica abaixo da sua parte da meta.
    - **Plano:** cada refeição guarda as opções (migração 4); as calorias da refeição no plano são as da **maior** opção, o lado conservador para o déficit. O usuário pode mudar gramas e tirar opções; o total passa pela mesma conferência do plano informado (decisão 14). Mesmo cardápio para dia útil e folga, porque a meta diária é a mesma.
    - **Macronutrientes** (por exemplo proteína por kg) ainda não entram: só com fonte publicada em configuração.
    - O editor "já tenho minha dieta" continua disponível; ao salvar por ele, fica só a primeira opção de cada refeição.
46. Montador de treino (complementa as decisões 27 e 30), pedido pelo usuário em 24/11/2026 e trazido para a fase 4, no cadastro:
    - **Primeira pergunta:** "você já tem uma ficha?". Sim: o formulário de treinos (3.4), sem pedir exercícios. Não: o montador. Há também "não treino por enquanto".
    - **Perguntas do montador:** dias livres, quantos dias treinar (1 a 6), tempo por treino, local (academia ou em casa), nível (iniciante, intermediário, avançado) e divisão (corpo inteiro, AB, ABC, ABCD, ABCDE ou "o app escolhe").
    - **Regras** (em `config/treino.json`, com fonte): séries e repetições por nível (ACSM 2009: iniciante 2 × 8 a 12, intermediário 3 × 8 a 12, avançado 4 × 6 a 12, descanso de 1 a 2 min); divisão recomendada por dias e nível (ACSM 2009), preferindo divisões em que cada grupo cai ao menos 2 vezes por semana (ACSM 2011), por isso 5 dias usam AB; pelo menos 48 h entre sessões do mesmo treino (ACSM 2011). Divisão escolhida pela pessoa que quebraria as 48 h é recusada com explicação; com "o app escolhe", o app passa para a próxima divisão que funciona e avisa.
    - **Dias:** os treinos são espalhados entre os dias livres, com o maior intervalo possível; as letras seguem em rodízio (ABCAB...).
    - **Quantidade de exercícios:** cabe no tempo da sessão, estimado por séries × (repetições máximas × 4 s + 2 min de descanso), os limites maiores do ACSM 2009 (velocidade moderada e descanso de 1 a 2 min). Provisório.
    - **Avisos neutros:** grupo treinado menos de 2 vezes por semana (por exemplo, ABCDE) e iniciante com mais de 3 dias (ACSM 2009: 2 a 3 dias). A ficha continua sendo montada; a escolha é da pessoa.
    - **Calorias:** cada treino vira um treino planejado com a atividade do local (academia 02054, musculação; em casa 02022, calistenia moderada), o MET do catálogo e a duração informada. O esforço guardado é o limite da faixa moderada (as cargas do ACSM para 8 a 12 repetições são moderadas); como essas atividades têm um MET só, o esforço não muda a conta. Os exercícios ficam em `ficha_exercicio` (migração 5) e não entram no cálculo.
    - **Trocar e refazer:** cada exercício pode ser trocado por outro do mesmo grupo e local. Montar de novo substitui só a ficha montada anterior; atividades informadas à mão (corrida, futebol...) continuam. Tudo passa pela conferência de que o treino cabe na rotina (decisão 8).

47. Objetivo da meta (pedido do usuário em 24/11/2026; resolve parte do item em aberto 10):
    - **Três objetivos:** emagrecer (como antes); trocar gordura por músculo (recomposição) e manter o peso, os dois com déficit zero e o peso tendência do dia como peso de referência. Ganhar massa fica para depois: superávit precisa de regras e limites próprios, com fonte.
    - **Sugestão para quem não sabe:** IMC a partir de 25 (sobrepeso, OMS 2000) ou cintura de risco aumentado (OMS 2008: 94 cm homens, 80 cm mulheres) sugerem emagrecer; com peso saudável, quem faz ou topa treino de força recebe recomposição, e quem não topa, manter. A pessoa escolhe; a sugestão só explica o motivo. A cintura informada fica guardada (`medida_cintura`) para acompanhar a recomposição.
    - **Faixa de peso saudável:** IMC de 18,5 até antes de 25 (OMS), mostrada como uma faixa com o peso de hoje e o da meta.
    - **Proteína por dia** (ISSN 2017, Jäger et al.): 2,0 g/kg para emagrecer e para recomposição (com Barakat et al. 2020); 1,4 g/kg para manter. Para emagrecer, a conta usa o menor entre o peso atual e o peso-alvo. Provisório. Por enquanto é informação na tela; o montador de dieta ainda não persegue a proteína.
    - **Fotos:** a pessoa escolheu "foto sem IA": as fotos (de hoje e do objetivo) ficam em `dados/fotos/`, fora do git, reduzidas no navegador para JPEG; a do objetivo é uma só (a nova substitui a anterior). O servidor só entrega a foto ao próprio computador.
    - **Banco:** migração 6 refaz a tabela `meta` com a coluna `objetivo` e o modo `manter`; metas antigas viram "emagrecer". Antes de aplicar no banco real, foi feita uma cópia em `dados/lockin-copia-antes-da-migracao-6.sqlite`.
    - **Painel:** com objetivo de manter, mostra o peso de referência e a diferença do peso tendência, sem projeção de chegada.
48. Identidade visual (escolha do usuário em 24/11/2026): o nome passa a ser escrito **lockin**, tudo minúsculo, com letras desenhadas em SVG (sem depender de fonte da internet). Logo: fechadura cujo buraco tem a forma de uma pessoa (corpo + foco), branca sobre quadrado vermelho. Cor de destaque vermelha (`#a32d2d` no tema claro, `#f09595` no escuro) no lugar do verde-azulado. As cores do semáforo continuam com o seu sentido (verde, amarelo e vermelho) e vêm sempre com o texto da cor.

49. Ajustes pedidos pelo usuário em 24/11/2026 antes do commit: "manter o peso" e "trocar gordura por músculo" eram ambíguos e viraram um objetivo só, **definir o corpo** (recomposição, déficit zero, proteína de 2,0 g/kg). A ajuda para escolher usa só o IMC e a cintura (peso saudável sugere definir o corpo). Metas e rascunhos antigos com "manter" são lidos como definir o corpo. O montador de treino não pergunta mais o local: parte do princípio de que a pessoa treina em academia (musculação 02054).
50. Rotina por perguntas (substitui a distribuição manual das 24 h no cadastro): sono, tipo de trabalho e horas, deslocamento (meio e tempo) e tarefas de casa por dia; o motor monta o orçamento de 24 h (`rotinaDasRespostas`), soma tempos do mesmo código e põe o resto em "Sentado, descanso ou TV", de onde saem os treinos (decisão 8). Cada resposta aponta para um item da rotina do Compendium (`perguntasRotina` em `config/catalogo.json`). Deslocamento a pé usa a caminhada lenta (o lado conservador). As respostas ficam em `preferencia_rotina` (migração 7) para refazer.
51. Porções do montador de dieta em medidas caseiras, com as gramas aproximadas ao lado. Fonte: IBGE, POF 2008-2009, Tabela de Medidas Referidas para os Alimentos Consumidos no Brasil (2011); cada medida guarda a referência da tabela (ex.: pão francês, unidade, 50 g; ovo cozido, unidade média, 45 g; feijão, concha média cheia, 140 g, pela referência de feijão da tabela). A porção anda em medidas inteiras ou meias. Para chegar à parte da meta, o motor testa as combinações em volta da porção proporcional (um passo abaixo até dois acima) e fica com a de menor custo: o afastamento da receita em calorias mais o excesso sobre a meta, sem nunca ficar abaixo. Opções que passariam mais que o limite do aviso do plano (10%, decisão 14) ficam de fora quando há outras. Com a TACO real, o excesso do dia ficou em 4,4% na média e 8,8% no pior caso testado. Alimentos sem medida na tabela (tapioca, tofu, coxa de frango, lombo, sardinha, omelete) continuam em gramas.
52. Sem etapa de preferências no cadastro: horário de Brasília e kg são o padrão (o app é para o Brasil). Quem estava nessa etapa segue direto para a revisão.
53. Visual "escuro e forte" (escolha do usuário entre três estilos): fundo quase preto, vermelho da marca nos destaques, números grandes, cartões sem borda, botões e menu em pílula. O painel abre com um anel (no centro, a meta de calorias de hoje; em volta, o caminho até o peso-alvo ou, para definir o corpo, os dias registrados), o quanto já foi ("−3,2 kg de 10 kg") e uma barra de progresso, calculados no serviço (`progressoDaMeta`). Tema único, escuro.

54. A meta não tem veredito na etapa 3 (pedido do usuário em 24/11/2026): se ela é tranquila ou agressiva depende também do gasto com a rotina e os treinos (academia, luta, cardio). A etapa mostra só o ritmo, a chegada e o déficit, e qualquer data vira rascunho (o peso-alvo com IMC abaixo de 18,5 continua bloqueado). O semáforo completo aparece na alimentação, com as datas seguras quando vermelho, e a revisão continua sem salvar meta vermelha (princípio 6). O critério de ritmo (% do peso por semana) não depende do treino; o piso de calorias e o limite de 25% do gasto, sim. Exemplo testado: 85 kg até 25/01/2027 é vermelho só com trabalho sentado e verde com jiu-jitsu 6 vezes por semana.
55. A alimentação abre com a conta do gasto: basal + dia a dia (rotina) + treinos (média por dia, o que somam acima de ficar sentado) = gasto médio; a meta de calorias sai do objetivo e da data (gasto − déficit, com a digestão) e a meta de proteína do objetivo. É a mesma conta de antes, agora visível (`composicao` em `gastoDaSemana`).
56. Macronutrientes: cada alimento da TACO mostra proteína, carboidrato e gordura da porção (mesma proporção das calorias); cada opção de refeição mostra a soma, e o cardápio mostra a faixa de proteína do dia (das opções com menos às com mais proteína) contra a meta, com uma dica neutra quando não alcança. O montador ainda escolhe as porções pelas calorias; a proteína é informação.
57. Proteína do dia no painel: a pessoa marca a opção do plano que comeu em cada refeição (`opcao_comida`, migração 8) e vê quanto comeu e quanto falta para a meta. Refeições registradas fora do plano entram com a proteína dos alimentos da TACO (guardada em `refeicao_item.proteina_g`); alimento digitado à mão aparece como "sem informação". Marcar a opção não muda as calorias do dia (as opções de uma refeição são equivalentes em calorias, decisão 45).

58. Rotina em blocos (trabalho; ida e volta; sono e casa; folga), com perguntas que aparecem só quando fazem sentido: quem trabalha dirigindo não responde o deslocamento (já passa o tempo dirigindo no trabalho), quem não trabalha fora não responde horas nem deslocamento, e o tempo de ida e volta só aparece depois de escolher como vai.
59. Editar o plano alimentar mantém os ids das refeições por posição (a 1ª refeição continua sendo a 1ª), em vez de apagar e recriar. Assim, refeições registradas que substituem uma do plano e a opção marcada como comida continuam ligadas a ela. Resolve o cuidado anotado para o bloco F.
60. Painel no estilo B (escolha do usuário): menu fixo à esquerda (Hoje, Dieta, Treino, Resumos), que no celular vira uma barra embaixo. A tela Hoje tem o dia por extenso, quatro números (calorias de hoje, proteína, quanto falta ou a diferença do peso de referência, saldo da semana), a "linha do dia" (refeições com as opções para marcar o que comeu, a proteína e o treino de hoje com a ficha) e, ao lado, o anel de progresso, as bolinhas da semana e o peso com um mini gráfico dos últimos 30 dias.
61. Páginas Dieta e Treino depois do cadastro: as mesmas telas da alimentação (com o quadro do gasto, o cardápio e os macros) e dos treinos (ficha, cardio e esportes), para ver e mudar o plano a qualquer momento. Fora do cadastro não aparece o atalho para ajustar a meta.
62. Revisão em três blocos (objetivo, calorias, plano), cada um com o essencial à vista e os detalhes ao tocar: o destino; a conta basal + dia a dia + treinos e o semáforo; a dieta comparada à meta e os treinos da semana. Meta vermelha continua sem ser salva, com o motivo escrito.

63. Ajustar a refeição comida no painel ("comi 3 ovos em vez de 1", ou um alimento a mais da TACO): a refeição passa a ser registrada com o que foi comido (substitui a do plano, em medidas caseiras), o dia vira "alterado" e é refechado com o real; as outras exceções do dia continuam. "Voltar ao plano" desfaz; sem nenhuma exceção, o dia volta a confirmado (decisão 41). Vale a conferência de plausibilidade (decisão 39).
64. A linha do dia mostra, além da proteína, as calorias do que foi marcado e registrado contra a meta do dia ("415 de 1.987 kcal"). É acompanhamento: a conta do saldo continua a do dia (plano por padrão, exceções registradas).

65. O cardápio mira a meta em vez de sempre passar dela (pedido do usuário: a dieta montada estava ~200 kcal acima da meta). Cada opção busca a sua parte da meta e pode ficar até 3% abaixo (`toleranciaPorcaoAbaixo`, provisório), nunca abaixo da sua parte do piso de calorias; entre as combinações de porções, fica a de menor afastamento da receita mais distância do alvo. Só entram as opções a até 3% da parte da refeição (se houver suficientes), porque o plano conta a maior opção. Com a TACO real, quem come de tudo fica a até 2,7% da meta (média de 1,3%); cardápios bem restritos (vegano, 5 refeições, meta baixa) ainda podem passar um pouco. Substitui o "nunca abaixo do alvo" da decisão 45.
66. "Ajustar o cardápio à meta": a meta muda com o peso, os treinos e a data, e o cardápio salvo ficava parado. Quando o cardápio se afasta mais de 3% da meta, o painel e a página Dieta mostram o aviso com o botão; ajustar mantém a proporção entre as refeições, os alimentos e as opções, e muda só as porções (em medidas caseiras), como o montador (`reescalarOpcao`). Salada, legumes e azeite ficam fixos; itens digitados à mão ficam como estão.
67. Medidas caseiras sempre: alimento com medida na tabela do IBGE aparece sempre nela, mesmo quando a porção salva não cai numa meia medida ("1,3 unidade (65 g)"), com as gramas ao lado; no editor, a quantidade é digitada na medida.
68. O acompanhamento começa na primeira meta, não na atual: mudar a meta não apaga o histórico do painel e dos resumos. Os dias já fechados guardam o saldo com o déficit que valia neles.
69. Página Perfil (menu lateral): dados da pessoa (sexo, idade, altura, peso, IMC, cintura, basal, gasto), a meta atual com o destino e o semáforo, o histórico de metas e "Mudar a meta" (mesmo objetivo e semáforo completo do cadastro; meta vermelha não é salva). Depois de mudar, o app oferece ajustar o cardápio. Outra pessoa usa o app instalando no próprio computador; vários perfis no mesmo app ficam para as contas (fase 9).

70. O cardápio é ajustado à mesma meta de calorias que o painel mostra (a da semana, calculada com o peso tendência de segunda-feira). Antes, o botão "Ajustar o cardápio à meta" usava a meta calculada com o peso de hoje; se o peso tinha mudado na semana, o ajuste ia para outro número e o aviso continuava. O botão agora mostra "Ajustando…" e, depois, a confirmação com o antes e o depois.
71. O montador e o ajuste buscam a meta de proteína: cada refeição tem uma parte da meta (proporcional às calorias). Dentro da faixa de calorias da refeição, a escolha das porções segue esta ordem: alcançar a parte da proteína; se não der, a de mais proteína; por fim, a mais fiel à receita. A faixa de porções testada é mais larga, para trocar carboidrato por proteína (mais frango, menos arroz). Entre as opções, primeiro as que alcançam a sua parte. Com a TACO real, 1.792 kcal e meta de 142 g em 4 refeições dão de 134 a 160 g (antes, de 88 a 137 g). Um cardápio antigo com poucas opções pode continuar abaixo; a página Dieta indica refazer as perguntas.
72. Os quadrados do topo do painel mostram o que foi comido (marcado ou registrado) contra a meta de hoje: "Calorias comidas 1.898 de 1.888 kcal" e "Proteína comida 141 g de 160 g". Antes, "Calorias hoje" mostrava a meta, e o cardápio aparecia como "plano".
73. Os números do quadro de gasto e meta (Dieta e revisão) mostram a unidade "kcal" ao lado. No painel, um lápis (✎) ao lado da opção marcada abre o editor da refeição: a pessoa muda as quantidades (em medida caseira, com os gramas ao lado), tira ou acrescenta alimentos da TACO e salva o que comeu de fato. As calorias e a proteína do dia são atualizadas na hora.
74. O resto do dia se ajusta ao que já foi comido. O que falta para a meta de calorias (meta da semana menos o que foi marcado ou registrado) e para a meta de proteína é dividido entre as refeições ainda não comidas, na proporção do plano, e as porções delas são reajustadas só para hoje, com as mesmas regras do montador (medidas caseiras, proteína primeiro). O cardápio salvo não muda. Comeu menos: as próximas refeições aumentam; comeu mais: diminuem. A soma do dia nunca passa da meta (que já respeita o piso e o semáforo). Fica igual ao plano quando a diferença está dentro da tolerância (3%). Se a meta já foi alcançada, o painel avisa sem bronca.
75. A ficha de treino pode ser montada pela própria pessoa: ela escolhe a divisão (AB, ABC...), recebe um modelo com séries e repetições do ACSM (`modeloDeFicha`) e muda o que quiser: nome do treino, dias, duração, exercícios (da lista ou digitados), séries, repetições e descanso; pode acrescentar ou tirar treinos. A ficha sugerida pelas perguntas abre no mesmo editor, e a ficha salva pode ser editada depois. Salvar substitui a ficha anterior; cardio, luta e esporte ficam à parte (formulário antigo). O gasto de cada treino da ficha usa a musculação comum (código 02054, esforço moderado), como antes.
76. Progressão de carga: em cada treino da ficha, a pessoa registra as repetições e o peso de cada série (tela pensada para o celular, já preenchida com a última vez). Fica guardado por dia e treino (migração 9, `serie_registrada`); registrar o mesmo dia de novo substitui. A comparação usa só contas simples: maior peso da sessão e, com o mesmo peso, mais repetições nele (subiu, manteve, caiu). Não há estimativa de força máxima, porque exigiria fórmula com fonte. O registro de cargas não muda as calorias (o gasto vem do MET).
77. No lápis do painel dá para trocar um alimento por outro da TACO (por exemplo, ovo cozido por ovo frito), mantendo mais ou menos os mesmos gramas, convertidos para a medida caseira do novo alimento, além de tirar (✕) e acrescentar. Enquanto edita, a tela mostra as calorias e a proteína da refeição ao lado da faixa das opções da dieta. Se a refeição passar de 25% acima da maior opção, ficar 25% abaixo da menor ou tiver 25% menos proteína que a opção com menos proteína, aparece um aviso neutro (no editor e depois na refeição registrada). O aviso só informa; nada é bloqueado e o resto do dia se ajusta (decisão 74). A fração de 25% é provisória (`avisoRefeicaoForaDoPlanoFracao`).
78. O saldo aparece como "déficit X kcal maior (ou menor) que o planejado", no lugar de "adiantou" e "atrasou", que eram confusos. Nas listas de dias, a forma curta ("déficit 79 kcal menor"). Os resumos têm "O que é o saldo?", que explica a conta em palavras simples e lembra que o número de dias a mais ou a menos na chegada é uma estimativa.
79. Em vez do saldo, a tela mostra o resultado do dia: "déficit de 402 kcal" (comeu menos do que gastou) ou "superávit de 120 kcal" (comeu mais), com o planejado ao lado ("planejado: déficit de 481 kcal") e quantos dias isso muda na chegada. O número é o déficit planejado mais o saldo (`deficitFeito`); na semana e no mês, a soma dos dias contabilizados (`deficitDoPeriodo`). O saldo continua igual por dentro (seção 4.4) e segue valendo para a meta da semana, a aderência e o bloco E. Dia presumido tem o saldo positivo limitado a zero (regra 9), então aparece com o déficit planejado.
80. Pratos prontos e comida de fora entram pela tabela oficial do IBGE: Pesquisa de Orçamentos Familiares 2008-2009, Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil, Tabela 1 (energia, proteína, lipídios, carboidrato e fibra por 100 g; cerca de 1.960 itens, entre eles pizza, sanduíche, cachorro-quente, sushi, pudim, esfirra, coxinha, cerveja e açaí). Ela é lida do PDF oficial (`npm run pof`, `dados/pof.json`, fora do git como a TACO) e buscada junto com a TACO. O traço da tabela é "sem informação", não zero (nota 2 da Tabela 1). Os pratos mais comuns ganham medida caseira da Tabela de Medidas Referidas do mesmo IBGE (pizza em fatias, sushi em peças, pudim em fatias, lata de 350 ml etc.), e o registro de refeição extra passa a aceitar essas medidas. Marcas (Big Mac, por exemplo), brownie e cookie não estão na tabela: entram à mão com as calorias da embalagem ou do site da marca, até haver fonte para incluí-los.
81. Deslize e saldo positivo na prática (bloco E): a decisão é por semana. Ao abrir o painel numa semana nova, o app soma o saldo da semana anterior (segunda a domingo, só os dias contados) e, se ficou negativo ou positivo, mostra um cartão com as opções do motor; cada semana é decidida uma vez e a escolha fica no histórico (resumo do mês). Deslize: "mudar a data de chegada" (estender) ou "manter a data" (redistribuir, bloqueada se levar ao vermelho), com a recomendação e o motivo. Na meta por data, estender salva uma nova versão da meta com a data nova (passando pela mesma checagem de segurança) e manter a data não muda nada, porque o déficit é recalculado toda segunda pelo peso até a data, o que já espalha a diferença pelos dias que faltam (somar a dívida por fora contaria duas vezes). Na meta por ritmo, estender não muda nada (a chegada se move sozinha) e manter a data troca a meta para "por data", com a data de chegada atual. Saldo positivo: "manter o plano" é o padrão; "usar parte da margem" libera até a fração configurada do saldo para a semana seguinte, e o que for comido a mais dentro dela não vira deslize (a margem só desconta dívida, nunca cria saldo). Objetivo "definir o corpo" não tem esse cartão. Para testar a virada da semana, o servidor de teste aceita uma data fixa (`LOCKIN_DATA`, só junto com `LOCKIN_BANCO`).
82. Ajustes depois do cadastro (bloco F): a rotina pode ser mudada pelo Perfil ("Mudar a rotina"), com as mesmas perguntas do cadastro, e a tela mostra o gasto médio e a meta de calorias antes e depois. A rotina é a realidade da pessoa, então é salva mesmo se a meta atual ficar no vermelho com ela; nesse caso o app avisa para mudar a meta (meta vermelha continua sem ser salva). O Perfil também ganha "Acompanhar o corpo": a cintura (uma medida por dia; a do mesmo dia é substituída), com a variação desde a primeira, e as fotos de progresso com a data, guardadas só no computador, ao lado da foto de onde quer chegar. É o acompanhamento principal de quem define o corpo, em que o peso muda pouco.
83. Começar do zero: o Perfil tem "Apagar e recomeçar", que exige a palavra ZERAR digitada. Antes de apagar, o app guarda uma cópia do banco inteiro na pasta `dados` (`copia-antes-de-zerar-<data>-<hora>.sqlite`); se a cópia falhar, nada é apagado. Saem o cadastro, as metas, os dias, as refeições, os treinos, os pesos, a cintura, os registros de fotos e as escolhas; a pessoa continua a mesma (perfil vazio, cadastro desde a primeira etapa). Os arquivos de foto ficam na pasta, porque a cópia ainda aponta para eles.
84. A tabela do IBGE deixa de entrar inteira (corrige a decisão 80): ela repetia o que a TACO já tem (queijos, carnes, ovos com preparações confusas como "ovo ensopado" ou "ovo mingau"), e a busca mostrava o mesmo alimento duas vezes. Agora entra só uma seleção do que falta na TACO (`config/pof-selecao.json`, 97 itens): sanduíches e hambúrguer de lanchonete, pizzas, sushi, esfirras e outros salgados, batata frita, pratos prontos (feijoada, churrasco, tropeiro etc.), doces de confeitaria e sobremesas, algumas bebidas alcoólicas e o refrigerante diet. Quando as duas tabelas têm o mesmo alimento, fica o da TACO (a tabela principal, analisada em laboratório), e as medidas caseiras que eram do item do IBGE passam para o da TACO (lata de cerveja e de refrigerante, coxinha, quibe, pastel, estrogonofe, chocolate, bolo de chocolate e biscoito recheado). Alguns itens do IBGE ganham um nome mais claro na busca ("Pizza de calabresa", "Esfirra (esfiha)"). Ovo mexido: a tabela de medidas do IBGE registra o ovo mexido junto com a omelete, então entra a "Omelete" do IBGE como "Ovo mexido ou omelete simples", contada em ovos de 50 g (a unidade média do ovo preparado com gordura na mesma tabela de medidas).
85. Peito de peru fatiado (frios): a TACO só tem a carne de peru (crua ou assada) e o "Peito de peru" do IBGE também é a carne. O frios fatiado está no IBGE como "Blanquet de peru" (126 kcal e 17,5 g de proteína por 100 g) e entra como "Peito de peru fatiado (frios, blanquet)", contado em fatias de 17 g (tabela de medidas do IBGE, fatia de peito de peru). Buscar "blanquet" ou "peito de peru" acha o mesmo item.
86. Bebidas: a TACO não tem leite de vaca integral líquido (está sem energia na tabela, decisão 37) e chama o café coado de "Café, infusão 10%". Entram do IBGE o leite integral, o desnatado e o semidesnatado líquidos, o café com leite e o expresso; alguns itens da TACO ganham um nome mais claro na busca, sem mudar os valores (`config/nomes-taco.json`: "Café coado (sem açúcar)", "Leite integral em pó", "Achocolatado em pó", "Cerveja", "Refrigerante de cola" etc.). Leite líquido, café coado e chás aparecem primeiro na busca. As bebidas passam a ser contadas nas medidas padrão do IBGE, mostradas em ml (1 ml conta como 1 g): xícara de café (50 ml), xícara de chá (200 ml), copo americano (150 ml) e lata (350 ml). O isotônico do IBGE sai, porque a TACO já tem.
87. Café com leite com açúcar e com adoçante: o café com leite do IBGE é sem açúcar (o IBGE soma o açúcar à parte na análise do consumo). "Café com leite com açúcar" junta 1 xícara de chá (200 ml) de café com leite e 1 colher de chá cheia de açúcar refinado (5 g, tabela de medidas do IBGE; valores do açúcar da TACO), calculado pelo motor como média ponderada (`misturaPor100g`); o nome diz a quantidade. "Café com leite com adoçante" tem os valores do sem açúcar, porque o adoçante quase não tem calorias. Quem usa mais açúcar soma "Açúcar" à parte, contado em colheres de chá (5 g).
88. O montador mira a meta de proteína dos dois lados (corrige o excesso da decisão 71): antes ele só garantia alcançar a parte de cada refeição, e com uma meta de calorias alta (por exemplo, definir o corpo, em que a meta é o gasto do dia) as porções de carne cresciam junto e a proteína passava muito da meta (com 73 kg e meta de 146 g, o cardápio dava de 179 a 232 g). Agora cada opção alcança a sua parte e passa dela no máximo a folga provisória de 20% (`proteinaFolgaAcimaFracao`); se não der, passa o mínimo possível. A faixa de porções testada vai até 4 passos abaixo, para trocar carne por arroz, feijão ou legumes. Entre as receitas, primeiro as que ficam na faixa; quando há opções equilibradas suficientes, almoço e jantar começam nelas (podem repetir), e as outras continuam em "outras opções". No mesmo caso, o cardápio passou a dar de 156 a 171 g.
89. O reajuste do resto do dia (decisão 74) é só uma sugestão. Tocar numa opção da refeição conta a opção do plano, como sempre; a versão ajustada fica em "Sugestão para fechar o dia na meta", com o botão "Comi esta versão", e só é registrada quando a pessoa escolhe. O aviso diz que é opcional e mostra quanto o dia fecha acima (ou abaixo) da meta se a pessoa seguir o plano normal nas refeições que faltam (o que já comeu + o plano que falta − a meta). Esse excesso entra no fechamento do dia como qualquer refeição extra e aparece no resumo do dia ("X kcal acima" da meta, ao lado do que comeu), no resultado (superávit ou déficit menor) e no resumo da semana, com o impacto na data de chegada.
90. Treino planejado que não acontece: no painel, cada treino de hoje tem "Não vou treinar hoje" (e "Desfazer"), que registra o treino como não feito sem mexer nas refeições já registradas. O gasto do dia fica menor no que esse treino gastaria a mais do que ficar sentado (o mesmo cálculo do gasto de treino), e, havendo refeições pela frente, aparece a sugestão opcional de ajustá-las para manter o déficit planejado (mesmo antes de comer qualquer coisa), no mesmo formato da decisão 89. Se a pessoa seguir o plano normal, o déficit do dia fica menor e entra na conta da semana. Se o treino não acontece quando o dia já foi comido (por exemplo, à noite), não há o que ajustar no próprio dia: o app mostra uma mensagem neutra, a diferença entra na semana e o cartão de segunda (decisão 81) oferece mudar ou manter a data; também dá para treinar outro dia e registrar como treino extra. Compensar cortando refeições no dia seguinte não é sugerido.
91. Visual 8-bit, escolhido pelo usuário depois de três rodadas de protótipo (as versões carregadas de informação e as minimalistas demais foram descartadas): a base escura de antes, com janelas de moldura de pixel (cantos retos e borda dupla), números grandes e títulos das janelas na fonte de pixel Press Start 2P (o resto do texto na fonte normal, para ler fácil; sem internet, cai numa fonte de largura fixa), barras em blocos, botões retos e ícones em pixel feitos para o app (`web/pixel.js`): moeda para calorias, coxinha de frango para proteína, haltere para treino, bandeira para a meta, balança para o peso, calendário para a semana e prato na linha do dia. Os ícones são só enfeite; os números continuam escritos ao lado. Nenhuma arte de jogo existente é usada. O boneco personalizável (pele, cabelo, roupa), apoiado nas janelas, ficou para depois.
92. Definir o corpo com nível de definição e data (pedido do usuário em 25/11/2026): ao escolher definir o corpo, a pessoa pode ficar em "só manter o peso, sem data" (como antes) ou escolher um nível de gordura para chegar. A gordura de hoje vem do percentual medido no cadastro quando o método é confiável (DEXA, bioimpedância clínica, dobras por profissional); sem ele, é estimada pela cintura e pela altura com o RFM (Woolcott e Bergman, Scientific Reports, 2018: 64 − 20 × altura ÷ cintura para homens, 76 para mulheres). Os níveis seguem a tabela do American Council on Exercise e a meta de cada um é o limite de cima da faixa (o mais conservador): Saudável 24% (mulheres 31%), Em forma 17% (24%), Bem definido 13% (20%); só aparecem os níveis abaixo da gordura de hoje. O peso de chegada supõe a massa magra igual (conta conservadora; quem ganha músculo chega ao mesmo % com mais peso). Com nível, a meta vira uma meta por data com esse peso de chegada: déficit, semáforo, piso e bloqueio do vermelho iguais aos de emagrecer, e a data sugerida é a primeira verde (ou a primeira que não é vermelha). A proteína continua a de definir o corpo (2,0 g/kg). No Perfil, a barra de progresso vai do % do começo até a meta, com a data no fim; o % de hoje vem da última cintura medida depois do começo (ou, quando a meta usou um % medido, do peso tendência com a massa magra igual). Emagrecer ganha a mesma barra pelo peso. Migração 10 (meta com gordura_inicial_pct, gordura_alvo_pct, gordura_nivel e gordura_metodo). Parâmetros novos, com fonte, em `config/parametros.json` (níveis provisórios).
93. Bonequinho do Perfil (pedido do usuário em 25/11/2026): foi feito e testado em três versões, mas nenhuma agradou, e o usuário pediu para tirá-lo do app por enquanto. O Perfil ficou com três janelas em cima (meta, "Seu progresso" com a barra da decisão 92, e dados) e as outras embaixo. A tabela `avatar` da migração 10 ficou sem uso (migração já usada não muda). Se o bonequinho voltar, começar pelo visual com o usuário antes do código. Em 30/11/2026 houve mais quatro protótipos (só visuais, fora do app); o que mais agradou foi a referência de um cozinheiro em pixel (cabeça larga, olhos quadrados, corpo curto), adaptada para roupas de academia. O usuário pausou o assunto de novo; nada entrou no app.
94. Refeição boa vira opção do cardápio fixo (pedido do usuário em 26/11/2026). No lápis do painel, a refeição comida é "boa" quando não passa muito das calorias da maior opção da refeição (`muito_acima`) e não fica com proteína muito abaixo da opção com menos proteína (`pouca_proteina`); são os mesmos limites da decisão 77 (`avisoRefeicaoForaDoPlanoFracao`). Só então aparece "Adicionar ao cardápio fixo": a pessoa escolhe qual opção da mesma refeição sai, e a refeição comida (com os alimentos da TACO e as quantidades de fato) entra no lugar dela. As outras opções, as outras refeições e os ids continuam. Calorias baixas não desqualificam; refeição com alimento sem proteína na TACO não é confirmada como boa. O dia não muda (nada é registrado como comido). É ação da pessoa, nunca automática; o cardápio pode ficar acima ou abaixo da meta, e o painel avisa como já faz (`cardapioForaDaMeta`). Código: `refeicaoBoaParaOCardapio` (`engine/alimentos.ts`), `adicionarRefeicaoAoCardapio` (`servicos/registroDia.ts`), rota `/api/dia/refeicao/cardapio`. Testes em `servicos/proteina.test.ts`.
95. Metas de hoje na lateral do painel (pedido do usuário em 26/11/2026). A janela do anel (círculo com as kcal de hoje) saiu; no lugar, a janela "Metas de hoje" na coluna da direita mostra quatro barras, nesta ordem: calorias, proteína, gordura e carboidrato. A cor de cada barra vai do amarelo (vazia) ao verde (cheia) conforme enche, e fica vermelha só quando o valor arredondado passa da meta. Meta de gordura: 30% das calorias do dia (`gorduraFracaoEnergia`, OMS, Healthy diet, fact sheet 394: gordura total até 30% da energia). Meta de carboidrato: o que sobra da meta de calorias depois da proteína e da gordura, pelos fatores gerais de Atwater (`kcalPorGramaProteina` 4, `kcalPorGramaCarboidrato` 4, `kcalPorGramaGordura` 9; FAO 2003), nunca negativa. Ambas provisórias. Gordura e carboidrato comidos contam só alimentos da TACO/IBGE (os digitados à mão não têm macros). Código: `metasDeMacros` (`engine/objetivo.ts`), `macros` em `proteinaDoDia`, `macrosHtml` em `web/dia.js`.
96. Treino separado das refeições no painel (pedido do usuário em 26/11/2026). A linha do dia fica só com as refeições e um botão "+ Refeição extra". O treino ganhou a janela "Treino de hoje", na coluna da direita, com "✓ Treinei" (ajuste `feito` sem duração: confirma o treino, não muda o gasto) e "Não treinei hoje" (decisão 90); tocar de novo no botão marcado desfaz. Atividade extra ou outra duração continuam na tela de detalhar o dia. Código: `marcarTreinoDoDia` (`servicos/registroDia.ts`), rota `/api/dia/treino` com `estado` ("feito", "nao_feito" ou null). Testes em `servicos/proteina.test.ts`.
97. Seus alimentos (pedido do usuário em 26/11/2026): a pessoa cadastra no Perfil produtos que não estão na TACO nem no IBGE, como o whey, copiando do rótulo o nome, o nome da porção ("scoop"), o peso da porção e as calorias, a proteína, o carboidrato e a gordura dela. Os números são da pessoa; o app só converte para 100 g e usa nas mesmas contas (calorias, proteína e metas de hoje). O alimento aparece primeiro na busca, marcado "seu", com a porção como medida caseira ("1 scoop = 30 g"). A única conferência é a do impossível: proteína, carboidrato e gordura juntos não passam do peso da porção. Editar cria uma versão nova e desliga a antiga, e apagar só desliga, para os dias já registrados não mudarem. Migração 11 (`alimento_proprio`), `servicos/alimentosProprios.ts`, rotas `/api/alimentos/proprios`. Junto, foi corrigido um erro antigo: ao abrir "detalhar o dia" e salvar, os alimentos já registrados voltavam como texto e perdiam a proteína; agora continuam ligados à tabela.

**Em aberto**

1. Ampliar o catálogo de atividades quando surgirem pedidos de atividades que faltam (lacunas listadas no Apêndice A), sempre com código e MET de fonte confiável.
2. Limite do aumento de déficit aceito na redistribuição (provisório: +150 kcal/dia).
3. Piso calórico e demais parâmetros de segurança, a validar com um nutricionista.
4. Janela da média móvel do peso (provisório: 7 dias) e regras de calibração (mínimo de dados, limite de ajuste por ciclo).
5. Proteção de dados (LGPD): armazenamento, consentimento e exclusão, antes de abrir a outros usuários.
6. ~~Base nutricional~~: resolvido pela decisão 28 (TACO; alimento fora dela entra à mão).
7. Hospedagem na nuvem e formato para celular, depois da validação local (preferência por opções gratuitas).
8. Divergência entre o ritmo real do peso e o previsto que gera aviso (6.2): definir durante o uso real, junto com a calibração.
9. Análise por IA da foto do corpo desejado (a foto em si já entra sem IA, decisão 47; a IA depende de API paga, que o usuário preferiu não usar por enquanto). A IA só ajudaria a descrever e classificar o objetivo (por exemplo, perder gordura, ganhar massa, definir); o peso-alvo continua escolhido pelo usuário e validado pelo motor, porque a IA não gera números. Cuidar da precisão e do efeito na imagem corporal (seção 12).
10. ~~Ganho de massa com superávit~~: resolvido pela decisão 111. Ficou em aberto só a decisão da semana passada (bloco E) para quem ganha massa, que por enquanto não aparece.
11. Sugestão de distribuição inicial da rotina de 24 h pela profissão (seção 3.3): só com valores de fonte confiável.

## 12. Riscos e limitações

- **Calorias de treino são estimativas** com margem de erro grande, e tendem a ser superestimadas.
- **Registro de comida costuma ser subnotificado**, o que distorce o déficit realizado. O modelo de plano por padrão aumenta esse risco, por isso os status de confiança e a conferência pelo peso.
- **O peso oscila** por água, sal, sono e ciclo menstrual, então o ritmo de curto prazo é ruidoso.
- **A constante de 7.700 kcal/kg é uma simplificação.**
- **O MET é uma média padronizada** (1 MET = 3,5 mL/kg/min como repouso); o motor individualiza usando o basal do usuário, e a calibração corrige o resto.
- **Questionário tem limite:** a calibração com peso real é o que corrige o gasto estimado.
- **A tabela do Compendium tem valores com inconsistências aparentes** (por exemplo, ciclismo para transporte com esforço leve e com esforço alto, ambos em 9,3). Por isso só se usa a tabela curada.
- **Linguagem do app pode influenciar a relação da pessoa com comida e exercício.** Manter o tom neutro e revisar as mensagens.
- O app **não substitui nutricionista ou médico** e deve deixar isso claro.

## 13. Plano de construção por fases

0. **Preparação:** ambiente (Node.js), repositório git e estrutura de pastas.
1. **Validação da especificação (opcional):** revisar parâmetros, MET e regras com um profissional, se o usuário quiser. Não bloqueia nenhuma fase; os valores ficam marcados como provisórios na configuração.
2. **Motor de cálculo e testes:** basal, gasto, TEF, déficit, semáforo, fluxos de deslize e saldo, status do dia.
3. **Banco de dados local (SQLite) e registros:** peso, plano alimentar, refeições (entrada manual), treinos, dias.
4. **Telas no computador (navegador):** cadastro, check-in do dia, registro de alterações, resumos diário, semanal e mensal.
5. **Uso real por algumas semanas:** ajustar regras e iniciar a calibração.
6. **Montar junto com o usuário:** objetivos além de emagrecer (item em aberto 10) e o que o uso real pedir nos montadores. Os montadores de dieta e de treino já entraram na fase 4 (decisões 45 e 46).
7. **Publicação na nuvem e versão para celular (PWA)**, preferindo opções gratuitas.
8. **Camada de IA e Telegram:** registro de refeições por texto ou foto, lembretes, explicações das recomendações e, se aprovado, objetivo por foto ou descrição (item em aberto 9).
9. **Contas de usuário, proteção de dados e abertura a outras pessoas;** só então avaliar app nativo e WhatsApp.

---

## Apêndice A — Tabela de atividades (rascunho)

Fonte: 2024 Adult Compendium of Physical Activities (Herrmann et al., J Sport Health Sci 2024;13(1):6-12; pacompendium.com). Valores e códigos originais; velocidades convertidas de mph para km/h. Cada linha deve guardar o código, o MET e a versão da fonte.

Faixas de intensidade do Compendium: sedentário 1,0 a 1,5; leve 1,6 a 2,9; moderada 3,0 a 5,9; vigorosa a partir de 6,0.

### Musculação e condicionamento

| Atividade | Código | MET |
|---|---|---|
| Musculação, vários exercícios, 8 a 15 repetições | 02054 | 3,5 |
| Musculação, agachamento/terra, esforço lento ou explosivo | 02052 | 5,0 |
| Musculação, powerlifting ou fisiculturismo (vigoroso) | 02050 | 6,0 |
| Academia, musculação + aeróbico na mesma visita | 02061 | 5,0 |
| Calistenia leve / moderada / vigorosa | 02024 / 02022 / 02020 | 2,8 / 3,8 / 7,5 |
| Circuito leve / moderado / vigoroso | 02034 / 02035 / 02040 | 3,5 / 5,0 / 7,5 |
| HIIT moderado / vigoroso | 02210 / 02214 | 7,0 / 11,0 |
| Elíptico moderado / vigoroso | 02048 / 02049 | 5,0 / 9,0 |
| Remo ergômetro moderado / vigoroso | 02071 / 02072 | 5,0 / 7,5 |
| Pular corda, ritmo lento / moderado | 15552 / 15551 | 8,3 / 11,8 |
| Yoga Hatha / Yoga Power | 02150 / 02160 | 2,3 / 4,0 |
| Pilates geral / alongamento leve | 02105 / 02101 | 2,8 / 2,3 |
| Zumba, aula | 02310 | 6,5 |
| Aeróbica, baixo impacto / alto impacto | 02005 / 02006 | 4,8 / 8,0 |

### Corrida (por velocidade)

| Velocidade | Código | MET |
|---|---|---|
| 6,4 a 6,8 km/h | 12028 | 6,5 |
| 8,0 a 8,4 km/h | 12030 | 8,5 |
| 9,7 a 10,1 km/h | 12050 | 9,3 |
| 11,3 km/h | 12070 | 11,0 |
| 12,9 km/h | 12090 | 12,0 |
| 14,5 km/h | 12110 | 13,0 |
| 16,1 km/h | 12120 | 14,8 |

### Caminhada, ciclismo e natação

| Atividade | Código | MET |
|---|---|---|
| Caminhada 4,5 a 5,5 km/h | 17190 | 3,8 |
| Caminhada 5,6 a 6,3 km/h (exercício) | 17200 | 4,8 |
| Caminhada 6,4 a 7,1 km/h (muito rápida) | 17220 | 5,5 |
| Trilha em ritmo normal, sem carga | 17082 | 5,3 |
| Passear com o cachorro | 17165 | 3,0 |
| Bicicleta, ritmo fácil / moderado / vigoroso | 01015 / 01016 / 01017 | 4,3 / 7,0 / 9,0 |
| Bicicleta ergométrica 50 W / 70–80 W / 101–125 W / 126–150 W | 01214 / 01218 / 01224 / 01228 | 4,0 / 5,8 / 6,8 / 8,0 |
| Spinning, aula | 01270 | 9,0 |
| Natação, crawl lento / médio / rápido | 18240 / 18290 / 18230 | 5,8 / 8,0 / 9,8 |
| Natação, nado de lazer | 18310 | 6,0 |

### Esportes e lutas

| Atividade | Código | MET |
|---|---|---|
| Futebol casual / competitivo | 15610 / 15605 | 7,0 / 9,5 |
| Futsal | 15195 | 7,8 |
| Basquete, geral / jogo | 15055 / 15040 | 7,5 / 8,0 |
| Vôlei, geral / quadra competitivo / praia | 15710 / 15711 / 15725 | 4,0 / 6,0 / 8,0 |
| Tênis, duplas / geral moderado / simples | 15685 / 15675 / 15690 | 4,5 / 6,8 / 8,0 |
| Artes marciais, ritmo lento (iniciantes) / moderado | 15425 / 15430 | 5,3 / 10,3 |
| Judô | 15433 | 11,3 |
| Boxe, saco de pancada / sparring | 15110 / 15120 | 5,8 / 7,8 |
| Escalada, dificuldade baixa-moderada / alta | 15537 / 15535 | 5,8 / 7,3 |

### Lacunas a resolver

O Compendium não lista atividades comuns no Brasil como padel, beach tennis, CrossFit, treino funcional e jiu-jítsu como categoria própria. Para elas o usuário escolhe, dentro do app, uma atividade aproximada do catálogo (por exemplo, HIIT ou circuito para treino funcional), e o treino é marcado como estimativa menos precisa. O MET cobre a sessão inteira (inclui pausas entre séries); confirmar se isso reflete o treino do usuário.
98. Proteína no dia e nos resumos (pedido do usuário em 29/11/2026): ao abrir um dia para detalhar (e no que já passou), aparece a barra "Proteína do dia" com o que foi comido e a meta de proteína daquele dia, a mesma conta do painel (só as refeições marcadas como comidas e as registradas fora do plano). O resumo diário mostra a proteína comida e a meta do dia (em "não registrado", diz que nenhuma refeição foi marcada). O resumo semanal soma a proteína e a meta dos dias já chegados com alguma refeição marcada; dias sem nada marcado ficam de fora da soma, e a semana lista a proteína de cada dia. Mês não entrou. Código: `detalhesDoDia`, `resumoDiario` e `resumoSemanal` (`servicos/registroDia.ts`, `servicos/resumos.ts`), telas em `web/dia.js` e `web/resumos.js`. Testes em `servicos/proteina.test.ts`.
99. Resumo escrito do dia (pedido do usuário em 29/11/2026): abaixo das janelas de dieta e treino, o "Resumo do dia" tem no máximo duas frases neutras com o principal do dia (o usuário achou a primeira versão, uma frase por refeição, detalhada demais). A primeira fala das calorias acima ou abaixo da meta e, se passou, das refeições que mais pesaram (aviso `muito_acima` da decisão 77). A segunda traz o principal ajuste, nesta ordem: proteína que faltou, gordura acima da meta, treino planejado não feito. Diferenças de até 5% da meta não são comentadas (`feedbackFolgaFracao`, provisório); refeição pulada não é avaliada; sem nada a comentar, "Dia dentro do plano". Não é IA: cada frase vem de um número ou aviso calculado (`feedbackDoDia`, `engine/resumo.ts`; montado em `resumoDiario`). Ajustes visuais: "Dieta" com ícone de maçã (`maca` em `web/pixel.js`), "faltaram X g", detalhe do gasto (sem a digestão e digestão), e a janela Resultado sem texto extra. Testes em `engine/resumo.test.ts`.
100. Cor do dia no resumo diário (pedido do usuário em 29/11/2026): a janela "Gastou" fica só com o número (o detalhe do gasto saiu por confundir), e a janela "Resultado do dia" mostra a cor com que o dia fechou, pela distância entre o que foi comido e a meta de calorias, para cima ou para baixo: verde até 5% (na meta ou perto dela), amarelo até 15%, vermelho além disso (`diaVerdeFracao` e `diaAmareloFracao`, provisórios). Código: `corDoDia` (`engine/resumo.ts`), `numeros.cor` em `resumoDiario`. Testes em `engine/resumo.test.ts`.
101. Resumo da semana no formato do dia (pedido do usuário em 29/11/2026): a aba Semana segue a mesma ordem e as mesmas métricas do resumo do dia. Topo: dias registrados e semáforo da meta. Dieta: Comeu (média por dia, meta e quanto acima ou abaixo), Gastou (média por dia do gasto total, o mesmo número do dia), Proteína (média por dia nos dias com refeição marcada, meta e quanto faltou) e Resultado da semana (déficit ou superávit somado, com a cor da semana pela média do que foi comido, mesma regra da decisão 100). A janela "Meta da semana" (batida ou não) saiu, porque a cor e o resultado já dizem isso. Treino: uma janela com feitos de planejados (e não feitos ou trocados), e uma segunda só quando houve treinos extras; calorias de treino e efeito líquido saíram. Dias: cada dia com a cor, o resultado e a proteína. Resumo da semana: no máximo duas frases, como o do dia (`feedbackDaSemana`, `engine/resumo.ts`). O mês não mudou. Testes em `engine/resumo.test.ts`.
102. Meta de água (pedido do usuário em 29/11/2026): a meta é a parte da água total que não vem dos alimentos, pela EFSA (2010): 2,0 L/dia para homens e 1,6 L/dia para mulheres (`aguaMlPorDiaMasculino` e `aguaMlPorDiaFeminino`, provisórios). A pessoa informa o tamanho da garrafa (no painel, na primeira vez, ou no Perfil); o app calcula as garrafas do dia (a meta dividida pela garrafa, arredondada para cima) e espalha os lembretes depois das refeições na linha do dia (diferença de no máximo uma garrafa entre eles). Tocar no lembrete marca as garrafas como bebidas; tocar de novo desmarca. Em "Metas de hoje" aparece a barra da água (garrafas bebidas de garrafas do dia); beber mais que a meta não fica vermelho. Migração 12 (`agua_garrafa`, `agua_dia`), `engine/agua.ts`, `servicos/agua.ts`, rotas `/api/agua`, `/api/agua/garrafa` e `/api/agua/dia`.
103. Telas mais limpas (pedido do usuário em 29/11/2026), com a mesma lógica dos resumos (decisões 99 a 101): sai o que repete outra parte ou não ajuda a decidir. Página principal: saíram os quatro quadrados do topo (repetiam as barras de "Metas de hoje"), as janelas "Sua meta" (está no Perfil) e "Últimos dias" (está na Semana e nos Resumos), a previsão do dia e as legendas embaixo dos botões; o déficit da semana foi para o título da janela Semana. Linha do dia: a refeição escolhida mostra só kcal, proteína (P), carboidrato (C) e gordura (G); os alimentos ficam em "Mostrar detalhes" (o serviço passou a mandar gordura e carboidrato de cada opção). Dieta: depois que a dieta foi escolhida, os botões do cadastro somem; "Salvar alterações" aparece só depois de mudar algo, e refazer as perguntas ou informar a própria dieta ficam em "Montar outro cardápio", recolhido; saiu o texto do gasto "contando a digestão". Perfil: meta (com a barra de progresso dentro) e dados em cima; corpo, água e rotina, e seus alimentos (formulário recolhido) no meio; histórico de metas e começar do zero recolhidos no fim; saiu a janela "Para outra pessoa usar".
104. Meta de água pela pessoa (pedido do usuário em 29/11/2026, corrige a decisão 102): a meta de beber é 1 ml por kcal gasta no dia (National Research Council, RDA 10ª ed., 1989: 1 ml/kcal de gasto para adultos, até 1,5 com atividade e suor; aplicado só às bebidas, fica dentro dessa faixa), com o gasto previsto do dia, que já depende do peso, da altura, da idade, do sexo, da rotina e dos treinos planejados. Por isso a meta sobe em dia de treino. Os valores da EFSA por sexo (2,0 L e 1,6 L) viraram o mínimo. Sem o gasto (cadastro incompleto), a meta fica no mínimo. Parâmetro `aguaMlPorKcal` (provisório). Não há recomendação oficial em ml por kg de peso: o "35 ml/kg" vem de médias de pesquisa, por isso não foi usado.
105. Celular dos amigos e App Store (pedido do usuário em 29/11/2026): plano em `docs/plano-celular.md`. Caminho recomendado (gratuito): os dados ficam no celular de cada pessoa. O mesmo motor roda no navegador do celular, com SQLite em WebAssembly, e os arquivos do app ficam num site estático gratuito. Instala pela Tela de Início, funciona sem internet, sem conta nem servidor; backup por exportar e importar. A opção com nuvem e contas fica para depois. App Store: o mesmo app embrulhado com o Capacitor; exige o Apple Developer Program (pago, anual) e um Mac com Xcode. Primeiro passo feito: app instalável (PWA), com `web/manifest.webmanifest`, `web/sw.js` ("rede primeiro"; nunca guarda /api), ícones PNG gerados por `scripts/gerar-icones.mjs` (sem pacotes) e as etiquetas do iPhone em `web/index.html`. Os próximos passos esperam as decisões do usuário listadas no plano.
106. Dados no celular (escolha do usuário em 29/11/2026, segue a decisão 105): o app do celular roda o mesmo motor, os mesmos serviços e as mesmas operações do PC dentro do navegador, sem servidor. As operações saíram de `servidor/app.ts` para `servidor/rotas.ts` (sem nada do computador), usadas pelo servidor do PC e pelo celular. No celular, o `node:sqlite` é trocado por um adaptador com a mesma interface sobre o SQLite em WebAssembly (`celular/sqlite.ts`, sql.js); o banco fica no aparelho (IndexedDB) e é salvo depois de cada operação que muda algo (até um GET pode gravar, como o painel que fecha os dias). As fotos ficam no aparelho e o service worker as entrega no mesmo endereço `api/fotos/N`. No Perfil, só no celular, "Exportar meus dados" (baixa o banco) e "Importar um arquivo" (confere a versão e a tabela de pessoas antes de trocar). "Começar do zero" no celular não guarda cópia em pasta; o texto sugere exportar antes. `npm run celular` monta `dist-celular/` (fora do git) com esbuild; `npm run celular:servir` serve para testar. Ferramentas novas, só de desenvolvimento: sql.js 1.15.2 e esbuild 0.28.2 (o PC continua sem dependência para rodar). Testes em `celular/sqlite.test.ts` rodam cadastro, dia a dia, resumos, água e começar do zero sobre o adaptador.
107. Foco do treino (pedido do usuário em 29/11/2026, depois de a mãe dele receber um ABC com dois dias de parte de cima e um de pernas): o montador pergunta primeiro "O que você mais quer desenvolver?" com três respostas: o corpo todo (a divisão clássica, igual a antes), pernas e glúteos, ou parte de cima. A pergunta é obrigatória e o app não escolhe pelo sexo da pessoa. O foco não muda a divisão, os dias nem as 48 h entre treinos iguais: só troca os grupos de cada treino (A, B, C...), com o grupo prioritário primeiro e com mais exercícios (princípio da prioridade, ACSM 2009). Ex.: ABC com pernas e glúteos vira A pernas (frente da coxa), B parte de cima, C glúteos e posterior. Os treinos de cada foco ficam em `config/treino.json` (`focos`), com a regra de manter as mesmas letras da divisão; a divisão sem versão para o foco fica como está (parte de cima no ABC, ABCD e ABCDE, que já priorizam a parte de cima). Respostas antigas, sem foco, ficam com o corpo todo. Status: provisório.
108. Ajustes do celular (29/11/2026): no Perfil, o botão virou "Mudar o objetivo ou a meta", com a explicação de que nada é apagado; "Começar do zero" virou "Apagar todas as informações" e lembra que, para trocar só o objetivo, há o botão de cima. Telas que passavam da largura no celular (dias da rotina, seletor do "algo mudou", ficha de treino) foram ajustadas para 360 px. Barras de gordura e carboidrato ganharam ícones próprios (abacate e pão) no lugar do prato.
109. Ícone e estilo de jogo (29/11/2026, escolha do usuário): o ícone virou a fechadura-pessoa desenhada em pixel (16 × 16 quadradinhos, fundo azul das janelas, sombra azul-escura), gerado por `scripts/gerar-icones.mjs` junto com o `web/icone.svg`. As telas seguem o estilo "menu de RPG": fundo azul-noite, janelas azuis com borda branca dupla, seta ▶ dourada na opção escolhida e botão principal dourado (`web/estilo.css`, bloco da decisão 109). Verde, amarelo e vermelho continuam com o sentido do semáforo e sempre vêm com o nome da cor.
110. Produtos de marca (29/11/2026, pedido do usuário; provisório): chocolates e energéticos que a TACO e o IBGE não têm (Bis, KitKat, Snickers, Twix, Sonho de Valsa, Ouro Branco, Prestígio, Talento, Baton, Kinder Bueno, Lacta ao leite, M&M's, Monster, Monster Ultra, Red Bull e Red Bull Sugarfree) entram na busca com os números do rótulo, a página consultada em cada item (`config/marcas.json`) e a unidade do produto como medida caseira. Fontes: Open Food Facts (foto do rótulo, pelo código de barras) e lojas que reproduzem o rótulo; Baton, Kinder Bueno e Lacta ao leite vêm do FatSecret, conferido com a loja quando possível. Ficaram de fora os produtos sem rótulo confiável (Oreo, Trento, Doritos). Bebida: 1 ml = 1 g, como a TACO. Na busca, aparecem junto com os básicos (quem digita "bis" quer o Bis, não biscoito) e também por apelidos ("redbull", "energetico"). Produto que falte, a pessoa cadastra em "Seus alimentos" (decisão 97).
111. Ganhar massa (29/11/2026, pedido do usuário; números provisórios): terceiro objetivo, ao lado de emagrecer e definir o corpo. A pessoa informa o peso de chegada e escolhe um de dois ritmos, os dois da revisão de Iraki J et al., Nutrition Recommendations for Bodybuilders in the Off-Season (Sports, 2019): "Devagar", ganhar cerca de 0,25% do peso por semana comendo 10% acima do que mantém o peso (o mais conservador, indicado a quem já treina há tempo), ou "Mais rápido", cerca de 0,5% por semana com 20% acima (para quem está começando). O app não aceita outro ritmo, então nenhuma proposta passa da faixa recomendada. A meta do dia é a manutenção × (1 + superávit); no motor, isso é um D negativo (D = −superávit × G, `engine/ganho.ts`), e o resto das contas segue igual: o resultado do dia mostra "superávit", o saldo e o impacto na data valem com o sinal certo (comer menos que o plano afasta a chegada). A tela mostra "comer cerca de X kcal a mais", a diferença entre a meta e a manutenção. A chegada é estimada pelo ritmo e a projeção usa o peso real subindo ("o peso não está subindo" quando não sobe). Semáforo do peso de chegada pelo IMC da OMS: verde abaixo de 25, amarelo de 25 até antes de 30 (dá para seguir; com musculação parte do peso é músculo; acompanhar a cintura) e vermelho a partir de 30 (obesidade), que não é salvo. Proteína: 2,0 g por kg (Iraki 2019: 1,6 a 2,2; ISSN 2017). A tela lembra que a musculação é o que transforma as calorias a mais em músculo e pede a cintura a cada duas semanas. A barra de progresso do Perfil anda para cima. A decisão da semana passada (bloco E) não aparece para quem ganha massa (ela foi pensada para o déficit). Migração 13 (objetivo "ganhar" na tabela meta, com ritmo em % do peso). Parâmetros novos em `config/parametros.json` (versão 2026-11-29.1).
112. Proteína conforme o caso (29/11/2026, pedido do usuário; provisório): quem tem musculação nos treinos da semana (grupo "Musculação" do catálogo) passa a ter 2,2 g por kg por dia em qualquer objetivo, o topo da faixa (Morton et al., Br J Sports Med 2018: com treino de força, o ganho de massa magra para de subir perto de 1,6 g/kg, com limite superior de 2,2; Iraki et al. 2019: 1,6 a 2,2 g/kg no ganho; no déficit, Helms et al. 2014 indica até mais por kg de massa magra). Sem musculação, fica o valor do objetivo (2,0 g/kg, ISSN 2017). Emagrecer continua contando pelo menor entre o peso de hoje e o peso-alvo. A tela diz "mais alta porque você faz musculação". Parâmetro `proteinaComMusculacaoGPorKg`; serviço `fazMusculacao`.
113. Definir o corpo sem a cintura e com o ritmo da gordura (29/11/2026, pedido do usuário): a cintura passa a ser opcional e fica abaixo da prévia, acima das fotos. Sem ela (e sem um % medido), a gordura de hoje é estimada pelo IMC e pela idade (Deurenberg, Weststrate e Seidell, Br J Nutr 1991: 1,2 × IMC + 0,23 × idade − 10,8 × sexo − 5,4), com o aviso de que a cintura deixa a conta mais precisa; com músculo acima da média, a estimativa pelo IMC passa do real. Cada nível e a prévia mostram o ritmo médio: pontos de % de gordura a menos por semana e por mês (mês de 365,25 ÷ 12 dias) e "chega a X% em DATA" (`ritmoDeGordura`, `engine/gordura.ts`). Com a estimativa pelo IMC, a barra de progresso anda pelo peso tendência, supondo os músculos iguais. Migração 14 (método "imc" na meta).
114. Seus treinos (29/11/2026, pedido do usuário): "Você já tem uma ficha de treino?" Sim, já tenho → a pessoa diz quantos treinos a ficha tem (A a ABCDE) e digita tudo num editor em branco (exercícios, séries, repetições, descanso e dias); o app não sugere exercícios. Não, monte para mim → as perguntas do montador (decisões 46 e 107). Linhas deixadas em branco não são salvas. O editor ganhou o botão "+ Exercício" (digitar) ao lado de "+ Escolher da lista".
115. Ficha digitada pela lista (29/11/2026, pedido do usuário; corrige a decisão 114): o editor da ficha não tem mais o botão "+ Exercício"; os exercícios entram só por "+ Escolher da lista (grupo muscular)", e quem não acha o seu escolhe "Outro (digitar)" no fim da lista. A ficha de "Sim, já tenho" abre sem nenhum exercício. A lista da academia cresceu de 3 a 5 para 6 a 15 exercícios por grupo (75 novos, nomes comuns de academia, em `config/treino.json`); os novos entram no fim, então o montador, que usa os primeiros de cada grupo, continua propondo a mesma ficha.
116. Definir o corpo mantendo o peso (29/11/2026, pedido do usuário; provisório): depois de escolher o nível de gordura, a pessoa escolhe como chegar. "Perdendo peso" é o caminho de antes (déficit até o peso de chegada, que supõe os músculos iguais, e a data que ela escolhe). "Mantendo o peso" fica no peso de hoje, sem déficit, e troca gordura por músculo com musculação: a gordura a sair é peso × (% de hoje − % da meta), o mesmo tanto de músculo entra, e a data é estimada pelo ganho de massa magra de quem já treina, 0,1 kg por semana (Benito et al., Int J Environ Res Public Health 2020: +0,98 kg em cerca de 10 semanas nos treinados; o número dos destreinados, 1,54 kg, daria uma data mais curta, e o app usa o mais lento). Exemplo: 73 kg, de 19,3% para 13% → cerca de 4,6 kg trocados, 46 semanas. A tela mostra os dois caminhos com o ritmo em % por semana e por mês. A meta fica salva com modo "manter", o nível de gordura e a data estimada (sem migração: a tabela já aceitava). A barra de progresso anda pela cintura: com o % do começo vindo de outro método, soma-se a variação da estimativa pela cintura entre a primeira e a última medida desde o começo. Função `recomposicaoMantendoOPeso` (`engine/gordura.ts`).
117. Peixes e comida japonesa da TBCA (29/11/2026, pedido do usuário): a TACO e o IBGE não têm tilápia (o IBGE só tem "peixe de água doce", genérico) e têm um único "Sushi". Entram 24 itens da Tabela Brasileira de Composição de Alimentos (TBCA, USP/FoRC), com o código de cada um para conferir no site (`config/tbca.json`, `servicos/tbca.ts`): tilápia (crua, cozida, grelhada e grelhada com óleo), tambaqui, pirarucu, linguado e abadejo, e hot roll, uramaki, Califórnia, hossomaki com cream cheese, sushi de pepino e de pepino com manga e salmão, temaki, arroz de sushi, guioza e yakisoba. Medidas caseiras do IBGE (Tabela de Medidas Referidas): peça de sushi de 30 g ("sushi recheado de pepino/kanikama - unidade", usada para todas as peças) e filé médio de peixe de 120 g ("peixe cozido - filé médio", também para a posta). Temaki, guioza e yakisoba ficam em gramas, porque não há medida com fonte. Na busca, "sushi" e "japonesa" acham as peças, e o salmão e o atum crus da TACO ganharam "(sashimi)" no nome (`config/nomes-taco.json`). Sashimi e niguiri não estão na TBCA.
118. Linha do dia sem botões e com trilha (30/11/2026, pedido do usuário): o painel não tem mais "Segui o plano", "Algo mudou" nem "Ver o que mudou"; a pessoa só marca o que comeu nas refeições (e o lápis para ajustar). Num dia sem alterações, marcar todas as refeições do plano confirma o dia, como o antigo "Segui o plano" (vale para a calibração); desmarcar uma volta o dia a presumido; dias alterados ou pendentes não mudam de status por aí (`marcarComida`). "Algo mudou" e "Segui o plano neste dia" continuam na tela de detalhes do dia. No topo da linha do dia, uma trilha horizontal com uma casa por refeição enche conforme a pessoa marca, com a seta ▶ na última feita e "dia completo" no fim (espaço reservado para o bonequinho, mais tarde). Menos texto: o aviso do resto do dia virou uma linha (sem treino: gasto menor; meta alcançada; ou quanto falta para fechar na meta, opcional), a sugestão de cada refeição ficou curta, a margem liberada da semana virou uma linha pequena na janela Semana, o aviso do cardápio fora da meta e as pendências ficaram curtos.
119. Refeição do dia e "Montar minha opção" (30/11/2026, pedido do usuário): na linha do dia, a refeição ainda não feita mostra dois botões, "Escolher da dieta" (abre as opções do cardápio, com "Voltar") e "Inserir manualmente" (abre o mesmo editor do lápis, em branco; salvar registra a refeição com o que foi comido). Na página Dieta, cada refeição tem "Montar minha opção": a pessoa busca os alimentos e as quantidades, e o app mostra o alvo da refeição (a parte da meta do dia que cabe a ela, a mesma conta de "Ajustar o cardápio à meta", decisão 66), as calorias e os macros do que ela montou, uma barra até o alvo, o aviso de pouca proteína (abaixo de 80% da proteína do alvo, provisório) e o botão "Ajustar as quantidades ao alvo", que usa as mesmas comidas com as porções do motor (`reescalarOpcao`, em medidas caseiras). "Colocar no cardápio" põe a opção no lugar de uma das opções (ou como nova, se a refeição tiver menos de três) e salva. A conta fica no servidor (`ajudaParaOpcao`, rota `/api/dieta/ajuda-opcao`); nada é gravado antes de "Colocar no cardápio". As opções recomendadas pelo app continuam lá.
120. Treino sem dia fixo e dieta do dia pelo treino (30/11/2026, pedido do usuário; substitui a 89 e a 90, e muda a 96): os treinos não ficam mais presos a dias da semana. O cadastro pergunta só quantas vezes por semana (a atividade avulsa, o montador sem a pergunta dos dias livres e o editor da ficha, com uma frequência para a ficha toda que se reveza entre os treinos A, B...). Internamente as sessões são espalhadas pela semana só para guardar a frequência (`diasDaFrequencia`, em `engine/treino.ts`); esses dias não aparecem nem dizem qual treino fazer. O gasto previsto de cada dia é a rotina mais a média dos treinos: cada treino entra com vezes ÷ 7 do que soma acima de ficar sentado (`gastoMedioDoDia`, `engine/gasto.ts`); na semana, a soma é a mesma de antes, então a meta semanal e o déficit não mudam. Na página Hoje, "Treino de hoje" pergunta "Treinei" ou "Não treinei"; "Treinei" abre todos os treinos da pessoa para marcar o que fez (pode marcar mais de um; "Não fiz este" e "Desfazer"). Migração 15: tabela `dia_treino` com a resposta do dia (treinei ou descanso); os treinos feitos ficam nos ajustes "feito". Sem resposta, o dia conta a média; com resposta, o gasto real do dia é a rotina mais os treinos marcados (descanso: só as atividades extras). A meta do dia passa a ser a meta da semana mais a diferença entre o gasto real e o previsto do dia (nunca abaixo do piso de calorias): treino acima da média sobe a meta do dia, descanso desce; com a frequência planejada, as diferenças se anulam na semana e o déficit planejado fica igual (nenhuma recomendação vai ao vermelho). A resposta já ajusta as refeições que faltam, sem outro botão: as opções mostram as porções ajustadas, e marcar a opção registra a versão ajustada (decisão 89 substituída). O ajuste só vale sozinho quando as porções novas ficam dentro do que não gera aviso de refeição longe do plano (25%, decisão 77); mudança maior continua como sugestão, com "Comi esta versão". Responder o treino não muda o status do dia (treinar ou descansar não é desvio do plano). No celular, "Treino de hoje" fica acima da linha do dia. O texto fala em "acima/abaixo da média da semana" (ex.: quem planeja treino todo dia e caminhada 5x, e marca só um treino, fica um pouco abaixo da média). A tela de detalhar o dia usa o mesmo "Treinei / Não treinei" e lista só os treinos marcados, para ajustar duração ou troca. Resumos: o planejado é a frequência da semana; feitos são os marcados.
121. Busca de alimentos enxuta e com nomes simples (01/12/2026, pedido do usuário; substitui parte da 86): a TACO tem 591 itens, muitos fora do dia a dia (arroz tipo 2, 14 tipos de banana e laranja, cortes e peixes raros). Na busca só aparecem os 270 itens da TACO listados em `naBusca` (`config/nomes-taco.json`), com um nome simples: "Arroz branco, cozido" (tipo 1, o comum no mercado) no lugar de "Arroz, tipo 1, cozido", "Uva roxa" e "Uva verde" no lugar de Rubi e Itália, "Tangerina (mexerica, ponkan)", "Pão francês (pão de sal)". Os itens crus dizem "(antes de cozinhar)". Os mais comuns (arroz e feijão cozidos, pão francês, ovo cozido, frango grelhado, banana, laranja, maçã) entram nos básicos e aparecem primeiro. Os outros itens continuam na base, marcados `foraDaBusca`: o cardápio e os dias já registrados seguem com os mesmos números. Todo alimento do cardápio base está na lista (teste). Os itens do IBGE, da TBCA, de marca e da própria pessoa não mudam. Só muda o nome mostrado e quem aparece; os valores são os da TACO.
122. Cardio no "Treino de hoje" (01/12/2026, pedido do usuário; o limite é o mesmo do semáforo, provisório como ele): a janela tinha "+ Outro treino" e "+ Atividade extra", que pareciam a mesma coisa. Fica só "+ Outro treino", que abre os treinos da ficha que faltam, o Cardio e um link "Outra atividade" (futebol, luta, vôlei: a tela do dia, com a lista completa). O Cardio pergunta o tipo (caminhada, corrida, bicicleta, ergométrica, spinning, elíptico, remo, escada, natação, corda, HIIT, dança, trilha), a velocidade ou a intensidade e os minutos; cada opção é uma atividade do Compendium 2024 que já estava no catálogo (`cardio` em `config/catalogo.json`, sem MET novo, exceto a escada). Escada (pedido de 01/12/2026): só a máquina de escada da academia, Compendium 2024 conferido em pacompendium.com: 02065 "stair treadmill ergometer, general", 9,3 MET. O Compendium não separa a máquina por intensidade, então ela não tem a pergunta de velocidade ou intensidade. A escada comum do dia a dia ficou de fora (não é cardio de academia). O cardio entra como atividade extra e soma no gasto e no déficit do dia. A meta do dia (`metaDoDiaComCardio`, `engine/metaCalorica.ts`): para ganhar massa, sobe o gasto inteiro do cardio, para o dia continuar em superávit; para emagrecer ou definir, não muda, e o gasto só aumenta o déficit do dia, a não ser que o déficit do dia passe do limite do vermelho (25% do gasto total com TEF, `deficitMaximoFracaoGastoTotal`): aí a meta sobe só até esse limite (`metaMinimaSegura`) e as refeições que faltam se ajustam. Como treinar ou descansar, o cardio não muda o status do dia. Correção junto: um extra num dia sem "Treinei"/"Não treinei" fazia o dia perder a média dos treinos da semana; agora a média fica e o extra soma a ela (`gastoRealDoDia` em `servicos/diaADia.ts`, usado no fechamento e na meta do dia).
123. Macarrão sem molho e banana à milanesa (02/12/2026, pedido do usuário): a TACO só tem o macarrão cru e o à bolonhesa, e não tem banana empanada. Entram do IBGE (POF 2008-2009, Tabela 1, código 6503401 e 6801101, valores por 100 g da própria tabela) quatro itens: "Macarrão cozido (sem molho)" (preparação 2, nos básicos, aparece primeiro ao buscar macarrão), "Macarrão na manteiga" (11, com manteiga/óleo), "Macarrão alho e óleo" (10) e "Banana à milanesa" (6, empanado/à milanesa). Ficam em gramas, sem medida caseira, até haver uma medida com fonte.
124. Requeijão light e cream cheese (02/12/2026, pedido do usuário): a TACO só tem o requeijão cremoso comum e não tem cream cheese. Entram da TBCA (USP, `config/tbca.json`), com o código para conferir no site: "Requeijão light" (BRC0040N: 182 kcal, 13,0 g de proteína, 13,7 g de gordura e 1,6 g de carboidrato por 100 g), "Cream cheese (tradicional)" (BRC0009G: 235 kcal, 6,0 g, 22,5 g e 2,24 g) e "Cream cheese light" (BRC0035N: 195 kcal, 8,5 g, 16,0 g e 4,37 g). As três fichas são de uma marca (Danúbio), as únicas da TBCA para essas versões. Medida caseira: colher de sopa cheia de 30 g (IBGE para o requeijão; para o cream cheese, a medida da própria ficha da TBCA, porque o IBGE não tem).
125. Revisão de cru e pronto (02/12/2026, pedido do usuário): conferidos os pares cru/preparado da busca, do cardápio e das medidas caseiras. Os valores batem com a TACO, o IBGE e a TBCA, e as proporções seguem a água que o alimento ganha ou perde (arroz cru 358 → cozido 128 kcal; macarrão 371 → 158; patinho 134 → grelhado 219; frango 119 → grelhado 159). O cardápio do montador e todas as medidas caseiras (concha de feijão, colher de arroz, filé) usam o alimento pronto. Ajustes: entra da TBCA o "Grão-de-bico, cozido (em lata, escorrido)" (BRC0031T: 115 kcal, 6,2 g de proteína, 1,7 g de gordura, 21,5 g de carboidrato e 5,5 g de fibra por 100 g; colher de sopa cheia de 33 g da própria ficha), porque a busca só tinha o cru (355 kcal); entra o "Feijão carioca, cru (antes de cozinhar)" (TACO 562) para quem pesa o feijão seco; o milho verde cru passa a dizer "(na espiga, antes de cozinhar)" e o de lata "(escorrido)"; o inhame diz "cru"; tilápia, tambaqui e pirarucu crus dizem "(antes de cozinhar)". Ficam como a fonte publica, sem mudança: a tilápia grelhada sem óleo da TBCA (BRC0486E, 90 kcal) tem menos calorias que a crua (93), porque a amostra do laboratório reteve água; e a batata-doce crua da TACO (118) tem mais que a cozida (77). Nos dois casos, pesar o alimento pronto e escolher a versão pronta dá o número certo.
126. Uma meta só em todas as telas (03/12/2026, pedido do usuário): o Perfil, a Dieta e o painel mostravam números diferentes (1.747, 2.359 e 1.800 kcal) e a cor do Perfil virava vermelha sozinha. Causas e regras: (a) o Perfil avaliava a meta "a partir de hoje", e numa meta por data o déficit aperta um pouco a cada dia; agora o Perfil e a Dieta usam a meta da semana, a mesma do painel (peso tendência de segunda-feira e déficit contado da segunda, decisão 70), com os dias até a chegada contados de hoje (`previaDaSemana`); (b) na Dieta, o botão "Mudar a data para…" gravava um rascunho do cadastro que perdia o nível de definição e virava "manter o peso"; a Dieta e o "Ajustar o cardápio" passavam a usar esse rascunho. Agora o rascunho só vale durante o cadastro (depois dele é ignorado e sai ao mudar a meta), e o botão salva a meta de verdade com o mesmo nível; (c) ao salvar a meta no Perfil, a tela mostra a meta nova na hora e só oferece ajustar o cardápio se ele ficou longe; tocar no menu da página em que se está recarrega a página; (d) o texto do treino diz quantas vezes por semana a pessoa faz musculação pelos treinos cadastrados (não mais "2 a 3 vezes"); (e) quando o "Ajustar o cardápio" não consegue mudar itens digitados à mão, a tela avisa em vez de deixar o botão sem explicação; (f) a barra de progresso diz quando anda (peso tendência ou cintura), mostra uma marca de onde a pessoa estaria pelo prazo e explica que ela conta desde o começo da meta atual e que 0% nas primeiras 1 a 2 semanas é normal. O Perfil ganhou um resumo (calorias, proteína, chegada) e os detalhes da meta ficam recolhidos.
127. Linguiça calabresa (03/12/2026, pedido do usuário): a TACO só tem linguiça de porco e de frango. Entram da TBCA (USP, `config/tbca.json`), com o código para conferir no site: "Linguiça calabresa, frita" (BRC0898F: 325 kcal, 14,9 g de proteína, 26,6 g de gordura e 3,3 g de carboidrato por 100 g; pedaço médio de 40 g), "Linguiça calabresa acebolada (refogada)" (BRC0897F: 294 kcal, 14,7 g, 23,7 g e 4,1 g; porção média de 110 g) e "Linguiça calabresa, assada ou grelhada (sem óleo)" (BRC0899F: 280 kcal, 14,9 g, 21,9 g e 3,3 g; em gramas). As medidas caseiras são as da própria ficha da TBCA, porque o IBGE não tem.
128. Geleias (03/12/2026, pedido do usuário): a TACO só tem a geleia de mocotó (que passa a aparecer na busca, TACO 502) e a marmelada. Entram da TBCA (USP, `config/tbca.json`), com o código para conferir no site: geleia de fruta, média dos sabores (BRC0016K, 265 kcal por 100 g), de morango (BRC0021K, 249), de uva (BRC0022K, 253), de goiaba (BRC0019K, 258), de laranja (BRC0020K, 272), de abacaxi (BRC0017K, 275), de framboesa (BRC0018K, 283) e sem açúcar, média dos sabores (BRC0058N, 116). As de sabor são de uma marca (Ritter), as únicas da TBCA por sabor. Medida caseira: colher de sopa rasa de 22 g, da própria ficha da TBCA (o IBGE não tem), a quantidade comum para passar no pão.
129. Torta de limão (05/12/2026, pedido do usuário): a TACO não tem, e o IBGE só tem "Torta doce" de qualquer sabor, com os números de uma torta cremosa de chocolate (120 kcal por 100 g, bem abaixo de uma torta de limão). Entra da TBCA (USP) o item BRC0087K "Torta de limão" (farinha de trigo, ovo, amido de milho, margarina, suco de limão e açúcar): 364 kcal, 5,05 g de proteína, 15,7 g de gordura, 50,8 g de carboidrato e 0,76 g de fibra por 100 g, com a medida da própria ficha: fatia média de 50 g. A torta mousse de limão da Sadia (BRC0035K) ficou de fora por ser de marca. No mesmo dia entrou a torta de maracujá, da TBCA (BRC0078K "Torta, sabor maracujá, Brasil"): 204 kcal, 5,18 g de proteína, 5,89 g de gordura, 32,1 g de carboidrato e 1,08 g de fibra por 100 g, fatia média de 50 g (medida da ficha); a mousse de maracujá da Sadia (BRC0036K) ficou de fora pelo mesmo motivo.
130. Revisão de dezembro (08/12/2026, pedido do usuário): (a) o déficit da semana nunca passa do maior déficit que não é vermelho (ritmo, piso e 25% do gasto); se a meta pede mais, ou a data dela chegou sem o peso, o app segue no limite seguro, mostra a data possível e pede uma data nova, e a escolha da semana passada espera por isso; o semáforo continua mostrando a meta como foi definida; (b) corrigir um dia antigo usa a meta que valia nele; (c) cada dia que passa guarda o cardápio que valia, e refeição tirada do plano é desligada, não apagada; (d) "Segui o plano" mantém "Treinei", "Não treinei" e os treinos marcados (muda a decisão 41) e apaga refeições, trocas de treino e atividades extras; (e) voltar uma refeição ao plano deixa o dia presumido, não confirmado; (f) projeção de chegada além de 10 anos conta como peso parado; (g) no celular, só uma cópia do app mexe no banco por vez e lê o que a outra gravou, uma gravação que falha é tentada de novo na próxima ação, e o app fica guardado para abrir sem internet desde a primeira visita.
131. Rabanada e sopa de feijão (09/12/2026, pedido do usuário): a TACO não tem nenhuma das duas. A rabanada vem do IBGE (POF 2008-2009, Tabela 1, código 6907401, preparação 99): 293 kcal, 4,7 g de proteína, 16,6 g de gordura, 31,3 g de carboidrato e 0,5 g de fibra por 100 g, em gramas (sem medida caseira com fonte). A sopa de feijão vem da TBCA (USP), que tem várias; entram as duas mais comuns: "Sopa de feijão" (BRC0127T, feijão preto com caldo de vegetais, óleo, cebola, alho e salsinha: 62 kcal, 3,76 g de proteína, 1,41 g de gordura, 12,0 g de carboidrato e 6,88 g de fibra por 100 g) e "Sopa de feijão com macarrão" (BRC0129T, com caldo de carne: 65 kcal, 3,47 g, 1,18 g, 12,5 g e 4,91 g). As duas com a medida da própria ficha: concha cheia de 130 g. No mesmo dia, o brioche do IBGE (código 8003902, já na seleção) passou a se chamar "Pão brioche", porque a busca por "pão brioche" não o encontrava; os números não mudam (366,84 kcal por 100 g).
132. Entradas recusadas no motor (11/12/2026, revisão de código antes de virar skill): (a) sexo diferente de "masculino" ou "feminino" (por exemplo "male", "M" ou "Masculino") passa a ser recusado com erro, em vez de cair no cálculo feminino sem aviso (basal, piso do semáforo, água, gordura e cintura de risco); (b) o peso tendência só valida os pesos que entram na média de 7 dias, então um registro inválido antigo não quebra a conta de hoje. Nenhum número muda.
133. Fonte do texto (11/12/2026, pedido do usuário): o texto comum passa a usar a Inter (Google Fonts, licença SIL OFL), a mesma das imagens da skill; os números e títulos seguem na Press Start 2P (decisão 91). Sem internet, o texto cai na Segoe UI do sistema, como antes.
134. Tela de boas-vindas (11/12/2026, pedido do usuário): a primeira tela, antes do cadastro, segue o estilo da capa da skill: à esquerda, um título grande ("Sua dieta e seu treino, calculados, não chutados."), o que o lockin faz e o botão; à direita, as 7 etapas do cadastro como um menu de RPG, com a seta na etapa atual e ✓ nas que já foram. Quem já começou vê "Bem-vindo de volta" e "Onde você parou". A tela não mostra números de exemplo: a pessoa ainda não tem plano.
135. Boas-vindas mais limpa (11/12/2026, pedido do usuário, muda a 134): uma coluna só, sem janela, ícones nem fonte de pixel. Fica: "Bem-vindo ao lockin", o título "Sua dieta e seu treino, calculados." (Inter, peso 600), uma frase, uma barra fina com as 7 etapas (a atual em amarelo; quem volta vê "Etapa X de 7"), o botão "Começar" ou "Continuar" e "Seus dados ficam só neste aparelho". Saíram a lista de quatro itens e o menu das etapas com descrição.
