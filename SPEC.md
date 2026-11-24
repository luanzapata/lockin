# Lock IN — Especificação do projeto

Versão 0.7 · 24 de novembro de 2026 · Rascunho para validação

Lock IN é um aplicativo de uso pessoal (com potencial de abrir para outras pessoas no futuro) para controlar treinos e dieta com precisão. Ele calcula gasto calórico e déficit, mostra o quanto o usuário está perto ou longe da meta e entrega resumos diários, semanais e mensais.

Este arquivo é a fonte de verdade do projeto. Substitui a versão 0.1 do documento criado na conversa.

**Mudanças da v0.4:** a v1 passa a rodar localmente no computador, sem custo de hospedagem; nuvem, celular e Telegram ficam para depois da validação. Stack definida (seção 11). Novas decisões fechadas sobre treino, intensidade, semana, semáforo e deslizes (seção 11).

**Mudanças da v0.5:** o app deve funcionar sem depender de um profissional. Os parâmetros de segurança usam referências gerais conservadoras; a revisão por nutricionista passa a ser opcional. Detalhes técnicos de cálculo seguem o padrão recomendado (o usuário delegou essas decisões). Novas decisões fechadas 13 a 16.

**Mudanças da v0.6:** além de acompanhar o plano que o usuário já tem, o app passa a oferecer **montar a dieta e o treino junto com o usuário** (fase 6, depois do uso real). A base nutricional é a TACO, já na fase 4. Novas decisões fechadas 27 a 44 e novos itens em aberto 9 a 11.

**Mudanças da v0.7:** a pedido do usuário, o **montador de dieta** entra já na fase 4, no cadastro, antes do uso real: perguntas simples (quantas refeições, estilo, alergias, o que não come) e opções prontas para cada refeição (decisão 45). O montador de treino segue o mesmo modelo e vem em seguida.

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

### 3.2 Meta

- Peso-alvo.
- O usuário escolhe **definir por data** (quero chegar a X kg até o dia Y) **ou por ritmo** (quero perder Z% do peso por semana). O semáforo de segurança aparece em tempo real enquanto ele ajusta.
- **Validação:** se o peso-alvo resultar em IMC abaixo de 18,5, o app bloqueia antes de gerar qualquer plano (decisão 17).
- **No cadastro**, a etapa da meta mostra uma prévia; a meta é salva na revisão final, depois da rotina e dos treinos, quando o semáforo completo está disponível (decisão 32).
- **Futuro (em aberto, item 9):** ajudar a definir o objetivo a partir de uma foto ou descrição do corpo desejado.

### 3.3 Rotina fora do treino: orçamento de 24 horas

O usuário distribui as 24 horas de um dia típico nas categorias abaixo. O app valida que a soma fecha em 24 h e mostra quanto falta distribuir. Existem **dois perfis de dia: dia útil e dia de folga**, cada um com seu orçamento, e o usuário escolhe quais dias da semana usam cada perfil.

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

Perguntas complementares: profissão e o que ela exige fisicamente (para sugerir uma distribuição inicial que o usuário ajusta), deslocamento (meio e tempo), turnos ou rotina irregular, horas de sono e, opcionalmente, passos por dia (apenas como conferência).

### 3.4 Rotina de treino planejada

Para cada treino: atividade (da tabela do Apêndice A), dias da semana, duração e intensidade. Pode haver mais de um treino no mesmo dia. Opcionalmente, o grupo muscular treinado.

- **Intensidade:** o usuário informa um esforço de 1 a 10. O app agrupa em leve (1 a 3), moderada (4 a 6) e vigorosa (7 a 10), limites em configuração. Quando a atividade tem variantes por esforço, o app usa a variante correspondente. Se não existir variante para o nível informado (por exemplo, esforço leve em HIIT, que só tem moderado e vigoroso), o app mostra as variantes existentes e **o usuário escolhe**. Atividades com um único valor usam sempre esse valor. Quando velocidade ou carga definem o MET (corrida, bicicleta ergométrica), elas mandam, e o esforço serve de conferência.
- **Grupo muscular:** é informação extra (equilíbrio da semana, volume por grupo, descanso). **Não entra na fórmula de calorias**, porque a tabela de MET não distingue grupo muscular.

**As atividades de cada usuário são escolhidas dentro do app, nesta etapa do cadastro**, logo depois dos dados do corpo (3.1) e da meta (3.2). A tabela do Apêndice A é apenas o **catálogo** de onde o usuário escolhe; nenhuma atividade pessoal fica escrita neste arquivo.

**Atividade fora do catálogo:** se o usuário pratica algo que não está na lista (por exemplo padel, beach tennis, CrossFit, treino funcional, jiu-jítsu), o app deixa escolher uma **atividade aproximada** do catálogo e marca o treino como "estimativa menos precisa". O app também registra o pedido da atividade que faltou, para o catálogo ser ampliado depois (com código e MET da fonte, nunca com valor inventado).

Essa rotina forma o **plano**. O que o usuário registra no dia a dia forma o **realizado**.

**Duas formas de preencher (decisão 27):** o usuário insere o treino que já faz ou, a partir da fase 6, pede que o app **monte o treino com ele** (ver 3.8).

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

Unidade (kg ou lb), fuso horário (define quando o dia fecha) e idioma.

### 3.8 Montar junto com o usuário (fase 6)

Os montadores são opcionais: a opção "já tenho minha dieta / meu treino" continua sempre disponível. Toda proposta é editável e passa pelas mesmas conferências do plano informado (meta calórica, pisos, treino que cabe na rotina).

**Montador de dieta (decisão 29):**

- O usuário responde quatro perguntas: quantas refeições faz por dia (3, 4 ou 5), como come (de tudo, vegetariano ou vegano), alergias ou intolerâncias e o que não come ou não gosta (decisão 45).
- O app propõe **3 opções para cada refeição**, com alimentos da TACO e quantidades que somam a meta calórica do motor, sem nunca ficar abaixo do piso calórico. As opções de uma refeição são equivalentes em calorias: no dia a dia o usuário come qualquer uma, e o plano conta a maior delas.
- Metas de macronutrientes (por exemplo, proteína por kg de peso) só entram com fonte publicada, em `config/`.
- O usuário troca alimentos e ajusta quantidades; o app recalcula o total na hora.

**Montador de treino (decisão 30):**

- O usuário informa objetivo, nível de experiência, dias por semana na academia, tempo por sessão, equipamento disponível e divisão preferida (ou deixa o app sugerir).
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
- **Saldo do dia** = déficit realizado − D (positivo: adiantou; negativo: atrasou).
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

**Em aberto**

1. Ampliar o catálogo de atividades quando surgirem pedidos de atividades que faltam (lacunas listadas no Apêndice A), sempre com código e MET de fonte confiável.
2. Limite do aumento de déficit aceito na redistribuição (provisório: +150 kcal/dia).
3. Piso calórico e demais parâmetros de segurança, a validar com um nutricionista.
4. Janela da média móvel do peso (provisório: 7 dias) e regras de calibração (mínimo de dados, limite de ajuste por ciclo).
5. Proteção de dados (LGPD): armazenamento, consentimento e exclusão, antes de abrir a outros usuários.
6. ~~Base nutricional~~: resolvido pela decisão 28 (TACO; alimento fora dela entra à mão).
7. Hospedagem na nuvem e formato para celular, depois da validação local (preferência por opções gratuitas).
8. Divergência entre o ritmo real do peso e o previsto que gera aviso (6.2): definir durante o uso real, junto com a calibração.
9. Definir o objetivo por foto ou descrição do corpo desejado. A IA só ajudaria a descrever e classificar o objetivo (por exemplo, perder gordura, ganhar massa, definir); o peso-alvo continua escolhido pelo usuário e validado pelo motor, porque a IA não gera números. Cuidar da precisão e do efeito na imagem corporal (seção 12).
10. Objetivos além de emagrecer (ganho de massa com superávit, recomposição corporal): o motor hoje trata só déficit. Necessário para os montadores serem assertivos com esses objetivos; regras e limites só com fonte.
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
6. **Montar junto com o usuário:** montador de treino (seção 3.8) e objetivos além de emagrecer (item em aberto 10). O montador de dieta já entrou na fase 4 (decisão 45).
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
