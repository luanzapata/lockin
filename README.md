# lockin

App pessoal para acompanhar treino e dieta. Ele calcula o gasto calórico do dia, mostra o déficit ou superávit em relação à meta e projeta quando a pessoa chega ao objetivo, com ajustes quando o plano sai do trilho.

> **Aviso:** o lockin não substitui orientação de médico, nutricionista ou profissional de educação física. Ele organiza números e hábitos; as decisões de saúde são de quem usa, com acompanhamento profissional quando necessário.

## O que ele faz

- **Cadastro em etapas:** corpo, saúde, objetivo, rotina, treinos, alimentação e revisão. Antes de gerar qualquer plano, o app faz uma triagem de segurança (menores de 18 anos, gravidez, amamentação e condições que exijam acompanhamento não recebem plano de déficit).
- **Gasto e meta:** taxa basal (fórmula de Mifflin-St Jeor), gasto do dia pelo orçamento de 24 horas, meta calórica semanal e déficit por data ou por ritmo.
- **Semáforo:** indica se a meta está em faixa segura. Nenhuma recomendação automática leva a pessoa a uma faixa vermelha; uma meta vermelha não é salva.
- **Peso e projeção:** peso pela média móvel de 7 dias, ritmo real dos últimos 14 dias e projeção da data de chegada.
- **Dia a dia:** marcar o que foi feito, trocar refeições e treinos, registrar peso e cintura, e fechar o dia. Dias passados se fecham sozinhos.
- **Dieta e treino montados por regras:** um montador de dieta divide a meta entre as refeições usando a tabela TACO e medidas caseiras do IBGE. Um montador de treino escolhe a divisão, espaça os treinos com 48 horas de intervalo e define séries e repetições pelas diretrizes do ACSM. Também dá para montar a própria ficha.
- **Cargas e progressão:** registro de carga por série e sugestões de progressão.
- **Resumos:** diário, semanal e mensal, com gráfico de peso.

## Princípios de projeto

- **Cálculo sem IA.** Os números vêm de funções determinísticas, com fonte indicada. A IA, se usada no futuro, só vai interpretar texto ou foto e explicar decisões que o motor já tomou.
- **Motor puro.** A pasta `engine/` não depende de banco, tela nem rede. É testável isoladamente.
- **Parâmetros fora do código.** Limites, pisos e constantes ficam em `config/`, cada um com a fonte e o status (por exemplo, "provisório").
- **Regras com teste.** Cada regra da especificação tem pelo menos um teste, incluindo testes de propriedade (com `fast-check`) que garantem que nenhuma recomendação automática chega ao vermelho.
- **Custo zero.** Roda no computador, sem servidor pago. Os dados ficam num banco SQLite local.

## Tecnologia

- **Node.js 26**, rodando TypeScript direto (sem etapa de compilação).
- **SQLite embutido** (`node:sqlite`), com migrações versionadas.
- **Servidor HTTP próprio** (`node:http`), só em `127.0.0.1`.
- **Interface** em JavaScript puro, sem framework.
- **Testes:** Vitest e fast-check. Checagem de tipos com TypeScript.

Dependências de desenvolvimento: `typescript`, `vitest`, `fast-check`, `@types/node`.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `engine/` | Motor de cálculo (funções puras) |
| `servicos/` | Regras que ligam o motor ao banco e às telas |
| `db/` | Banco SQLite, migrações e leitura/gravação por assunto |
| `servidor/` | Servidor local e inicialização |
| `web/` | Telas (HTML, CSS e JS puro) |
| `config/` | Parâmetros, catálogo de atividades, cardápio base, regras de treino |
| `scripts/` | Conversão das tabelas TACO e IBGE e criação de atalho |
| `SPEC.md` | Especificação completa e decisões de projeto (fonte da verdade) |

## Como rodar

Requisito: [Node.js](https://nodejs.org) (versão 26 ou superior).

```powershell
git clone https://github.com/luanzapata/lockin.git
cd lockin
npm install
npm start
```

O `npm start` liga o servidor local e abre o navegador em `http://localhost:4321`.

### Outros comandos

```powershell
npm test          # roda todos os testes
npm run typecheck # checa os tipos
npm run atalho    # cria um atalho "lockin" na área de trabalho (Windows)
```

### Dados de alimentos (opcional)

Os dados pessoais ficam em `dados/`, que não vai para o git. As tabelas de alimentos não estão no repositório. Para usar a busca completa de alimentos:

- **TACO** (Tabela Brasileira de Composição de Alimentos, NEPA/Unicamp): coloque a planilha oficial em `dados/taco-original/` e rode `npm run taco`.
- **POF/IBGE** (pratos prontos, tabela da Pesquisa de Orçamentos Familiares): coloque o texto da tabela em `dados/pof-original/` e rode `npm run pof`.

Sem essas tabelas, o app continua funcionando; só a busca de alimentos fica limitada.

## Status

Projeto em uso pelo autor desde novembro de 2026, ainda em fase de calibração. Partes previstas na especificação, como a versão para celular e a análise de foto por IA, ainda não estão prontas.

Ideias e decisões de projeto estão documentadas em [SPEC.md](SPEC.md).

## Licença

Ainda não definida. Até lá, todos os direitos são reservados ao autor.
