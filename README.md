# lockin

App pessoal para acompanhar treino e dieta. Ele calcula o gasto calórico do dia, mostra o déficit ou superávit em relação à meta e projeta quando a pessoa chega ao objetivo, com ajustes quando o plano sai do trilho.

**Teste no navegador, no computador ou no celular:** https://lockin-1d2.pages.dev

<p align="center">
  <img src="docs/imagens/hoje.png" alt="Painel do dia: refeições marcadas e barras de calorias, proteína, gordura, carboidrato e água" width="68%">
  &nbsp;
  <img src="docs/imagens/celular.png" alt="O mesmo painel no celular" width="24%">
</p>

> As imagens usam uma conta de teste com dados fictícios.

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
- **Metas de hoje:** barras de calorias, proteína, gordura, carboidrato e água que enchem conforme as refeições são marcadas.

<p align="center">
  <img src="docs/imagens/dieta.png" alt="Gasto do dia, meta de calorias com semáforo verde e cardápio com opções por refeição" width="49%">
  <img src="docs/imagens/treino.png" alt="Ficha de treino montada pelo app" width="49%">
</p>

## No celular

O app também funciona no celular, direto no navegador, sem instalar nada da loja e sem servidor:

- **O mesmo motor roda no aparelho.** As regras e os cálculos são as mesmas funções em TypeScript da versão do computador, empacotadas para o navegador.
- **Os dados ficam só no celular.** O banco SQLite roda no navegador (sql.js, SQLite compilado para WebAssembly) e é guardado no próprio aparelho (IndexedDB). Nada é enviado para fora.
- **Backup:** dá para exportar e importar uma cópia dos dados.
- **Tela inicial:** pode ser adicionado à tela inicial como um app (manifesto web e service worker).
- **Hospedagem gratuita** no Cloudflare Pages, que só entrega os arquivos do app.

Endereço: https://lockin-1d2.pages.dev. O plano e as decisões estão em [docs/plano-celular.md](docs/plano-celular.md).

## Princípios de projeto

- **Cálculo sem IA.** Os números vêm de funções determinísticas, com fonte indicada. A IA, se usada no futuro, só vai interpretar texto ou foto e explicar decisões que o motor já tomou.
- **Motor puro.** A pasta `engine/` não depende de banco, tela nem rede. É testável isoladamente.
- **Parâmetros fora do código.** Limites, pisos e constantes ficam em `config/`, cada um com a fonte e o status (por exemplo, "provisório").
- **Regras com teste.** Cada regra da especificação tem pelo menos um teste, incluindo testes de propriedade (com `fast-check`) que garantem que nenhuma recomendação automática chega ao vermelho.
- **Custo zero.** Roda no computador ou no navegador do celular, sem servidor pago. Os dados ficam num banco SQLite no próprio aparelho.

## Tecnologia

- **Node.js 26**, rodando TypeScript direto (sem etapa de compilação).
- **SQLite embutido** (`node:sqlite`), com migrações versionadas.
- **Servidor HTTP próprio** (`node:http`), só em `127.0.0.1`.
- **Interface** em HTML, CSS e JavaScript puro, sem framework.
- **Celular:** o mesmo código empacotado com esbuild, SQLite no navegador com sql.js (WebAssembly), dados no IndexedDB e hospedagem no Cloudflare Pages.
- **Testes:** Vitest e fast-check. Checagem de tipos com TypeScript.

Dependências de desenvolvimento: `typescript`, `vitest`, `fast-check`, `@types/node`, `esbuild`, `sql.js` e `@types/sql.js` (as duas últimas só para a versão do celular).

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `engine/` | Motor de cálculo (funções puras) |
| `servicos/` | Regras que ligam o motor ao banco e às telas |
| `db/` | Banco SQLite, migrações e leitura/gravação por assunto |
| `servidor/` | Servidor local e inicialização |
| `web/` | Telas (HTML, CSS e JS puro) |
| `celular/` | Versão do celular: o motor no navegador, o banco no aparelho e o backup |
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
npm run celular   # monta a versão do celular em dist-celular/ (precisa das tabelas de alimentos)
npm run celular:servir  # serve dist-celular/ em http://localhost:4395 para testar
```

### Dados de alimentos (opcional)

Os dados pessoais ficam em `dados/`, que não vai para o git. As tabelas de alimentos não estão no repositório. Para usar a busca completa de alimentos:

- **TACO** (Tabela Brasileira de Composição de Alimentos, NEPA/Unicamp): coloque a planilha oficial em `dados/taco-original/` e rode `npm run taco`.
- **POF/IBGE** (pratos prontos, tabela da Pesquisa de Orçamentos Familiares): coloque o texto da tabela em `dados/pof-original/` e rode `npm run pof`.

Sem essas tabelas, o app continua funcionando; só a busca de alimentos fica limitada.

## Status

Projeto em uso pelo autor e por alguns amigos desde novembro de 2026, ainda em fase de calibração: comparando o peso real com o previsto pelo app. A versão do celular está publicada. Partes previstas na especificação, como a análise de foto por IA, ainda não estão prontas.

Ideias e decisões de projeto estão documentadas em [SPEC.md](SPEC.md).

## Licença

Ainda não definida. Até lá, todos os direitos são reservados ao autor.
