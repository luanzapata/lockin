// Utilidades das telas: falar com o servidor, montar HTML com segurança e formatar números e datas.
// Nada aqui calcula regras do app: os números vêm prontos do servidor (motor).

/** Pede dados ao servidor; devolve o JSON ou lança um erro com a mensagem em português. */
export async function api(caminho, opcoes = {}) {
  // No celular (decisão 106), o motor roda aqui mesmo, sem servidor: as mesmas operações, os mesmos dados de volta.
  if (globalThis.lockinPronto) return (await globalThis.lockinPronto).chamar(caminho, opcoes);
  let r;
  try {
    r = await fetch(`/api/${caminho}`, {
      method: opcoes.body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body),
    });
  } catch {
    throw new Error("Não foi possível falar com o app. A janela do lockin está aberta?");
  }
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(corpo.erro ?? "Algo deu errado.");
    e.codigo = corpo.codigo;
    e.detalhes = corpo.detalhes ?? {};
    throw e;
  }
  return corpo;
}

/** Trecho de HTML já seguro (não é escapado de novo quando entra em outro trecho). */
class Bruto {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

function escapar(v) {
  if (v instanceof Bruto) return v.s;
  if (Array.isArray(v)) return v.map(escapar).join("");
  if (v === null || v === undefined || v === false) return "";
  return String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Monta HTML escapando os valores, para nenhum texto digitado virar código na página. */
export function html(partes, ...valores) {
  return new Bruto(partes.reduce((acc, parte, i) => acc + parte + (i < valores.length ? escapar(valores[i]) : ""), ""));
}

export const nf = (n, casas = 0) =>
  Number(n).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** "2027-06-01" → "01/06/2027" */
export const dataBr = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

export const DIAS_SEMANA = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
export const DIAS_CURTOS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const NOME_TIPO = { util: "dia útil", folga: "dia de folga" };

/** Primeira letra maiúscula. */
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Textos do semáforo (SPEC 5). */
export const SEMAFORO = {
  verde: { titulo: "Verde", texto: "Meta tranquila e sustentável." },
  amarelo: { titulo: "Amarelo", texto: "Meta agressiva, exige disciplina." },
  vermelho: { titulo: "Vermelho", texto: "Risco de perda de massa muscular e de prejuízo à saúde." },
};

export const MOTIVOS_SEMAFORO = {
  ritmo_agressivo: "o ritmo de perda está na faixa agressiva",
  ritmo_acima_do_limite: "o ritmo de perda passa do limite seguro por semana",
  abaixo_do_piso: "a meta de calorias fica abaixo do mínimo seguro por dia",
  deficit_acima_do_limite: "o déficit passa de 25% do seu gasto total",
  data_passou: "a data da meta já passou e o peso ainda não chegou",
  alvo_sobrepeso: "o peso de chegada fica na faixa de sobrepeso da OMS (IMC 25 ou mais)",
  alvo_obesidade: "o peso de chegada passa para a obesidade pela OMS (IMC 30 ou mais)",
};

/** Ganhar massa (decisão 111): o semáforo olha o peso de chegada, não um ritmo de perda. */
export const SEMAFORO_GANHO = {
  verde: { titulo: "Verde", texto: "Peso de chegada dentro da faixa saudável, num ritmo recomendado." },
  amarelo: { titulo: "Amarelo", texto: "Dá para seguir: com musculação, parte do peso a mais é músculo. Acompanhe a cintura." },
  vermelho: { titulo: "Vermelho", texto: "Peso de chegada alto demais para a sua altura." },
};

/** Decisão 126: depois de "Ajustar o cardápio", quando parte dele foi digitada à mão e não pôde mudar sozinha. */
export const AVISO_CARDAPIO_LONGE = "Parte do cardápio foi digitada à mão e não muda sozinha: ajuste essas porções na página Dieta.";

/**
 * Decisão 130: a meta pede mais do que é seguro, ou a data dela passou. As calorias ficam no limite seguro e a pessoa
 * escolhe uma data nova.
 */
export function textoLimite(l, metaKcal) {
  const falta = `Faltam ${nf(l.kgQueFaltam, 1)} kg.`;
  const motivo = l.motivo === "data_passou"
    ? `A data da sua meta (${dataBr(l.dataEscolhida)}) já chegou. ${falta}`
    : l.dataEscolhida
      ? `Chegar até ${dataBr(l.dataEscolhida)} pediria comer menos do que é seguro. ${falta}`
      : `O ritmo escolhido pede comer menos do que é seguro. ${falta}`;
  return `${motivo} O app manteve ${nf(metaKcal)} kcal por dia, dentro do limite seguro${l.dataPossivel ? `; assim, a chegada fica por volta de ${dataBr(l.dataPossivel)}` : ""}.`;
}

/** Mostra uma mensagem de erro (ou limpa, se `erro` for vazio) dentro de `alvo`. */
export function mostrarErro(alvo, erro) {
  if (!alvo) return;
  alvo.hidden = !erro;
  alvo.textContent = erro ? (erro.message ?? String(erro)) : "";
}

/** Lê um campo numérico; vazio vira null. Aceita vírgula como separador decimal. */
export function numero(valor) {
  const t = String(valor ?? "").trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

/** Atrasa a chamada até o usuário parar de digitar. */
export function aoParar(fn, ms = 350) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
