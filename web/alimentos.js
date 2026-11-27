// Componentes de alimentos usados no cadastro e no dia a dia: busca na TACO e calorias da porção.
// A tela não calcula calorias: pede ao servidor (motor).
import { aoParar, api, html, nf } from "./ui.js";

let instalada = null;

/** A tabela TACO está instalada neste computador? (consulta uma vez) */
export async function tacoInstalada() {
  if (instalada === null) instalada = await api("alimentos?q=").then((r) => r.instalada).catch(() => false);
  return instalada;
}

/** Calorias de `gramas` de um alimento da TACO, calculadas no servidor. Devolve "" se não der. */
export async function kcalDaPorcao(tacoId, gramas) {
  if (!(gramas > 0)) return "";
  try {
    return (await api("alimentos/porcao", { body: { id: tacoId, quantidade: gramas } })).kcal;
  } catch {
    return "";
  }
}

/** Calorias e macros de `gramas` de um alimento da TACO, calculados no servidor. Devolve null se não der. */
export async function porcaoDaTaco(tacoId, gramas) {
  if (!(gramas > 0)) return null;
  try {
    const r = await api("alimentos/porcao", { body: { id: tacoId, quantidade: gramas } });
    return { kcal: r.kcal, macros: r.macros };
  } catch {
    return null;
  }
}

let contador = 0;

/**
 * Liga a lista de sugestões da TACO a um campo de texto. Funciona com mouse e teclado
 * (setas, Enter e Esc). `aoEscolher(alimento)` recebe o alimento escolhido.
 */
export function ligarBuscaTaco(inp, aoEscolher) {
  const celula = inp.parentElement;
  celula.classList.add("com-busca");
  const lista = document.createElement("ul");
  lista.className = "sugestoes-busca";
  lista.setAttribute("role", "listbox");
  lista.id = `busca-${++contador}`;
  lista.hidden = true;
  celula.append(lista);
  inp.setAttribute("role", "combobox");
  inp.setAttribute("aria-autocomplete", "list");
  inp.setAttribute("aria-expanded", "false");
  inp.setAttribute("aria-controls", lista.id);
  inp.setAttribute("autocomplete", "off");
  let opcoes = [];
  let ativa = -1;

  const fechar = () => {
    lista.hidden = true;
    inp.setAttribute("aria-expanded", "false");
    inp.removeAttribute("aria-activedescendant");
    ativa = -1;
  };
  const marcar = (i) => {
    ativa = i;
    lista.querySelectorAll("li").forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
    if (i >= 0) inp.setAttribute("aria-activedescendant", `${lista.id}-${i}`);
  };
  const escolher = (a) => {
    fechar();
    aoEscolher(a);
  };
  const buscar = aoParar(async () => {
    const termo = inp.value.trim();
    if (termo.length < 2) return fechar();
    const r = await api(`alimentos?q=${encodeURIComponent(termo)}`).catch(() => ({ alimentos: [] }));
    if (inp.value.trim() !== termo) return; // o usuário continuou digitando
    opcoes = r.alimentos;
    lista.innerHTML = opcoes.length
      ? html`${opcoes.map((a, i) => html`<li role="option" id="${lista.id}-${i}" data-i="${i}">
          <span>${a.nome}</span><small>${nf(a.kcal)} kcal / 100 g${a.proprio ? " · seu" : /^IBGE/.test(a.categoria ?? "") ? " · IBGE" : ""}</small></li>`)}`
      : html`<li class="vazia">Nada na TACO com esse nome. Digite as calorias à mão.</li>`;
    lista.querySelectorAll("li[data-i]").forEach((li) =>
      li.addEventListener("mousedown", (ev) => {
        ev.preventDefault(); // não deixa o campo perder o foco antes de escolher
        escolher(opcoes[Number(li.dataset.i)]);
      }),
    );
    lista.hidden = false;
    inp.setAttribute("aria-expanded", "true");
    marcar(-1);
  }, 200);

  inp.addEventListener("input", buscar);
  inp.addEventListener("blur", () => setTimeout(fechar, 100));
  inp.addEventListener("keydown", (ev) => {
    if (lista.hidden || opcoes.length === 0) return;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      marcar((ativa + (ev.key === "ArrowDown" ? 1 : -1) + opcoes.length) % opcoes.length);
    } else if (ev.key === "Enter" && ativa >= 0) {
      ev.preventDefault();
      escolher(opcoes[ativa]);
    } else if (ev.key === "Escape") {
      fechar();
    }
  });
}
