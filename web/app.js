// Lock IN: casca das telas. Cada tela é uma "rota" depois do # no endereço (ex.: #/cadastro/meta).
// As telas não calculam nada: pedem os números ao servidor (/api/...), que usa o motor.
import { telaCadastro } from "./cadastro.js";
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
      const comecou = estado.etapaCadastro !== "corpo";
      conteudo.innerHTML = html`
        <section class="cartao">
          <h1>Bem-vindo ao Lock IN</h1>
          <p>O Lock IN calcula quanto você gasta por dia, quanto precisa comer para chegar à sua meta
          e se o ritmo é seguro. Para isso, primeiro ele precisa conhecer você.</p>
          <p class="suave">O cadastro tem etapas curtas: corpo, saúde, meta, rotina, treinos, alimentação
          e preferências. O progresso fica salvo, então dá para parar e continuar depois.</p>
          <a class="botao" href="#/cadastro">${comecou ? "Continuar o cadastro" : "Começar o cadastro"}</a>
        </section>`;
      return;
    }
    conteudo.innerHTML = html`
      <section class="cartao">
        <h1>Painel</h1>
        <p>Cadastro concluído e meta salva.</p>
        <p class="suave">O painel do dia a dia (segui o plano, algo mudou, registrar peso) é o próximo passo da construção.</p>
      </section>`;
  },
  "/cadastro": (resto) => telaCadastro(conteudo, resto, irPara),
  "/resumos": () => (conteudo.innerHTML = html`<section class="cartao"><h1>Resumos</h1><p class="suave">Em construção.</p></section>`),
  "/ajustes": () => (conteudo.innerHTML = html`<section class="cartao"><h1>Ajustes</h1><p class="suave">Em construção.</p></section>`),
};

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
    if (estado.cadastroConcluido && rota === "/cadastro") rota = "/";
    marcarMenu(rota === "/cadastro" ? "/" : rota);
    await telas[rota](resto);
    window.scrollTo({ top: 0 });
  } catch (e) {
    conteudo.innerHTML = html`<section class="cartao erro"><h2>Algo deu errado</h2><p>${e.message}</p></section>`;
  }
}

window.addEventListener("hashchange", mostrar);
mostrar();
