// Lock IN: casca das telas. Cada tela é uma "rota" depois do # no endereço (ex.: #/resumos).
// As telas não calculam nada: pedem os números ao servidor (/api/...), que usa o motor.

const conteudo = document.getElementById("conteudo");

/** Pede dados ao servidor; devolve o JSON ou lança um erro com a mensagem em português. */
export async function api(caminho, opcoes = {}) {
  const r = await fetch(`/api/${caminho}`, {
    headers: { "Content-Type": "application/json" },
    ...opcoes,
    body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body),
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo.erro ?? "Não foi possível falar com o app. A janela do Lock IN está aberta?");
  return corpo;
}

/** Monta HTML escapando os valores, para nenhum texto digitado virar código na página. */
export function html(partes, ...valores) {
  const escapar = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  return partes.reduce((acc, parte, i) => acc + parte + (i < valores.length ? escapar(valores[i]) : ""), "");
}

let estado = null;

const telas = {
  "/": () => {
    if (!estado.cadastroConcluido) {
      return html`
        <section class="cartao">
          <h1>Bem-vindo ao Lock IN</h1>
          <p>O Lock IN calcula quanto você gasta por dia, quanto precisa comer para chegar à sua meta
          e se o ritmo é seguro. Para isso, primeiro ele precisa conhecer você.</p>
          <p class="suave">O cadastro tem etapas curtas: corpo, triagem de saúde, meta, rotina, treinos,
          alimentação e preferências. O progresso fica salvo.</p>
          <button class="botao" disabled>Começar o cadastro</button>
          <p class="suave"><small>O cadastro chega no próximo passo da construção.</small></p>
        </section>`;
    }
    return html`<section class="cartao"><h1>Painel</h1><p class="suave">Em construção.</p></section>`;
  },
  "/resumos": () => html`<section class="cartao"><h1>Resumos</h1><p class="suave">Em construção.</p></section>`,
  "/ajustes": () => html`<section class="cartao"><h1>Ajustes</h1><p class="suave">Em construção.</p></section>`,
};

function rotaAtual() {
  const r = location.hash.replace(/^#/, "") || "/";
  return r in telas ? r : "/";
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
    const rota = estado.cadastroConcluido ? rotaAtual() : "/";
    marcarMenu(rota);
    conteudo.innerHTML = telas[rota]();
  } catch (e) {
    conteudo.innerHTML = html`<section class="cartao erro"><h2>Algo deu errado</h2><p>${e.message}</p></section>`;
  }
}

window.addEventListener("hashchange", mostrar);
mostrar();
