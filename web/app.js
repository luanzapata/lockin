// lockin: casca das telas. Cada tela é uma "rota" depois do # no endereço (ex.: #/cadastro/meta).
// As telas não calculam nada: pedem os números ao servidor (/api/...), que usa o motor.
import { telaCadastro, telaPlano } from "./cadastro.js";
import { telaDia, telaPainel } from "./dia.js";
import { telaPerfil } from "./perfil.js";
import { telaResumos } from "./resumos.js";
import { api, html } from "./ui.js";

const conteudo = document.getElementById("conteudo");
let estado = null;

const irPara = (rota) => {
  const novo = `#${rota}`;
  if (location.hash === novo) mostrar();
  else location.hash = novo;
};

const telas = {
  "/": () => {
    if (!estado.cadastroConcluido) {
      telaBoasVindas();
      return;
    }
    return telaPainel(conteudo, irPara);
  },
  "/dia": (data) => telaDia(conteudo, data, irPara),
  "/cadastro": (resto) => telaCadastro(conteudo, resto, irPara),
  "/resumos": (resto) => telaResumos(conteudo, resto),
  // Decisão 61: depois do cadastro, a dieta e o treino ficam nas suas próprias páginas, para ver e mudar.
  "/dieta": () => telaPlano(conteudo, "alimentacao"),
  "/treino": () => telaPlano(conteudo, "treinos"),
  // Decisões 68 e 69: dados da pessoa e mudar a meta depois do cadastro.
  "/perfil": () => telaPerfil(conteudo),
  // Decisão 82: mudar a rotina depois do cadastro (a partir do Perfil).
  "/rotina": () => telaPlano(conteudo, "rotina"),
};

// Decisões 134 e 135: a primeira tela, limpa. Uma coluna só: título, uma frase, a barra das 7 etapas do cadastro
// (com a etapa atual, para quem volta) e o botão. Sem números de exemplo: a pessoa ainda não tem plano.
const ETAPAS_CADASTRO = [
  ["corpo", "Corpo"], ["triagem", "Saúde"], ["meta", "Meta"], ["rotina", "Rotina"],
  ["treinos", "Treinos"], ["alimentacao", "Alimentação"], ["revisao", "Revisão"],
];

function telaBoasVindas() {
  const atual = Math.max(ETAPAS_CADASTRO.findIndex(([c]) => c === estado.etapaCadastro), 0);
  const comecou = atual > 0;
  const barra = ETAPAS_CADASTRO.map((_, i) => html`<span class="${i < atual ? "feito" : i === atual ? "atual" : ""}"></span>`);
  conteudo.innerHTML = html`
    <section class="boas-vindas">
      <p class="bv-chamada">${comecou ? "Bem-vindo de volta" : "Bem-vindo ao lockin"}</p>
      <h1 class="bv-titulo">Sua dieta e seu treino, <em>calculados</em>.</h1>
      <p class="bv-sub">Responda algumas perguntas e o lockin monta sua meta de calorias, seu cardápio e seu treino.</p>
      <div class="bv-barra" aria-hidden="true">${barra}</div>
      <p class="bv-etapa">${comecou
        ? `Etapa ${atual + 1} de ${ETAPAS_CADASTRO.length}: ${ETAPAS_CADASTRO[atual][1]}`
        : `${ETAPAS_CADASTRO.length} etapas curtas · o progresso fica salvo`}</p>
      <a class="botao bv-botao" href="#/cadastro">${comecou ? "Continuar" : "Começar"}</a>
      <p class="bv-rodape">Seus dados ficam só neste aparelho.</p>
    </section>`;
}

/** "#/cadastro/meta" → { rota: "/cadastro", resto: "meta" } */
function rotaAtual() {
  const caminho = location.hash.replace(/^#/, "") || "/";
  const [, base = "", resto = ""] = caminho.match(/^(\/[^/]*)\/?(.*)$/) ?? [];
  return base in telas ? { rota: base, resto } : { rota: "/", resto: "" };
}

function marcarMenu(rota) {
  for (const a of document.querySelectorAll(".menu a")) {
    const travado = !estado?.cadastroConcluido && a.dataset.rota !== "/";
    if (travado) a.setAttribute("aria-disabled", "true");
    else a.removeAttribute("aria-disabled");
    if (a.dataset.rota === rota) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

async function mostrar() {
  try {
    estado = await api("estado");
    let { rota, resto } = rotaAtual();
    if (!estado.cadastroConcluido && rota !== "/" && rota !== "/cadastro") rota = "/";
    if (rota === "/dia" && !resto) rota = "/";
    if (estado.cadastroConcluido && rota === "/cadastro") rota = "/";
    marcarMenu(rota === "/cadastro" || rota === "/dia" ? "/" : rota === "/rotina" ? "/perfil" : rota);
    await telas[rota](resto);
    window.scrollTo({ top: 0 });
  } catch (e) {
    conteudo.innerHTML = html`<section class="cartao erro"><h2>Algo deu errado</h2><p>${e.message}</p></section>`;
  }
}

window.addEventListener("hashchange", mostrar);
// Tocar no menu na página em que já se está recarrega a página com os números de agora (decisão 126).
document.querySelector(".menu")?.addEventListener("click", (ev) => {
  const a = ev.target.closest("a[href]");
  if (a && a.getAttribute("href") === (location.hash || "#/")) mostrar();
});
mostrar();

// App instalável e aberto sem internet (decisão 105). Só onde o navegador permite (https ou o próprio PC).
if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
