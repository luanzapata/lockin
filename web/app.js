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
      const comecou = estado.etapaCadastro !== "corpo";
      conteudo.innerHTML = html`
        <section class="cartao">
          <h1>Bem-vindo ao lockin</h1>
          <p>O lockin calcula quanto você gasta por dia, quanto precisa comer para chegar à sua meta
          e se o ritmo é seguro. Para isso, primeiro ele precisa conhecer você.</p>
          <p class="suave">O cadastro tem etapas curtas: corpo, saúde, objetivo, rotina, treinos, alimentação
          e revisão. O progresso fica salvo, então dá para parar e continuar depois.</p>
          <a class="botao" href="#/cadastro">${comecou ? "Continuar o cadastro" : "Começar o cadastro"}</a>
        </section>`;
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
