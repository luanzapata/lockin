# lockin no celular dos amigos e, depois, na App Store

Plano da fase 7 (SPEC §13), escrito em 29/11/2026 (decisão 105). Caminho escolhido pelo usuário: **dados no celular** (decisão 106). Regras que valem: custo zero até a App Store,
nada de VPS, o motor continua o mesmo e nada é publicado sem a sua aprovação.

## Como é hoje

O app roda só no seu PC: uma "janela preta" (servidor) guarda os dados em `dados/lockin.sqlite` e o navegador
mostra as telas. O celular não alcança esse servidor, e um amigo não tem o seu PC.

## Caminho recomendado: os dados ficam no celular de cada pessoa

O motor e as regras são funções puras em TypeScript. Elas rodam no navegador do celular do mesmo jeito que rodam
no PC. A ideia é levar tudo para dentro do celular:

```
Hoje:      celular/navegador  →  servidor no seu PC  →  SQLite no seu PC
Proposta:  celular  →  o mesmo motor, rodando no próprio celular  →  SQLite no próprio celular
```

- Os arquivos do app ficam num site estático gratuito (Cloudflare Pages ou GitHub Pages). Eles só entregam as
  telas: não guardam dado de ninguém.
- O amigo abre o link no celular e toca em "Adicionar à Tela de Início". O lockin vira um ícone, abre em tela
  cheia e funciona sem internet.
- Cada pessoa tem o próprio banco, dentro do próprio celular. Não há conta, senha nem servidor. **Custo zero.**
- Privacidade e LGPD ficam bem mais simples: o app não recebe dado de saúde de ninguém. Ainda vale ter um aviso de
  privacidade curto e manter o "não substitui orientação profissional" e a triagem.

O que muda para quem usa:

| Ponto | Como fica |
|---|---|
| Backup | Os dados ficam só no celular. Por isso entra "Exportar meus dados" (um arquivo) e "Importar". |
| Trocar de celular | Exporta no velho e importa no novo. |
| Usar no PC e no celular ao mesmo tempo | Não sincroniza (precisaria de nuvem, opção B abaixo). |
| iPhone | O Safari pode apagar dados de sites pouco usados, mas **não** apaga os de apps adicionados à Tela de Início. Por isso a instalação é obrigatória no iPhone. |

### Opção B, para comparar: nuvem com contas

Login, sincronização entre aparelhos e backup automático (por exemplo, Supabase no plano gratuito). Custa mais
trabalho e responsabilidade: reescrever a parte do banco para a internet, guardar dados de saúde de outras pessoas
(dado sensível pela LGPD) e lidar com limites do plano gratuito (projetos parados podem ser pausados). Faz mais
sentido depois, quando houver muitos usuários.

## Passos (caminho recomendado)

1. **App instalável (PWA)** — feito em 29/11: manifesto, ícones, service worker (abre sem internet) e as
   etiquetas do iPhone. No PC não muda nada.
2. **Motor no navegador** — feito em 29/11: `npm run celular` monta `dist-celular/` com as telas de `web/`, o motor
   empacotado (`motor.js`, esbuild) e o SQLite em WebAssembly (sql.js). O `node:sqlite` vira um adaptador com a
   mesma interface (`celular/sqlite.ts`) e as operações são as mesmas do PC (`servidor/rotas.ts`). O banco fica no
   celular (IndexedDB) e é salvo depois de cada mudança. Testado no navegador em tamanho de celular, sem servidor.
3. **Tabelas de alimentos** — feito: TACO e IBGE vão junto, em `dist-celular/dados/`.
4. **Fotos, backup e começar do zero** — feito: fotos guardadas no aparelho (o service worker as entrega),
   "Exportar meus dados" e "Importar um arquivo" no Perfil (só no celular), e "Começar do zero" sem a cópia em pasta.

   Para testar no PC: `npm run celular` e depois `npm run celular:servir` (abre em http://localhost:4395).
5. **Publicar o site** — feito em 29/11 no Cloudflare Pages (gratuito), projeto `lockin`:
   **https://lockin-1d2.pages.dev**. Para publicar uma versão nova (só com a sua aprovação):
   `npm run celular` e depois `npx wrangler@4.162.0 pages deploy dist-celular --project-name lockin --branch main`.
6. **Teste com 2 ou 3 amigos** por algumas semanas, com o aviso de que o app está em teste.
7. **App Store** (só se quiser seguir): o mesmo app vira um app de iPhone com o Capacitor, que embrulha estes
   arquivos num app nativo. Aqui **deixa de ser gratuito e precisa de um Mac**:
   - Apple Developer Program: cerca de US$ 99 por ano (confirmar o preço na hora). Inclui o TestFlight, para os
     amigos testarem antes da loja.
   - Gerar o app de iPhone exige o Xcode, que só roda no macOS (um Mac emprestado ou um serviço de compilação na
     nuvem).
   - A revisão da Apple olha com cuidado apps de saúde: o app precisa deixar claro que faz estimativas e não
     substitui profissional, e ter uma política de privacidade.
   - Android (Google Play) é parecido, com taxa única de cerca de US$ 25.

## Decisões que são suas

1. Dados no celular de cada pessoa (recomendado, gratuito) ou nuvem com contas?
2. Onde publicar o site: Cloudflare Pages (recomendado; repositório pode continuar privado) ou GitHub Pages?
3. App Store: quer seguir até lá, sabendo da taxa anual e da necessidade de um Mac?
