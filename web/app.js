// lockin: casca das telas. Cada tela é uma "rota" depois do # no endereço (ex.: #/cadastro/meta).
// As telas não calculam nada: pedem os números ao servidor (/api/...), que usa o motor.
import { telaCadastro, telaPlano } from "./cadastro.js";
import { telaDia, telaPainel } from "./dia.js";
import { telaPerfil } from "./perfil.js";
import { telaResumos } from "./resumos.js";
import { api, html } from "./ui.js";
import { icone } from "./pixel.js";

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

// Decisão 134: a primeira tela, no estilo da capa da skill. À esquerda, o que o lockin faz; à direita, as etapas
// do cadastro como um menu de RPG, com a etapa atual marcada pela seta. Sem números de exemplo: a pessoa ainda não
// tem plano, e a tela não inventa um.
const ETAPAS_CADASTRO = [
  ["corpo", "Corpo", "peso, altura e idade", "balanca"],
  ["triagem", "Saúde", "perguntas rápidas de segurança", "bandeira"],
  ["meta", "Meta", "emagrecer, definir ou ganhar massa", "bandeira"],
  ["rotina", "Rotina", "sono, trabalho e deslocamento", "calendario"],
  ["treinos", "Treinos", "o que você faz na semana", "haltere"],
  ["alimentacao", "Alimentação", "o lockin monta a dieta, ou você usa a sua", "prato"],
  ["revisao", "Revisão", "confere tudo antes de salvar", "moeda"],
];

function telaBoasVindas() {
  const atual = Math.max(ETAPAS_CADASTRO.findIndex(([c]) => c === estado.etapaCadastro), 0);
  const comecou = atual > 0;
  const passos = ETAPAS_CADASTRO.map(([, nome, descricao, desenho], i) => {
    const marca = i < atual ? "feito" : i === atual ? "atual" : "";
    return html`<li class="${marca}">
      <span class="bv-seta" aria-hidden="true">${i < atual ? "✓" : i === atual ? "▶" : ""}</span>
      ${icone(desenho, 18)}
      <span><strong>${nome}</strong><small>${descricao}</small></span>
    </li>`;
  });
  conteudo.innerHTML = html`
    <section class="boas-vindas">
      <div class="bv-texto">
        <p class="bv-chamada">${comecou ? "Bem-vindo de volta" : "Bem-vindo ao lockin"}</p>
        <h1 class="bv-titulo">Sua dieta e seu treino, <em>calculados</em>, não chutados.</h1>
        <p class="bv-sub">O lockin calcula quanto você gasta por dia, quanto comer para chegar à sua meta e se o
        ritmo é seguro. Depois, monta junto com você o cardápio e o treino.</p>
        <ul class="bv-lista">
          <li>Antes de qualquer número, umas perguntas de saúde para ver se um plano é seguro para você</li>
          <li>Comida brasileira em medidas de casa: colher, concha, fatia</li>
          <li>Treino montado pelas regras do ACSM, do jeito que cabe na sua semana</li>
          <li>Seus dados ficam só neste aparelho</li>
        </ul>
        <a class="botao bv-botao" href="#/cadastro">${comecou ? "Continuar o cadastro" : "Começar o cadastro"}</a>
      </div>
      <aside class="cartao bv-etapas">
        <h2>${comecou ? "Onde você parou" : "Como vai ser"}</h2>
        <ol>${passos}</ol>
        <p class="suave">O progresso fica salvo: dá para parar e continuar depois.</p>
      </aside>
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
