// Dia a dia (SPEC 6): painel, check-in, "algo mudou", detalhar o dia e registrar peso.
// A tela só mostra e envia: o servidor (motor) calcula gasto, ingestão, saldo e projeção.
import { kcalDaPorcao, ligarBuscaTaco, tacoInstalada } from "./alimentos.js";
import { aoParar, api, AVISO_CARDAPIO_LONGE, cap, dataBr, DIAS_SEMANA, html, mostrarErro, nf, NOME_TIPO, numero, SEMAFORO, textoLimite } from "./ui.js";
import { icone } from "./pixel.js";

const STATUS = {
  confirmado: { rotulo: "Confirmado", classe: "ok" },
  alterado: { rotulo: "Alterado", classe: "ok" },
  pendente: { rotulo: "Falta detalhar", classe: "atencao" },
  presumido: { rotulo: "Presumido", classe: "" },
};

const diaSemana = (iso) => DIAS_SEMANA[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7];
const nomeDoDia = (iso, hoje) => (iso === hoje ? "Hoje" : `${diaSemana(iso)}, ${dataBr(iso).slice(0, 5)}`);

/**
 * Resultado do dia em palavras (decisão 79): "déficit de 402 kcal" quando comeu menos do que gastou,
 * "superávit de 120 kcal" quando comeu mais. O número vem do servidor.
 */
function textoDeficit(v) {
  if (v === null || v === undefined) return "—";
  const r = Math.round(v);
  if (r === 0) return "nem déficit nem superávit";
  return r > 0 ? `déficit de ${nf(r)} kcal` : `superávit de ${nf(-r)} kcal`;
}

async function enviando(alvo, botao, fn) {
  const caixa = alvo.querySelector(".aviso.erro");
  mostrarErro(caixa, null);
  if (botao) botao.disabled = true;
  try {
    await fn();
  } catch (e) {
    const c = alvo.querySelector(".aviso.erro");
    mostrarErro(c, e);
    c?.scrollIntoView({ block: "nearest" });
  } finally {
    if (botao) botao.disabled = false;
  }
}

const erroBox = html`<p class="aviso erro" role="alert" hidden></p>`;

// =====================================================================
// Painel
// =====================================================================

/** Mensagem de confirmação mostrada uma vez no próximo desenho do painel (ex.: cardápio ajustado). */
let avisoPainel = null;
/** Confirmação da escolha da semana passada (bloco E), mostrada uma vez no lugar do cartão. */
let avisoSemana = null;

export async function telaPainel(alvo, irPara) {
  const p = await api("painel");
  const h = p.hojeDia;
  const s = SEMAFORO[p.semaforo.cor];
  const proj = p.projecao;
  const ritmo = p.ritmoReal;

  const avisos = p.avisos.map((a) => {
    switch (a.tipo) {
      case "detalhar":
        return html`<li><span>${nomeDoDia(a.data, p.hoje)}: falta detalhar (até ${dataBr(a.prazo).slice(0, 5)}).</span>
          <a class="botao pequeno" href="#/dia/${a.data}">Detalhar</a></li>`;
      case "sem_detalhes":
        return html`<li><span>${nomeDoDia(a.data, p.hoje)}: sem detalhes, fora da conta.</span>
          <a class="botao secundario pequeno" href="#/dia/${a.data}">Detalhar</a></li>`;
      case "confirmar_ingestao":
        return html`<li><span>${nomeDoDia(a.data, p.hoje)}: comeu muito pouco?</span>
          <a class="botao pequeno" href="#/dia/${a.data}">Conferir</a></li>`;
      case "presumidos_seguidos":
        return html`<li><span>${a.quantidade} dias sem registro. Confira na janela Semana.</span></li>`;
      default:
        return "";
    }
  });

  // Objetivos de manter o peso (decisão 47): sem data de chegada nem projeção.
  const manter = p.meta.modo === "manter";
  const pr = p.proteina;
  // Decisão 60: painel com menu lateral; números do dia no topo, a linha do dia e, ao lado, progresso, semana e peso.
  alvo.innerHTML = html`
    <header class="cabeca-dia">
      <div>
        <p class="sobre">${cap(NOME_TIPO[h.tipo])}${h.respostaTreino === "treinei" ? " · treinou" : h.respostaTreino === "descanso" ? " · descanso" : ""}</p>
        <h1>${diaSemana(p.hoje)}, ${dataExtenso(p.hoje)}</h1>
      </div>
      <span class="etiqueta ${STATUS[h.status].classe}">${h.status === "presumido" ? "Ainda não registrado" : STATUS[h.status].rotulo}</span>
    </header>

    ${avisos.length ? html`<section class="cartao avisos"><h2>Pendências</h2><ul class="itens">${avisos}</ul></section>` : ""}
    ${p.meta.limite ? html`<div class="aviso atencao aviso-acao" role="status"><span>${textoLimite(p.meta.limite, p.metaCalorica)}</span>
      <a class="botao pequeno" href="#/dieta">Escolher nova data</a></div>` : ""}
    ${avisoSemana ? html`<p class="aviso info" role="status">${avisoSemana}</p>` : ""}
    ${p.semanaPassada ? cartaoSemanaPassada(p.semanaPassada) : ""}

    <div class="grade-painel">
      <section class="cartao linha-dia" id="hoje">
        <div class="topo-cartao">
          <h2>${icone("prato")}Linha do dia</h2>
        </div>
        ${erroBox}
        ${avisoPainel ? html`<p class="aviso info" role="status">${avisoPainel}</p>` : ""}
        <div id="proteina"></div>
      </section>

      <div class="coluna-painel">
        <section class="cartao" id="macros">${macrosHtml(pr, pr?.metaDoDia ?? p.metaCalorica, p.agua)}</section>

        <section class="cartao cartao-treino" id="treinoHoje"></section>

        <section class="cartao">
          <div class="topo-cartao"><h2>${icone("calendario")}Semana</h2>${p.deficitSemana ? html`<span class="suave">${textoDeficit(p.deficitSemana.feito)}</span>` : ""}</div>
          <div class="semana-bolinhas">
            ${[...p.dias].reverse().map((d) => html`
              <a href="#/dia/${d.data}" class="bolinha ${d.data === p.hoje ? "hoje" : ""} ${d.status}" title="${nomeDoDia(d.data, p.hoje)}: ${STATUS[d.status].rotulo}">
                <span aria-hidden="true"></span><small>${diaSemana(d.data).slice(0, 3)}</small>
              </a>`)}
          </div>
          ${p.margemDaSemana > 0 ? html`<p class="suave pequeno-texto" title="Até esse tanto a mais nesta semana não conta como deslize.">Margem da semana: +${nf(p.margemDaSemana)} kcal</p>` : ""}
        </section>

        <section class="cartao">
          <div class="topo-cartao"><h2>${icone("balanca")}Peso</h2>${p.peso.tendencia ? html`<span class="peso-atual">${nf(p.peso.tendencia.kg, 1)} kg</span>` : ""}</div>
          ${graficoPeso(p.pesosRecentes)}
          <form id="formPeso" class="linha" novalidate>
            <label class="campo">Peso de hoje (kg)
              <input type="number" name="kg" inputmode="decimal" min="1" step="0.1" value="${p.peso.registradoHoje ? p.peso.ultimoRegistro.kg : ""}" required>
            </label>
            <button class="botao secundario" type="submit">${p.peso.registradoHoje ? "Atualizar" : "Registrar"}</button>
          </form>
          <p class="aviso erro" role="alert" hidden id="erroPeso"></p>
        </section>
      </div>
    </div>`;

  // ----- escolha da semana passada (bloco E, decisão 81) -----
  avisoSemana = null;
  const cartaoSemana = alvo.querySelector("#semanaPassada");
  if (cartaoSemana) ligarSemanaPassada(cartaoSemana, p.semanaPassada, (texto) => {
    avisoSemana = texto;
    irPara("/");
  });

  // ----- linha do dia (decisão 118: sem "Segui o plano"/"Algo mudou"; marcar as refeições já confirma o dia) -----
  avisoPainel = null;
  // As barras de "Metas de hoje" acompanham o que foi marcado (comida e água) sem recarregar a página.
  let ultimo = p.proteina;
  const ctxLinha = { metaKcal: p.metaCalorica, medidas: p.medidas, recarregar: () => irPara("/"), foraDaMeta: h.cardapioForaDaMeta, planoKcal: h.planoKcal, agua: p.agua };
  const redesenharMetas = () => {
    alvo.querySelector("#macros").innerHTML = macrosHtml(ultimo, ultimo?.metaDoDia ?? p.metaCalorica, ctxLinha.agua);
    ligarGarrafa(alvo.querySelector("#macros"), (agua) => {
      ctxLinha.agua = agua;
      redesenharMetas();
      desenharProteina(alvo.querySelector("#proteina"), ultimo, aoMudar, ctxLinha);
    });
  };
  const aoMudar = (novo) => {
    if (novo) ultimo = novo;
    redesenharMetas();
  };
  desenharProteina(alvo.querySelector("#proteina"), p.proteina, aoMudar, ctxLinha);
  redesenharMetas();

  // ----- treino de hoje (decisão 120): a resposta já ajusta a meta do dia e as refeições que faltam -----
  cartaoTreino(alvo.querySelector("#treinoHoje"), {
    data: p.hoje, resposta: h.respostaTreino, treinos: h.treinos, cardios: h.cardios, tiposCardio: h.tiposCardio, cardio: p.proteina?.restoDoDia?.cardio,
  }, (proteina) => {
    desenharProteina(alvo.querySelector("#proteina"), proteina, aoMudar, ctxLinha);
    aoMudar(proteina);
  });

  // ----- peso -----
  const fp = alvo.querySelector("#formPeso");
  fp.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const erro = alvo.querySelector("#erroPeso");
    mostrarErro(erro, null);
    api("peso", { body: { kg: numero(fp.kg.value) } })
      .then(() => irPara("/"))
      .catch((e) => mostrarErro(erro, e));
  });
}

/** Resultado do fechamento de um dia, incluindo o "tem certeza?" da ingestão baixa (SPEC 6.2). */
function resultadoHtml(r, data) {
  if (r.tipo === "requer_confirmacao") {
    return html`<div class="aviso atencao">
      <strong>Tem certeza?</strong>
      <p>A ingestão registrada (${nf(r.ingestao)} kcal) ficou abaixo da metade do seu metabolismo basal (${nf(r.limite)} kcal).
      Se foi isso mesmo (jejum, dia de doença), confirme. Se faltou registrar alguma refeição, corrija.</p>
      <div class="acoes esquerda">
        <button class="botao" type="button" data-confirmar="${data}">Sim, foi isso</button>
        <a class="botao secundario" href="#/dia/${data}">Corrigir</a>
      </div></div>`;
  }
  if (r.tipo === "pendente") return html`<p class="aviso info">Anotado. Falta detalhar o que mudou.</p>`;
  return html`<div class="aviso info">
    <strong>Dia salvo.</strong>
    <p>Comeu ${nf(r.ingestao)} kcal; gasto estimado de ${nf(r.gastoReal)} kcal antes da digestão. Resultado: ${textoDeficit(r.deficitFeito)} (planejado: ${textoDeficit(r.deficitPlanejado)}).
    ${r.limitadoAZero ? "Como o dia foi presumido (sem registro), o déficit acima do planejado não conta." : ""}</p></div>`;
}

function ligarConfirmacao(caixa, data, depois) {
  caixa.querySelector("[data-confirmar]")?.addEventListener("click", (ev) =>
    enviando(caixa, ev.currentTarget, async () => {
      const r = await api("dia/confirmar-ingestao", { body: { data } });
      caixa.innerHTML = resultadoHtml(r, data);
      setTimeout(depois, 1200);
    }),
  );
}

// =====================================================================
// Detalhar um dia
// =====================================================================

export async function telaDia(alvo, data, irPara) {
  const [d, catalogo, comTaco] = await Promise.all([api(`dia?data=${encodeURIComponent(data)}`), api("catalogo"), tacoInstalada()]);
  const vazio = () => ({ alimento: "", quantidade: "", unidade: "g", kcal: "", tacoId: null, medida: null, fonte: null });
  const medidas = d.medidas ?? {};
  // Decisão 80: com medida caseira (fatia, peça, unidade), a quantidade é em medidas e as gramas saem dela.
  const gramasDe = (it) => (it.medida ? numero(it.quantidade) * it.medida.gramas : numero(it.quantidade));
  const unidadeDe = (it) => (it.medida ? (numero(it.quantidade) > 1 ? it.medida.plural : it.medida.singular) : "g");
  // Itens já salvos voltam como estavam: os da tabela (ou os seus alimentos) continuam ligados a ela, para a proteína
  // e os macros não se perderem ao salvar o dia de novo; os digitados à mão voltam como texto, com as calorias gravadas.
  const fonteDoId = (id) => (id < 0 ? "seu" : id > 100000 ? "IBGE" : "TACO");
  const deRegistro = (i) => {
    if (i.tacoId && i.quantidade > 0) {
      const m = medidas[String(i.tacoId)] ?? null;
      const qtd = m ? Math.round((i.quantidade / m.gramas) * 100) / 100 : i.quantidade;
      return {
        alimento: i.alimento, quantidade: qtd, unidade: m ? (qtd > 1 ? m.plural : m.singular) : "g", kcal: i.kcal,
        tacoId: i.tacoId, medida: m, fonte: fonteDoId(i.tacoId),
      };
    }
    return { alimento: i.alimento, quantidade: i.quantidade ?? "", unidade: i.unidade ?? "", kcal: i.kcal, tacoId: null, medida: null, fonte: null };
  };

  // ----- estado da comida -----
  const refeicoes = d.plano.map((pr) => {
    const reg = d.refeicoes.find((r) => r.substituiPlanoRefeicaoId === pr.id);
    return {
      plano: pr,
      modo: !reg ? "plano" : reg.itens.length === 0 ? "pulei" : "troquei",
      itens: reg && reg.itens.length ? reg.itens.map(deRegistro) : [vazio()],
    };
  });
  const extras = d.refeicoes.filter((r) => r.substituiPlanoRefeicaoId === null).map((r) => ({ nome: r.nome, itens: r.itens.map(deRegistro) }));

  // ----- estado dos treinos -----
  const treinos = d.treinosPlanejados.map((t) => {
    const a = d.ajustes.find((x) => x.treinoPlanejadoId === t.id);
    if (!a) return { planejado: t, modo: "feito", minutos: t.minutos };
    if (a.tipo === "feito") return { planejado: t, modo: a.minutos ? "duracao" : "feito", minutos: a.minutos ?? t.minutos };
    if (a.tipo === "nao_feito") return { planejado: t, modo: "nao_feito", minutos: t.minutos };
    return { planejado: t, modo: "trocado", minutos: t.minutos, troca: { codigo: a.codigo, nome: a.nome, minutos: a.minutos, esforco: a.esforco ?? 5 } };
  });
  const treinosExtras = d.ajustes.filter((a) => a.tipo === "extra").map((a) => ({ codigo: a.codigo, nome: a.nome, minutos: a.minutos, esforco: a.esforco ?? 5 }));
  let estimativa = d.estimativa;

  const itensHtml = (itens, chave) => html`
    <table class="tabela alimentos">
      <thead><tr><th>Alimento</th><th>Qtd.</th><th>Unidade</th><th>kcal</th><th></th></tr></thead>
      <tbody>${itens.map((i, ii) => html`
        <tr class="${i.tacoId ? "da-taco" : ""}">
          <td><input type="text" data-k="${chave}" data-i="${ii}" data-c="alimento" value="${i.alimento}" placeholder="ex.: pizza, sushi, arroz" aria-label="Alimento">
            ${i.tacoId ? html`<span class="etiqueta ok" title="Calorias da tabela ${i.fonte ?? "TACO"}">${i.fonte ?? "TACO"}</span>` : ""}</td>
          <td><input type="number" min="0" step="${i.medida ? i.medida.passo : "any"}" inputmode="decimal" data-k="${chave}" data-i="${ii}" data-c="quantidade" value="${i.quantidade}" aria-label="Quantidade"></td>
          <td><input type="text" data-k="${chave}" data-i="${ii}" data-c="unidade" value="${i.unidade}" aria-label="Unidade" ${i.tacoId ? "readonly" : ""}></td>
          <td><input type="number" min="0" step="any" inputmode="decimal" data-k="${chave}" data-i="${ii}" data-c="kcal" value="${i.kcal}" aria-label="Calorias" ${i.tacoId ? "readonly" : ""}></td>
          <td><button type="button" class="link" data-remover-item="${chave}:${ii}" aria-label="Remover alimento">✕</button></td>
        </tr>`)}</tbody>
    </table>
    <button type="button" class="link" data-novo-item="${chave}">+ alimento</button>`;

  const listaDe = (chave) => (chave.startsWith("r") ? refeicoes[Number(chave.slice(1))].itens : extras[Number(chave.slice(1))].itens);

  const atividadeHtml = (a, chave) => html`
    <div class="grade atividade" data-ativ="${chave}">
      <label class="campo">Atividade
        <select data-a="grupo">
          <option value="">${a.nome ? `Atual: ${a.nome}` : "Escolha…"}</option>
          ${catalogo.grupos.map((g) => html`<option value="${g.grupo}">${g.grupo}</option>`)}
        </select>
      </label>
      <label class="campo">Esforço: <strong data-a="esforcoValor">${a.esforco}</strong> de 10
        <input type="range" min="1" max="10" step="1" value="${a.esforco}" data-a="esforco">
      </label>
      <label class="campo">Minutos
        <input type="number" min="1" step="5" inputmode="numeric" value="${a.minutos ?? ""}" data-a="minutos">
      </label>
      <div class="variante" data-a="variante"></div>
    </div>`;

  const desenhar = () => {
    alvo.innerHTML = html`
      <section class="cartao">
        <a href="#/" class="link voltar">← Painel</a>
        <div class="topo-cartao">
          <h1>${nomeDoDia(d.data, d.hoje)} <span class="suave">· ${dataBr(d.data)} · ${NOME_TIPO[d.tipo]}</span></h1>
          <span class="etiqueta ${STATUS[d.status].classe}">${d.semDetalhes ? "Sem detalhes" : STATUS[d.status].rotulo}</span>
        </div>
        <p class="suave">Registre só o que fugiu do plano. O resto continua valendo como planejado.</p>
        ${d.status === "pendente" && !d.semDetalhes ? html`<p class="aviso atencao">Falta detalhar o que mudou (prazo até o fim de ${dataBr(d.prazoDetalhamento)}).</p>` : ""}
        ${d.fechamento ? html`<p class="suave">Situação atual: comeu ${nf(d.fechamento.ingestao)} kcal · ${textoDeficit(d.fechamento.deficitFeito)} (planejado: ${textoDeficit(d.fechamento.deficitPlanejado)}).</p>` : ""}
        ${d.proteina ? html`<div class="macros proteina-dia">${barraMeta("Proteína do dia", "frango", d.proteina.consumidaG, d.proteina.metaG, "g")}</div>
          <p class="suave dica">Meta de proteína deste dia. Conta as refeições do plano que você marcou como comidas e as que registrou fora dele.</p>` : ""}

        <h2>Comida</h2>
        ${comTaco ? html`<p class="suave dica">Ao trocar uma refeição, digite o alimento e escolha na lista (TACO e pratos prontos do IBGE, como pizza e sushi), ou informe as calorias à mão.</p>` : ""}
        ${refeicoes.map((r, ri) => html`
          <div class="refeicao">
            <div class="refeicao-topo">
              <strong>${r.plano.nome}</strong> <span class="suave">· plano: ${nf(r.plano.kcal)} kcal</span>
              <select data-modo-refeicao="${ri}" aria-label="O que aconteceu em ${r.plano.nome}">
                <option value="plano" ${r.modo === "plano" ? "selected" : ""}>Comi como no plano</option>
                <option value="troquei" ${r.modo === "troquei" ? "selected" : ""}>Comi outra coisa</option>
                <option value="pulei" ${r.modo === "pulei" ? "selected" : ""}>Pulei</option>
              </select>
            </div>
            ${r.modo === "troquei" ? itensHtml(r.itens, `r${ri}`) : ""}
          </div>`)}
        ${extras.map((x, xi) => html`
          <div class="refeicao">
            <div class="refeicao-topo">
              <input type="text" class="nome-refeicao" data-extra-nome="${xi}" value="${x.nome}" aria-label="Nome da refeição extra" maxlength="40">
              <button type="button" class="link" data-remover-extra="${xi}">Remover</button>
            </div>
            ${itensHtml(x.itens, `x${xi}`)}
          </div>`)}
        <button type="button" class="botao secundario pequeno" id="novaExtra">+ refeição extra</button>

        <h2>Treino</h2>
        <div class="cartao-treino" id="treinoDoDia"></div>
        ${treinos.length ? html`<p class="suave">Ajuste a duração ou a troca do que você marcou:</p>` : ""}
        ${treinos.map((t, ti) => html`
          <div class="refeicao">
            <div class="refeicao-topo">
              <strong>${t.planejado.nome}</strong> <span class="suave">· ${t.planejado.minutos} min</span>
              <select data-modo-treino="${ti}" aria-label="O que aconteceu com ${t.planejado.nome}">
                <option value="feito" ${t.modo === "feito" ? "selected" : ""}>Fiz como planejado</option>
                <option value="duracao" ${t.modo === "duracao" ? "selected" : ""}>Fiz, com outra duração</option>
                <option value="nao_feito" ${t.modo === "nao_feito" ? "selected" : ""}>Não fiz</option>
                <option value="trocado" ${t.modo === "trocado" ? "selected" : ""}>Troquei por outra atividade</option>
              </select>
            </div>
            ${t.modo === "duracao" ? html`<label class="campo curto">Minutos feitos
              <input type="number" min="1" step="5" inputmode="numeric" value="${t.minutos}" data-minutos-treino="${ti}"></label>` : ""}
            ${t.modo === "trocado" ? atividadeHtml(t.troca ?? (t.troca = { codigo: null, nome: null, minutos: t.planejado.minutos, esforco: 5 }), `t${ti}`) : ""}
          </div>`)}
        ${treinosExtras.map((x, xi) => html`
          <div class="refeicao">
            <div class="refeicao-topo"><strong>Treino extra</strong><button type="button" class="link" data-remover-treino-extra="${xi}">Remover</button></div>
            ${atividadeHtml(x, `e${xi}`)}
          </div>`)}
        <button type="button" class="botao secundario pequeno" id="novoTreino">+ treino extra</button>

        <h2>Não lembro direito</h2>
        <label class="marcar"><input type="checkbox" id="estimativa" ${estimativa ? "checked" : ""}>
          Os valores que informei são uma estimativa (fecha o dia com confiança menor)</label>

        <div id="resultado"></div>
        ${erroBox}
        <div class="acoes">
          ${d.status !== "confirmado" ? html`<button class="botao secundario" id="seguiDia" type="button">Segui o plano neste dia</button>` : ""}
          <button class="botao" id="salvar" type="button">Salvar o dia</button>
        </div>
      </section>`;
    ligar();
  };

  const ligar = () => {
    // Comida
    alvo.querySelectorAll("[data-modo-refeicao]").forEach((s) =>
      s.addEventListener("change", () => ((refeicoes[Number(s.dataset.modoRefeicao)].modo = s.value), desenhar())),
    );
    alvo.querySelectorAll("[data-extra-nome]").forEach((i) => i.addEventListener("input", () => (extras[Number(i.dataset.extraNome)].nome = i.value)));
    alvo.querySelectorAll("[data-remover-extra]").forEach((b) => b.addEventListener("click", () => (extras.splice(Number(b.dataset.removerExtra), 1), desenhar())));
    // Decisão 120: o mesmo "Treinei / Não treinei" do painel, para qualquer dia; a resposta recarrega a tela.
    const marcadosNoDia = new Set(d.treinosPlanejados.map((t) => t.id));
    cartaoTreino(
      alvo.querySelector("#treinoDoDia"),
      { data: d.data, resposta: d.respostaTreino, treinos: d.todosOsTreinos.map((t) => ({ ...t, feito: marcadosNoDia.has(t.id), exercicios: [] })) },
      () => irPara(`/dia/${d.data}`),
    );
    alvo.querySelector("#novaExtra").addEventListener("click", () => (extras.push({ nome: "Refeição extra", itens: [vazio()] }), desenhar()));
    alvo.querySelectorAll("[data-novo-item]").forEach((b) => b.addEventListener("click", () => (listaDe(b.dataset.novoItem).push(vazio()), desenhar())));
    alvo.querySelectorAll("[data-remover-item]").forEach((b) =>
      b.addEventListener("click", () => {
        const [k, i] = b.dataset.removerItem.split(":");
        const lista = listaDe(k);
        lista.splice(Number(i), 1);
        if (lista.length === 0) lista.push(vazio());
        desenhar();
      }),
    );
    alvo.querySelectorAll("input[data-c]").forEach((inp) => {
      const item = () => listaDe(inp.dataset.k)[Number(inp.dataset.i)];
      inp.addEventListener("input", () => {
        const it = item();
        it[inp.dataset.c] = inp.value;
        if (it.tacoId && inp.dataset.c === "quantidade") {
          const campoUnidade = inp.closest("tr")?.querySelector("[data-c=unidade]");
          if (campoUnidade) campoUnidade.value = it.unidade = unidadeDe(it);
          recalcular(it, inp);
        }
        if (it.tacoId && inp.dataset.c === "alimento") {
          it.tacoId = null;
          it.medida = null;
          it.fonte = null;
          const linha = inp.closest("tr");
          linha.classList.remove("da-taco");
          linha.querySelector(".etiqueta")?.remove();
          linha.querySelectorAll("[data-c=unidade], [data-c=kcal]").forEach((x) => x.removeAttribute("readonly"));
        }
      });
      if (comTaco && inp.dataset.c === "alimento") {
        ligarBuscaTaco(inp, async (a) => {
          const it = item();
          const m = medidas[String(a.id)] ?? null;
          const qtd = m ? 1 : numero(it.quantidade) > 0 && it.unidade === "g" ? it.quantidade : 100;
          Object.assign(it, { tacoId: a.id, alimento: a.nome, medida: m, quantidade: qtd, fonte: a.proprio ? "seu" : /^IBGE/.test(a.categoria ?? "") ? "IBGE" : "TACO" });
          it.unidade = unidadeDe(it);
          it.kcal = await kcalDaPorcao(a.id, gramasDe(it));
          desenhar();
          alvo.querySelector(`input[data-k="${inp.dataset.k}"][data-i="${inp.dataset.i}"][data-c=quantidade]`)?.select();
        });
      }
    });

    // Treino
    alvo.querySelectorAll("[data-modo-treino]").forEach((s) =>
      s.addEventListener("change", () => ((treinos[Number(s.dataset.modoTreino)].modo = s.value), desenhar())),
    );
    alvo.querySelectorAll("[data-minutos-treino]").forEach((i) =>
      i.addEventListener("input", () => (treinos[Number(i.dataset.minutosTreino)].minutos = numero(i.value))),
    );
    alvo.querySelectorAll("[data-remover-treino-extra]").forEach((b) =>
      b.addEventListener("click", () => (treinosExtras.splice(Number(b.dataset.removerTreinoExtra), 1), desenhar())),
    );
    alvo.querySelector("#novoTreino").addEventListener("click", () => (treinosExtras.push({ codigo: null, nome: null, minutos: "", esforco: 5 }), desenhar()));
    alvo.querySelectorAll("[data-ativ]").forEach((caixa) => ligarAtividade(caixa));

    alvo.querySelector("#estimativa").addEventListener("change", (ev) => (estimativa = ev.currentTarget.checked));

    const resultado = alvo.querySelector("#resultado");
    alvo.querySelector("#seguiDia")?.addEventListener("click", (ev) =>
      enviando(alvo, ev.currentTarget, async () => {
        const r = await api("dia/segui", { body: { data: d.data } });
        if (r.tipo === "requer_confirmacao") {
          resultado.innerHTML = resultadoHtml(r, d.data);
          return ligarConfirmacao(resultado, d.data, () => irPara("/"));
        }
        irPara("/");
      }),
    );
    alvo.querySelector("#salvar").addEventListener("click", (ev) =>
      enviando(alvo, ev.currentTarget, async () => {
        const r = await api("dia/detalhes", { body: montarEnvio() });
        resultado.innerHTML = resultadoHtml(r, d.data);
        if (r.tipo === "requer_confirmacao") return ligarConfirmacao(resultado, d.data, () => irPara("/"));
        resultado.scrollIntoView({ block: "nearest" });
        setTimeout(() => irPara("/"), 1500);
      }),
    );
  };

  const atividadeDe = (chave) => (chave.startsWith("t") ? treinos[Number(chave.slice(1))].troca : treinosExtras[Number(chave.slice(1))]);

  /** Escolha da atividade (trocada ou extra): grupo + esforço → variante pelo motor (SPEC 3.4). */
  const ligarAtividade = (caixa) => {
    const a = atividadeDe(caixa.dataset.ativ);
    const grupo = caixa.querySelector("[data-a=grupo]");
    const esforco = caixa.querySelector("[data-a=esforco]");
    const variante = caixa.querySelector("[data-a=variante]");
    caixa.querySelector("[data-a=minutos]").addEventListener("input", (ev) => (a.minutos = numero(ev.currentTarget.value)));
    if (a.nome) variante.innerHTML = html`<p class="suave">Conta como: <strong>${a.nome}</strong></p>`;
    const consultar = aoParar(async () => {
      a.esforco = Number(esforco.value);
      caixa.querySelector("[data-a=esforcoValor]").textContent = esforco.value;
      if (!grupo.value) return;
      a.codigo = null;
      a.nome = null;
      try {
        const r = await api("variante", { body: { grupo: grupo.value, esforco: a.esforco } });
        if (r.tipo === "automatica") {
          a.codigo = r.atividade.codigo;
          a.nome = r.atividade.nome;
          variante.innerHTML = html`<p class="suave">Conta como: <strong>${a.nome}</strong></p>`;
        } else {
          variante.innerHTML = html`<fieldset class="campo"><legend>Escolha a opção que descreve o treino:</legend>
            <div class="opcoes coluna">${r.opcoes.map((o) => html`<label><input type="radio" name="var-${caixa.dataset.ativ}" value="${o.codigo}" data-nome="${o.nome}"> ${o.nome}</label>`)}</div>
          </fieldset>`;
          variante.querySelectorAll("input[type=radio]").forEach((x) =>
            x.addEventListener("change", () => {
              a.codigo = x.value;
              a.nome = x.dataset.nome;
            }),
          );
        }
      } catch (e) {
        variante.innerHTML = html`<p class="aviso erro">${e.message}</p>`;
      }
    }, 150);
    grupo.addEventListener("change", consultar);
    esforco.addEventListener("input", consultar);
  };

  const recalcular = aoParar(async (item, inp) => {
    item.kcal = await kcalDaPorcao(item.tacoId, gramasDe(item));
    const campo = inp.closest("tr")?.querySelector("[data-c=kcal]");
    if (campo) campo.value = item.kcal;
  }, 250);

  const itemVazio = (i) => !String(i.alimento).trim() && numero(i.quantidade) === null && numero(i.kcal) === null;
  const envioItem = (i) =>
    i.tacoId
      ? { tacoId: i.tacoId, quantidade: gramasDe(i), apelido: i.alimento }
      : { alimento: i.alimento, quantidade: numero(i.quantidade), unidade: i.unidade, kcal: numero(i.kcal) };

  const montarEnvio = () => {
    const refs = [];
    for (const r of refeicoes) {
      if (r.modo === "pulei") refs.push({ nome: `${r.plano.nome} (pulei)`, substituiPlanoRefeicaoId: r.plano.id, itens: [] });
      if (r.modo === "troquei") {
        const itens = r.itens.filter((i) => !itemVazio(i)).map(envioItem);
        if (itens.length === 0) throw new Error(`Informe o que você comeu em "${r.plano.nome}" ou escolha "Pulei".`);
        refs.push({ nome: r.plano.nome, substituiPlanoRefeicaoId: r.plano.id, itens });
      }
    }
    for (const x of extras) {
      const itens = x.itens.filter((i) => !itemVazio(i)).map(envioItem);
      if (itens.length) refs.push({ nome: x.nome || "Refeição extra", substituiPlanoRefeicaoId: null, itens });
    }
    const ajustes = [];
    for (const t of treinos) {
      // Decisão 120: só os treinos marcados aparecem aqui; "feito" precisa ir junto (sem ele, o treino sai do dia).
      if (t.modo === "feito") ajustes.push({ tipo: "feito", treinoPlanejadoId: t.planejado.id, minutos: null });
      if (t.modo === "duracao") ajustes.push({ tipo: "feito", treinoPlanejadoId: t.planejado.id, minutos: t.minutos });
      if (t.modo === "trocado") {
        if (!t.troca?.codigo) throw new Error(`Escolha a atividade que substituiu "${t.planejado.nome}".`);
        ajustes.push({ tipo: "trocado", treinoPlanejadoId: t.planejado.id, codigo: t.troca.codigo, minutos: t.troca.minutos, esforco: t.troca.esforco });
      }
    }
    for (const x of treinosExtras) {
      if (!x.codigo) throw new Error("Escolha a atividade do treino extra.");
      ajustes.push({ tipo: "extra", codigo: x.codigo, minutos: x.minutos, esforco: x.esforco });
    }
    return { data: d.data, refeicoes: refs, ajustes, estimativa };
  };

  desenhar();
}

const MOTIVOS_DESLIZE = {
  redistribuir_pequeno_e_verde: () => "O ajuste por dia é pequeno e o plano continua no verde.",
  ja_no_amarelo: () => "O plano já está no amarelo; apertar mais não é indicado.",
  redistribuir_levaria_ao_amarelo: () => "Manter a data levaria o plano ao amarelo.",
  redistribuir_bloqueado: () => "Manter a data levaria o plano ao vermelho.",
  deslizes_repetidos: () => "Já é a segunda semana perto disso; mudar a data deixa o plano mais leve.",
  aumento_acima_do_limite: (sp) => `Manter a data pediria mais de ${nf(sp.limiteRedistribuicaoKcal)} kcal de déficit por dia.`,
  meta_atual_no_vermelho: () => "",
};

/**
 * Cartão da semana passada (SPEC 6.4 e 6.5, decisão 81): deslize (estender ou manter a data) ou saldo positivo
 * (manter o plano ou usar parte da margem). Os números vêm do motor; a tela só mostra e envia a escolha.
 */
function cartaoSemanaPassada(sp) {
  const periodo = `${dataBr(sp.semana.segunda).slice(0, 5)} a ${dataBr(sp.semana.domingo).slice(0, 5)}`;
  const margem = sp.margemUsavel > 0 ? html`<p class="suave">Já foi descontada a margem de ${nf(sp.margemUsavel)} kcal que você liberou.</p>` : "";
  if (sp.tipo === "deslize") {
    const o = sp.deslize;
    const rec = (t) => (o.recomendada === t ? html`<span class="etiqueta ok">Recomendado</span>` : "");
    if (o.recomendada === null) {
      return html`<section class="cartao semana-passada" id="semanaPassada">
        <h2>Semana passada (${periodo})</h2>
        <p>Faltaram <strong>${nf(o.divida)} kcal</strong> de déficit para o planejado. A meta atual já está no vermelho, então o app não
          sugere um ajuste automático: refaça a meta com uma data mais distante.</p>
        <div class="acoes esquerda"><a class="botao" href="#/perfil">Refazer a meta no Perfil</a></div>
      </section>`;
    }
    const manterData = sp.modo === "ritmo"
      ? `A chegada fica fixa em ${dataBr(o.redistribuir.dataAlvo)} e a meta passa a ser por data.`
      : `A chegada continua em ${dataBr(o.redistribuir.dataAlvo)}.`;
    return html`<section class="cartao semana-passada" id="semanaPassada">
      <h2>Semana passada (${periodo})</h2>
      <p>Faltaram <strong>${nf(o.divida)} kcal</strong> de déficit para o planejado, somando os ${sp.diasContados} dias contados. Como você quer seguir?</p>
      ${margem}
      <div class="escolhas">
        <button type="button" class="escolha" data-semana="estender">
          <strong>Mudar a data de chegada ${rec("estender")}</strong>
          <span>${sp.modo === "ritmo"
            ? `Seguir no mesmo ritmo: a chegada fica cerca de ${o.estender.diasExtras} dia${o.estender.diasExtras > 1 ? "s" : ""} mais longe.`
            : `A chegada passa para ${dataBr(o.estender.dataAlvo)} (+${o.estender.diasExtras} dia${o.estender.diasExtras > 1 ? "s" : ""}).`}
            O plano de cada dia continua igual.</span>
        </button>
        <button type="button" class="escolha" data-semana="redistribuir" ${o.redistribuir.bloqueada ? "disabled" : ""}>
          <strong>Manter a data ${rec("redistribuir")}</strong>
          <span>${o.redistribuir.bloqueada
            ? "Bloqueado: levaria o plano ao vermelho."
            : `${manterData} Os dias que faltam ganham cerca de ${nf(o.redistribuir.aumentoDiarioKcal)} kcal a mais de déficit por dia
               (meta de cerca de ${nf(o.redistribuir.semaforo.metaCalorica)} kcal). O app ajusta isso sozinho toda segunda, pelo seu peso.`}</span>
        </button>
      </div>
      ${MOTIVOS_DESLIZE[o.motivo]?.(sp) ? html`<p class="suave dica">Por que a recomendação: ${MOTIVOS_DESLIZE[o.motivo](sp)}</p>` : ""}
      <p class="aviso erro" role="alert" hidden></p>
    </section>`;
  }
  const s = sp.saldoPositivo;
  const dias = (v) => `${nf(v, 1)} dia${v >= 2 ? "s" : ""}`;
  return html`<section class="cartao semana-passada" id="semanaPassada">
    <h2>Semana passada (${periodo})</h2>
    <p>Você fez <strong>${nf(sp.saldo)} kcal</strong> de déficit a mais que o planejado, somando os ${sp.diasContados} dias contados.
      A estimativa de gasto tem erro, por isso a decisão é por semana.</p>
    <div class="escolhas">
      <button type="button" class="escolha" data-semana="manter">
        <strong>Manter o plano <span class="etiqueta ok">Padrão</span></strong>
        <span>O adiantamento fica: a chegada pode vir cerca de ${dias(s.manter.diasMaisPerto)} antes.</span>
      </button>
      <div class="escolha usar-margem">
        <strong>Usar parte da margem nesta semana</strong>
        <span>Até ${nf(s.usarMargem.maximoConsumoKcal)} kcal a mais ao longo da semana, sem contar como deslize. O resto continua adiantando a chegada.</span>
        <label class="campo linha">Quanto usar (kcal)
          <input type="number" min="50" step="50" max="${Math.floor(s.usarMargem.maximoConsumoKcal)}" value="${Math.floor(s.usarMargem.maximoConsumoKcal / 50) * 50 || Math.floor(s.usarMargem.maximoConsumoKcal)}" inputmode="numeric" id="consumoMargem">
        </label>
        <button type="button" class="botao secundario pequeno" data-semana="usar_margem">Usar essa margem</button>
      </div>
    </div>
    <p class="aviso erro" role="alert" hidden></p>
  </section>`;
}

/** Envia a escolha da semana passada e mostra a confirmação em palavras neutras. */
function ligarSemanaPassada(cartao, sp, depois) {
  const erro = cartao.querySelector(".aviso.erro");
  cartao.querySelectorAll("[data-semana]").forEach((b) =>
    b.addEventListener("click", async () => {
      const escolhida = b.dataset.semana;
      const corpo = { escolhida };
      if (escolhida === "usar_margem") corpo.consumoKcal = numero(cartao.querySelector("#consumoMargem").value);
      b.disabled = true;
      try {
        const r = await api("semana/escolha", { body: corpo });
        if (r.tipo === "deslize") {
          depois(r.escolhida === "estender"
            ? sp.modo === "ritmo"
              ? `Anotado: o ritmo continua o mesmo e a chegada fica cerca de ${r.diasExtras} dia${r.diasExtras > 1 ? "s" : ""} mais longe.`
              : `Anotado: a chegada passou para ${dataBr(r.dataAlvo)}. O plano de cada dia continua igual.`
            : `Anotado: a chegada continua em ${dataBr(r.dataAlvo)}. O déficit dos próximos dias se ajusta toda segunda, pelo seu peso.`);
        } else {
          depois(r.escolhida === "manter"
            ? `Anotado: o plano continua. Você está cerca de ${nf(r.diasMaisPerto, 1)} dia${r.diasMaisPerto >= 2 ? "s" : ""} adiantado.`
            : `Anotado: até ${nf(r.consumoKcal)} kcal a mais nesta semana não contam como deslize. Ainda fica cerca de ${nf(r.diasMaisPerto, 1)} dia${r.diasMaisPerto >= 2 ? "s" : ""} adiantado.`);
        }
      } catch (e) {
        mostrarErro(erro, e);
        b.disabled = false;
      }
    }),
  );
}

/**
 * Treino do dia (decisão 120): primeiro "Treinei" ou "Não treinei". "Treinei" abre todos os treinos da pessoa (sem
 * dia fixo) para ela marcar o que fez. A resposta volta do servidor com a meta do dia e as refeições que faltam já
 * ajustadas (`aoResponder(proteina)`), sem precisar recarregar nem apertar outro botão.
 * Decisão 122: um só botão "+ Outro treino" (no lugar de "+ Outro treino" e "+ Atividade extra"): abre os treinos que
 * faltam e o Cardio (tipo, velocidade ou intensidade, minutos). O cardio soma no gasto do dia; a meta só muda para
 * quem quer ganhar massa, ou se o déficit passaria do limite seguro.
 */
function cardioTexto(c) {
  if (!c || c.kcal < 1) return "";
  const kcal = nf(c.kcal);
  if (c.motivo === "ganho") return `O cardio gastou cerca de ${kcal} kcal. A meta de hoje subiu ${nf(c.aMaisNaMeta)} kcal para você continuar ganhando massa.`;
  if (c.motivo === "limite_seguro") return `O cardio gastou cerca de ${kcal} kcal. Para o déficit de hoje não passar do limite seguro, a meta subiu ${nf(c.aMaisNaMeta)} kcal.`;
  return `O cardio gastou cerca de ${kcal} kcal. O cardápio de hoje não muda: esse gasto só aumenta o déficit do dia.`;
}

function cartaoTreino(caixa, estado, aoResponder) {
  const feitos = new Set(estado.treinos.filter((t) => t.feito).map((t) => t.id));
  let resposta = estado.resposta;
  let cardios = estado.cardios ?? [];
  let cardioInfo = estado.cardio ?? null;
  // "inicio" | "lista" (qual treino) | "cardio" (formulário do cardio)
  let modo = "inicio";
  const novoCardio = { tipo: null, codigo: null, minutos: null };
  const tipos = estado.tiposCardio ?? [];
  const enviar = async (rota, corpo, botao) => {
    const erro = caixa.querySelector(".aviso.erro");
    mostrarErro(erro, null);
    if (botao) botao.disabled = true;
    try {
      const r = await api(rota, { body: { data: estado.data, ...corpo } });
      resposta = r.proteina.restoDoDia.respostaTreino;
      cardioInfo = r.proteina.restoDoDia.cardio;
      if (r.cardios) cardios = r.cardios;
      modo = "inicio";
      desenhar();
      aoResponder(r.proteina);
    } catch (e) {
      mostrarErro(caixa.querySelector(".aviso.erro"), e);
      if (botao) botao.disabled = false;
    }
  };
  const detalhes = (t) => (t.exercicios?.length ? html`<details><summary>${t.exercicios.length} exercícios</summary>
      <ul class="ficha-mini">${t.exercicios.map((x) => html`<li><span>${x.nome}</span><span class="suave">${x.series} × ${x.repeticoes}</span></li>`)}</ul>
      <a class="link" href="#/treino">Registrar cargas</a>
    </details>` : "");
  const formCardio = () => {
    const tipo = tipos[novoCardio.tipo] ?? null;
    return html`
      <div class="cardio-form">
        <p class="suave">Qual cardio você fez?</p>
        <div class="opcoes-cardio">
          ${tipos.map((t, i) => html`<button type="button" class="escolha ${novoCardio.tipo === i ? "marcada" : ""}" aria-pressed="${novoCardio.tipo === i}" data-tipo-cardio="${i}">${t.nome}</button>`)}
        </div>
        ${tipo && tipo.opcoes.length > 1 ? html`
          <p class="suave">${tipo.pergunta}</p>
          <div class="opcoes-cardio">
            ${tipo.opcoes.map((o) => html`<button type="button" class="escolha ${novoCardio.codigo === o.codigo ? "marcada" : ""}" aria-pressed="${novoCardio.codigo === o.codigo}" data-opcao-cardio="${o.codigo}">${o.rotulo}</button>`)}
          </div>` : ""}
        ${tipo ? html`
          <label class="campo">Quanto tempo? (minutos)
            <input type="number" inputmode="numeric" min="1" step="1" id="minutosCardio" value="${novoCardio.minutos ?? ""}">
          </label>
          <div class="acoes esquerda">
            <button type="button" class="botao" id="salvarCardio">Salvar cardio</button>
            <button type="button" class="link" id="voltarTreino">Cancelar</button>
          </div>` : html`<button type="button" class="link" id="voltarTreino">Voltar</button>`}
      </div>`;
  };
  const desenhar = () => {
    const marcados = estado.treinos.filter((t) => feitos.has(t.id));
    const faltam = estado.treinos.filter((t) => !feitos.has(t.id));
    const lista = modo === "lista" || (modo === "inicio" && resposta === "treinei" && marcados.length === 0 && cardios.length === 0);
    const algo = resposta !== null || cardios.length > 0;
    caixa.innerHTML = html`
      <h2>${icone("haltere")}Treino de hoje</h2>
      ${estado.treinos.length === 0 ? html`<p class="suave">Você ainda não tem treinos. <a class="link" href="#/treino">Montar meu treino</a></p>` : ""}
      ${modo === "inicio" && !algo && estado.treinos.length ? html`
        <div class="acoes esquerda escolha-treino">
          <button type="button" class="botao" id="treinei">Treinei</button>
          <button type="button" class="botao secundario" id="naoTreinei">Não treinei</button>
        </div>` : ""}
      ${modo === "inicio" && !algo && !estado.treinos.length ? html`
        <div class="acoes esquerda"><button type="button" class="botao secundario pequeno" id="outroTreino">+ Cardio ou outra atividade</button></div>` : ""}
      ${lista ? html`
        <p class="suave">Qual treino você fez?</p>
        <ul class="treinos-hoje">
          ${(resposta === "descanso" ? [] : faltam).map((t) => html`
            <li><button type="button" class="escolha escolha-treino-item" data-feito="${t.id}">
              <strong>${t.titulo ?? t.nome}</strong> <span class="suave">· ${t.minutos} min</span></button></li>`)}
          <li><button type="button" class="escolha escolha-treino-item" id="abrirCardio">
            <strong>Cardio</strong> <span class="suave">· caminhada, corrida, bicicleta, natação...</span></button></li>
          <li><a class="link pequeno-link" href="#/dia/${estado.data}">Outra atividade (futebol, luta, vôlei...)</a></li>
        </ul>
        <button type="button" class="link" id="voltarTreino">Voltar</button>` : ""}
      ${modo === "cardio" ? formCardio() : ""}
      ${modo === "inicio" && !lista ? html`
        ${resposta === "descanso" ? html`<p class="treino-hoje nao-feito"><strong>Descanso hoje</strong></p>` : ""}
        ${marcados.length || cardios.length ? html`
          <ul class="treinos-hoje">
            ${marcados.map((t) => html`
              <li class="treino-hoje feito">
                <div class="treino-topo"><strong>✓ ${t.titulo ?? t.nome}</strong> <span class="suave">· ${t.minutos} min</span></div>
                ${detalhes(t)}
                <button type="button" class="link" data-desmarcar="${t.id}">Não fiz este</button>
              </li>`)}
            ${cardios.map((c) => html`
              <li class="treino-hoje feito">
                <div class="treino-topo"><strong>✓ ${c.nome}</strong> <span class="suave">· ${c.minutos} min</span></div>
                <button type="button" class="link" data-remover-cardio="${c.id}">Remover</button>
              </li>`)}
          </ul>` : ""}
        ${cardioTexto(cardioInfo) ? html`<p class="suave">${cardioTexto(cardioInfo)}</p>` : ""}
        ${algo ? html`
          <div class="acoes esquerda">
            <button type="button" class="botao secundario pequeno" id="outroTreino">+ Outro treino</button>
            ${resposta !== null ? html`<button type="button" class="botao secundario pequeno" id="desfazerTreino">Desfazer</button>` : ""}
          </div>` : ""}` : ""}
      <p class="aviso erro" role="alert" hidden></p>`;
    caixa.querySelector("#treinei")?.addEventListener("click", () => ((modo = "lista"), desenhar()));
    caixa.querySelector("#outroTreino")?.addEventListener("click", () => ((modo = "lista"), desenhar()));
    caixa.querySelector("#voltarTreino")?.addEventListener("click", () => ((modo = "inicio"), desenhar()));
    caixa.querySelector("#abrirCardio")?.addEventListener("click", () => {
      Object.assign(novoCardio, { tipo: null, codigo: null, minutos: null });
      modo = "cardio";
      desenhar();
    });
    caixa.querySelectorAll("[data-tipo-cardio]").forEach((b) => b.addEventListener("click", () => {
      novoCardio.tipo = Number(b.dataset.tipoCardio);
      const t = tipos[novoCardio.tipo];
      novoCardio.codigo = t.opcoes.length === 1 ? t.opcoes[0].codigo : null;
      desenhar();
    }));
    caixa.querySelectorAll("[data-opcao-cardio]").forEach((b) => b.addEventListener("click", () => ((novoCardio.codigo = b.dataset.opcaoCardio), desenhar())));
    caixa.querySelector("#minutosCardio")?.addEventListener("input", (ev) => (novoCardio.minutos = numero(ev.currentTarget.value)));
    caixa.querySelector("#salvarCardio")?.addEventListener("click", (ev) => {
      const t = tipos[novoCardio.tipo];
      if (!novoCardio.codigo) return mostrarErro(caixa.querySelector(".aviso.erro"), new Error(`${t.pergunta} Escolha uma opção.`));
      if (!novoCardio.minutos) return mostrarErro(caixa.querySelector(".aviso.erro"), new Error("Informe quantos minutos durou."));
      enviar("dia/cardio", { codigo: novoCardio.codigo, minutos: Math.round(novoCardio.minutos) }, ev.currentTarget);
    });
    caixa.querySelectorAll("[data-remover-cardio]").forEach((b) =>
      b.addEventListener("click", () => enviar("dia/cardio/remover", { id: Number(b.dataset.removerCardio) }, b)));
    caixa.querySelector("#naoTreinei")?.addEventListener("click", (ev) => {
      feitos.clear();
      enviar("dia/treino", { treinoPlanejadoId: null, estado: "descanso" }, ev.currentTarget);
    });
    caixa.querySelector("#desfazerTreino")?.addEventListener("click", (ev) => {
      feitos.clear();
      enviar("dia/treino", { treinoPlanejadoId: null, estado: null }, ev.currentTarget);
    });
    caixa.querySelectorAll("[data-feito]").forEach((b) => b.addEventListener("click", () => {
      const id = Number(b.dataset.feito);
      feitos.add(id);
      enviar("dia/treino", { treinoPlanejadoId: id, estado: "feito" }, b);
    }));
    caixa.querySelectorAll("[data-desmarcar]").forEach((b) => b.addEventListener("click", () => {
      const id = Number(b.dataset.desmarcar);
      feitos.delete(id);
      enviar("dia/treino", { treinoPlanejadoId: id, estado: null }, b);
    }));
  };
  desenhar();
}

/**
 * Uma barra de meta do dia (decisão 95): a cor vai do amarelo (vazia) ao verde (cheia) conforme enche, e fica
 * vermelha só quando passa da meta.
 */
function barraMeta(rotulo, ic, feito, meta, unidade) {
  const passou = Math.round(feito) > Math.round(meta);
  const fracao = meta > 0 ? Math.min(feito / meta, 1) : 0;
  const cor = passou ? "var(--vermelho)" : `color-mix(in oklab, var(--verde) ${Math.round(fracao * 100)}%, var(--amarelo))`;
  const resto = passou ? `${nf(feito - meta)} ${unidade} acima` : Math.round(feito) === Math.round(meta) ? "na meta" : `faltam ${nf(meta - feito)} ${unidade}`;
  return html`
    <div class="macro ${passou ? "passou" : ""}">
      <div class="macro-topo"><strong>${icone(ic, 14)}${rotulo}</strong><span>${nf(feito)} / ${nf(meta)} ${unidade}</span></div>
      <div class="barra fina" role="img" aria-label="${rotulo}: ${nf(fracao * 100)}% da meta${passou ? ", acima da meta" : ""}"><span style="width:${(fracao * 100).toFixed(1)}%;background:${cor}"></span></div>
      <small class="suave">${resto}</small>
    </div>`;
}

/** Janela da lateral com as quatro barras de hoje: calorias em cima, depois proteína, gordura e carboidrato. */
function macrosHtml(pr, metaKcal, agua = null) {
  if (!pr) return html`<h2>${icone("prato")}Hoje</h2><p class="suave">Monte o plano alimentar para acompanhar as metas do dia.</p>`;
  return html`
    <h2>${icone("prato")}Metas de hoje</h2>
    <div class="macros">
      ${barraMeta("Calorias", "moeda", pr.kcalMarcada, metaKcal, "kcal")}
      ${barraMeta("Proteína", "frango", pr.consumidaG, pr.metaG, "g")}
      ${pr.macros ? barraMeta("Gordura", "abacate", pr.macros.gordura.consumidaG, pr.macros.gordura.metaG, "g") : ""}
      ${pr.macros ? barraMeta("Carboidrato", "pao", pr.macros.carboidrato.consumidaG, pr.macros.carboidrato.metaG, "g") : ""}
      ${agua ? aguaHtml(agua) : ""}
    </div>`;
}

/**
 * Água (decisão 102): com a garrafa informada, a barra conta as garrafas bebidas; sem ela, pergunta o tamanho
 * da garrafa (a meta em ml vem do servidor).
 */
function aguaHtml(agua) {
  if (agua.garrafas === null) {
    return html`
      <form class="garrafa" data-garrafa novalidate>
        <div class="macro-topo"><strong>${icone("agua", 14)}Água</strong><span>meta: ${nf(agua.metaMl / 1000, 1)} L</span></div>
        <label class="campo">Quantos ml tem a sua garrafa?
          <span class="linha"><input type="number" name="ml" min="100" step="50" inputmode="numeric" placeholder="ex.: 500" required>
          <button class="botao secundario pequeno" type="submit">Salvar</button></span>
        </label>
        <p class="aviso erro" role="alert" hidden></p>
      </form>`;
  }
  return barraGarrafas(agua);
}

/** Barra da água em garrafas: amarelo → verde, como as outras, e "na meta" ao completar (beber mais não é erro). */
function barraGarrafas(agua) {
  const fracao = agua.garrafas > 0 ? Math.min(agua.bebidas / agua.garrafas, 1) : 0;
  const cor = `color-mix(in oklab, var(--verde) ${Math.round(fracao * 100)}%, var(--amarelo))`;
  const falta = agua.garrafas - agua.bebidas;
  return html`
    <div class="macro">
      <div class="macro-topo"><strong>${icone("agua", 14)}Água</strong><span>${agua.bebidas} / ${agua.garrafas} garrafas</span></div>
      <div class="barra fina" role="img" aria-label="Água: ${agua.bebidas} de ${agua.garrafas} garrafas"><span style="width:${(fracao * 100).toFixed(1)}%;background:${cor}"></span></div>
      <small class="suave">${falta > 0 ? `falta${falta > 1 ? "m" : ""} ${falta} garrafa${falta > 1 ? "s" : ""} de ${nf(agua.garrafaMl)} ml` : "na meta"}</small>
    </div>`;
}

/** Liga o formulário da garrafa (quando aparece) e chama `depois` com a água recalculada. */
function ligarGarrafa(caixa, depois) {
  const f = caixa.querySelector("[data-garrafa]");
  if (!f) return;
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const erro = f.querySelector(".aviso.erro");
    mostrarErro(erro, null);
    try {
      depois(await api("agua/garrafa", { body: { ml: numero(f.ml.value) } }));
    } catch (e) {
      mostrarErro(erro, e);
    }
  });
}

/** "−3,2", "+0,4" ou "0,0" (sem sinal quando arredonda para zero). */
function sinalKg(v) {
  const texto = nf(Math.abs(v), 1);
  if (texto === nf(0, 1)) return texto;
  return `${v < 0 ? "−" : "+"}${texto}`;
}

/**
 * Refeições de hoje na linha do dia (decisões 57, 63 e 64): a pessoa toca na opção que comeu, vê a proteína e as
 * calorias do que marcou contra a meta, e pode ajustar as quantidades ("comi 3 ovos em vez de 1"). Ajustar registra
 * a refeição com o que foi comido de verdade, e o dia passa a contar o real.
 */
function desenharProteina(caixa, pr, aoMudar = () => {}, ctx = {}) {
  if (!caixa || !pr) return;
  const { metaKcal = null, medidas = {}, recarregar = () => {} } = ctx;
  const registroDe = (id) => pr.fora.find((f) => f.substituiPlanoRefeicaoId === id);
  // Refeições comidas que a pessoa reabriu com "Trocar opção" (continuam abertas até escolher de novo).
  const abertas = (ctx.abertas ??= new Set());
  const resumoItens = (itens) => itens.map((i) => `${i.alimento} ${quantidadeTexto(i, medidas)}`).join(" · ");
  // Decisão 102: lembretes de água depois das refeições. Cada lembrete cobre um trecho das garrafas do dia
  // (de `inicio` a `fim`); tocar marca até o fim dele, e tocar de novo desmarca o trecho.
  const agua = ctx.agua;
  const lembreteAgua = (ri) => {
    if (!agua?.porRefeicao) return "";
    const n = agua.porRefeicao[ri] ?? 0;
    if (n === 0) return "";
    const inicio = agua.porRefeicao.slice(0, ri).reduce((s, x) => s + x, 0);
    const fim = inicio + n;
    const feito = agua.bebidas >= fim;
    return html`<li class="linha-item agua ${feito ? "feito" : ""}">
      <span class="marcador" aria-hidden="true"></span>
      <button type="button" class="chip chip-agua" aria-pressed="${feito}" data-agua="${feito ? inicio : fim}">
        ${icone("agua", 14)} ${n} garrafa${n > 1 ? "s" : ""} de água <small>${nf(n * agua.garrafaMl)} ml</small>
      </button>
    </li>`;
  };
  caixa.innerHTML = html`
    ${trilhaDoDia(pr)}
    ${ctx.foraDaMeta && metaKcal ? html`
      <div class="aviso atencao aviso-acao">
        <span>Cardápio: ${nf(ctx.planoKcal)} kcal · meta de hoje: ${nf(metaKcal)} kcal</span>
        <button type="button" class="botao pequeno" id="ajustarCardapio">Ajustar à meta</button>
      </div>` : ""}
    ${avisoRestoDoDia(pr.restoDoDia)}
    <ol class="comidas">
      ${pr.refeicoes.map((r, ri) => {
        const reg = registroDe(r.id);
        const marcada = r.opcoes.find((o) => o.numero === r.marcada);
        return html`
        <li class="linha-item ${r.marcada !== null || r.substituida ? "feito" : ""}" data-refeicao="${r.id}">
          <span class="marcador" aria-hidden="true"></span>
          <span class="comida-refeicao">${r.nome}</span>
          ${r.substituida && reg
            ? html`<div class="comido-real escolhida">
                ${macrosLinha(reg)}
                ${reg.comparacao?.avisos.length ? html`<p class="aviso atencao pequeno">${textoAvisosRefeicao(reg.comparacao)}</p>` : ""}
                <div class="acoes-mini">
                  <button type="button" class="lapis" data-ajustar="${r.id}" aria-label="Editar o que comi em ${r.nome}" title="Editar">✎</button>
                  <button type="button" class="link" data-voltar="${r.id}">Voltar ao plano</button>
                </div>
                <details class="detalhes-refeicao"><summary>Mostrar detalhes</summary><p>${resumoItens(reg.itens)}</p></details>
              </div>`
            : marcada && !abertas.has(r.id)
            // Refeição já comida: fecha as opções e mostra só a escolhida, com os macros; os alimentos ficam em "Mostrar detalhes".
            ? html`<div class="comido-real escolhida">
                <strong>${marcada.nome}</strong>
                ${macrosLinha(marcada)}
                <div class="acoes-mini">
                  <button type="button" class="lapis" data-ajustar="${r.id}" aria-label="Editar o que comi em ${r.nome}" title="Editar">✎</button>
                  <button type="button" class="link" data-trocar-opcao="${r.id}">Trocar opção</button>
                </div>
                <details class="detalhes-refeicao"><summary>Mostrar detalhes</summary><p>${resumoItens(marcada.itens)}</p></details>
              </div>`
            : r.marcada === null && !abertas.has(r.id)
            // Decisão 119: refeição ainda não feita mostra dois caminhos; as opções só aparecem em "Escolher da dieta".
            ? html`<div class="acoes esquerda escolha-refeicao">
                <button type="button" class="botao pequeno" data-escolher="${r.id}">Escolher da dieta</button>
                <button type="button" class="botao secundario pequeno" data-manual="${r.id}">Inserir manualmente</button>
              </div>`
            : html`<span class="chips">${r.opcoes.map((o) => {
                // Decisão 120: com o ajuste automático, a opção já mostra a versão ajustada (é ela que entra ao marcar).
                const aj = r.ajuste?.automatico ? r.ajuste.opcoes.find((a) => a.numero === o.numero) : null;
                const prot = aj ? aj.proteinaG : o.proteinaG;
                return html`
                <span class="chip-grupo">
                  <button type="button" class="chip" aria-pressed="${r.marcada === o.numero}" data-comi="${r.id}:${o.numero}">
                    ${o.nome}${prot !== null ? html` <small>${nf(prot)} g</small>` : ""}${aj ? html` <small>${nf(aj.kcal)} kcal</small>` : ""}
                  </button>
                  ${r.marcada === o.numero ? html`<button type="button" class="lapis" data-ajustar="${r.id}" aria-label="Editar o que comi em ${r.nome}" title="Editar">✎</button>` : ""}
                </span>`;
              })}<button type="button" class="link pequeno" data-fechar-opcoes="${r.id}">Voltar</button></span>
              ${r.ajuste?.automatico ? html`<details class="ajuste-dia"><summary>Porções ajustadas para hoje: ~${nf(r.ajuste.alvoKcal)} kcal (plano: ${nf(r.ajuste.planoKcal)})</summary>
                <ul>${r.ajuste.opcoes.map((a) => html`<li><strong>${r.opcoes.find((o) => o.numero === a.numero)?.nome}</strong>: ${resumoItens(a.itens)}</li>`)}</ul></details>` : ""}
              ${r.ajuste && !r.ajuste.automatico ? html`<details class="ajuste-dia"><summary>Sugestão: ~${nf(r.ajuste.alvoKcal)} kcal (plano: ${nf(r.ajuste.planoKcal)})</summary>
                <ul>${r.ajuste.opcoes.map((a) => html`<li><span><strong>${r.opcoes.find((o) => o.numero === a.numero)?.nome}</strong>:
                  ${resumoItens(a.itens)} · ${nf(a.kcal)} kcal</span>
                  <button type="button" class="link" data-usar-ajuste="${r.id}:${a.numero}">Comi esta versão</button></li>`)}</ul></details>` : ""}`}
          <div class="editor-refeicao" hidden></div>
        </li>
        ${lembreteAgua(ri)}`;
      })}
      ${pr.fora.filter((r) => r.substituiPlanoRefeicaoId === null).map((r) => html`
        <li class="linha-item feito extra"><span class="marcador" aria-hidden="true"></span><span class="comida-refeicao">${r.nome}</span>
          <div class="comido-real escolhida">${macrosLinha(r)}
            <details class="detalhes-refeicao"><summary>Mostrar detalhes</summary><p>${resumoItens(r.itens)}</p></details></div></li>`)}
    </ol>
    <div class="acoes esquerda"><a class="botao secundario pequeno" href="#/dia/${pr.data}">+ Refeição extra</a></div>
    <p class="aviso erro" role="alert" hidden id="erroProteina"></p>`;

  const erro = () => caixa.querySelector("#erroProteina");
  caixa.querySelector("#ajustarCardapio")?.addEventListener("click", async (ev) => {
    const botao = ev.currentTarget;
    botao.disabled = true;
    botao.textContent = "Ajustando…";
    try {
      const r = await api("dieta/ajustar-a-meta", { body: {} });
      avisoPainel = `Cardápio ajustado: ${r.planos.map((x) => `${nf(x.antes)} → ${nf(x.depois)} kcal`).join("; ")}, para a meta de ${nf(r.metaKcal)} kcal. As porções mudaram; os alimentos e as opções continuam.${r.aindaLonge ? ` ${AVISO_CARDAPIO_LONGE}` : ""}`;
      recarregar();
    } catch (e) {
      mostrarErro(erro(), e);
      botao.disabled = false;
      botao.textContent = "Ajustar o cardápio à meta";
    }
  });
  caixa.querySelectorAll("[data-agua]").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        ctx.agua = await api("agua/dia", { body: { data: pr.data, garrafas: Number(b.dataset.agua) } });
        desenharProteina(caixa, pr, aoMudar, ctx);
        aoMudar(null);
      } catch (e) {
        mostrarErro(erro(), e);
      }
    }),
  );
  caixa.querySelectorAll("[data-escolher]").forEach((b) =>
    b.addEventListener("click", () => {
      abertas.add(Number(b.dataset.escolher));
      desenharProteina(caixa, pr, aoMudar, ctx);
    }),
  );
  caixa.querySelectorAll("[data-fechar-opcoes]").forEach((b) =>
    b.addEventListener("click", () => {
      abertas.delete(Number(b.dataset.fecharOpcoes));
      desenharProteina(caixa, pr, aoMudar, ctx);
    }),
  );
  // Decisão 119: "Inserir manualmente" abre o mesmo editor do lápis, em branco.
  caixa.querySelectorAll("[data-manual]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = Number(b.dataset.manual);
      const li = caixa.querySelector(`[data-refeicao="${id}"]`);
      abrirEditorDoDia(li, id, []);
      li.querySelector("#buscaNovo")?.focus();
    }),
  );
  caixa.querySelectorAll("[data-trocar-opcao]").forEach((b) =>
    b.addEventListener("click", () => {
      abertas.add(Number(b.dataset.trocarOpcao));
      desenharProteina(caixa, pr, aoMudar, ctx);
    }),
  );
  caixa.querySelectorAll("[data-comi]").forEach((b) =>
    b.addEventListener("click", async () => {
      const [refeicaoId, opcao] = b.dataset.comi.split(":").map(Number);
      const jaMarcada = b.getAttribute("aria-pressed") === "true";
      abertas.delete(refeicaoId); // escolheu: a refeição volta a ficar fechada
      try {
        const novo = await api("dia/comi", { body: { data: pr.data, refeicaoId, opcao: jaMarcada ? null : opcao } });
        desenharProteina(caixa, novo, aoMudar, ctx);
        aoMudar(novo);
      } catch (e) {
        mostrarErro(erro(), e);
      }
    }),
  );
  // Decisão 89: a versão ajustada só é registrada quando a pessoa diz que comeu ela.
  caixa.querySelectorAll("[data-usar-ajuste]").forEach((b) =>
    b.addEventListener("click", async () => {
      const [refeicaoId, opcao] = b.dataset.usarAjuste.split(":").map(Number);
      const ajuste = pr.refeicoes.find((x) => x.id === refeicaoId)?.ajuste?.opcoes.find((x) => x.numero === opcao);
      if (!ajuste) return;
      try {
        const itens = ajuste.itens.map((i) =>
          i.tacoId ? { tacoId: i.tacoId, quantidade: i.quantidade, apelido: i.alimento } : { alimento: i.alimento, quantidade: i.quantidade, unidade: "porção", kcal: i.kcal },
        );
        await api("dia/refeicao", { body: { data: pr.data, refeicaoId, itens } });
        recarregar();
      } catch (e) {
        mostrarErro(erro(), e);
      }
    }),
  );
  caixa.querySelectorAll("[data-voltar]").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await api("dia/refeicao", { body: { data: pr.data, refeicaoId: Number(b.dataset.voltar), itens: null } });
        recarregar();
      } catch (e) {
        mostrarErro(erro(), e);
      }
    }),
  );
  caixa.querySelectorAll("[data-ajustar]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = Number(b.dataset.ajustar);
      const r = pr.refeicoes.find((x) => x.id === id);
      const reg = registroDe(id);
      const base = reg ? reg.itens : (r.opcoes.find((o) => o.numero === r.marcada) ?? r.opcoes[0]).itens;
      abrirEditorDoDia(caixa.querySelector(`[data-refeicao="${id}"]`), id, base);
    }),
  );
  function abrirEditorDoDia(li, id, base) {
      const r = pr.refeicoes.find((x) => x.id === id);
      editorRefeicao(li.querySelector(".editor-refeicao"), base, medidas, async (itens) => {
        await api("dia/refeicao", { body: { data: pr.data, refeicaoId: id, itens } });
        recarregar();
      }, (itens) => api("dia/refeicao/previa", { body: { data: pr.data, refeicaoId: id, itens } }),
      // Decisão 94: a refeição boa vira opção do cardápio fixo, no lugar de uma opção da mesma refeição.
      async (itens, substituirOpcao) => {
        await api("dia/refeicao/cardapio", { body: { data: pr.data, refeicaoId: id, itens, substituirOpcao } });
        avisoPainel = `${r.nome}: a refeição entrou no cardápio fixo, no lugar da opção escolhida. O cardápio de ${r.nome.toLowerCase()} mudou; o que você comeu hoje continua registrado.`;
        recarregar();
      });
  }
}

/** Decisão 103: kcal, proteína, carboidrato e gordura de uma refeição comida, numa linha só. */
function macrosLinha(x) {
  const g = (v) => (v === null || v === undefined ? "—" : nf(v));
  return html`<span class="macros-linha"><strong>${nf(x.kcal)} kcal</strong><span>P ${g(x.proteinaG)} g</span><span>C ${g(x.carboidratoG)} g</span><span>G ${g(x.gorduraG)} g</span></span>`;
}

/**
 * Aviso do resto do dia (decisões 74 e 89): o ajuste é só uma sugestão. Mostra também quanto o dia fecha acima ou
 * abaixo da meta se a pessoa seguir o plano normal; isso entra no resumo do dia e da semana.
 */
function avisoRestoDoDia(rd) {
  if (!rd) return "";
  // Decisões 118 e 120: uma linha só. A meta do dia já conta o treino (ou o descanso) e as porções já vêm ajustadas.
  const t = Math.round(rd.treinoKcal ?? 0);
  const partes = [];
  if (rd.respostaTreino && t !== 0) partes.push(`Meta de hoje: ${nf(rd.metaDoDia)} kcal (${nf(Math.abs(t))} ${t > 0 ? "acima" : "abaixo"} da média da semana, pelo ${rd.respostaTreino === "treinei" ? "treino de hoje" : "descanso"}).`);
  if (rd.metaAlcancada) partes.push("Meta de calorias de hoje alcançada.");
  else if (rd.ajustado) partes.push("Porções do que falta ajustadas para hoje.");
  return partes.length ? html`<p class="aviso info curto">${partes.join(" ")}</p>` : "";
}

/**
 * Trilha do dia (decisão 118): barra horizontal com uma casa por refeição do plano. Cada refeição marcada (ou
 * registrada com o que foi comido) enche uma casa, e a seta ▶ anda até a última feita.
 */
function trilhaDoDia(pr) {
  const n = pr.refeicoes.length;
  if (n === 0) return "";
  const feitas = pr.refeicoes.map((r) => r.marcada !== null || r.substituida);
  const total = feitas.filter(Boolean).length;
  const ultima = feitas.lastIndexOf(true);
  const curto = (nome) => nome.split(" ")[0];
  return html`
    <div class="trilha-dia" role="img" aria-label="${total} de ${n} refeições feitas">
      <div class="trilha-topo"><span class="pixel-num">${total}/${n}</span><span class="suave">refeições</span>
        ${total === n ? html`<span class="trilha-fim">${icone("bandeira", 14)} dia completo</span>` : ""}</div>
      <ol class="trilha" style="--casas:${n}">
        ${pr.refeicoes.map((r, i) => html`
          <li class="casa ${feitas[i] ? "feita" : ""} ${i === ultima ? "atual" : ""}">
            <span class="casa-bloco" aria-hidden="true"></span><small>${curto(r.nome)}</small>
          </li>`)}
      </ol>
    </div>`;
}

/**
 * Quantidade sempre na medida caseira quando o alimento tem uma (decisão 67): "2 unidades", "1½ concha média",
 * ou "1,3 unidade (65 g)" quando a porção não cai numa meia medida. Sem medida, em gramas.
 */
function quantidadeTexto(i, medidas) {
  const m = i.tacoId ? medidas[String(i.tacoId)] : null;
  if (m && i.quantidade) {
    const q = i.quantidade / m.gramas;
    const nome = q > 1 ? m.plural : m.singular;
    if (Math.abs(q * 2 - Math.round(q * 2)) < 1e-9) {
      const inteiro = Math.floor(q);
      const meio = q - inteiro >= 0.5;
      return `${inteiro === 0 ? "½" : `${inteiro}${meio ? "½" : ""}`} ${nome}`;
    }
    return `${nf(q, 1)} ${nome} (${nf(i.quantidade)} ${m.ml ? "ml" : "g"})`;
  }
  return i.quantidade ? `${nf(i.quantidade)} ${i.unidade ?? "g"}` : "";
}

/** Texto neutro dos avisos de uma refeição que ficou longe das opções da dieta (decisão 77). Os números vêm do servidor. */
function textoAvisosRefeicao(c) {
  const partes = [];
  if (c.avisos.includes("muito_acima")) partes.push(`Esta refeição ficou bem acima das opções da sua dieta (que vão até ${nf(c.maiorKcal)} kcal). As próximas refeições diminuem para compensar.`);
  if (c.avisos.includes("muito_abaixo")) partes.push(`Esta refeição ficou bem abaixo das opções da sua dieta (a partir de ${nf(c.menorKcal)} kcal). As próximas refeições aumentam para compensar.`);
  if (c.avisos.includes("pouca_proteina")) partes.push(`Tem pouca proteína perto das opções da dieta (a de menos proteína tem ${nf(c.menorProteinaG)} g).`);
  return partes.join(" ");
}

/** Converte gramas para a medida caseira do alimento (no passo dela, mínimo um passo), ou mantém em gramas. */
function valorNaMedida(gramas, m) {
  if (!m) return Math.round(gramas);
  return Math.max(Math.round(gramas / m.gramas / m.passo) * m.passo, m.passo);
}

/**
 * Editor de uma refeição comida (decisões 63 e 77): quantidades em medidas caseiras (ou gramas), trocar um alimento
 * por outro da TACO (ovo cozido por ovo frito), tirar e acrescentar. A prévia (calorias, proteína e aviso quando fica
 * longe das opções da dieta) é calculada no servidor.
 */
/** "ovos (≈ 100 g)" para a quantidade atual de um item do editor; sem medida caseira, "g". */
function textoMedida(i) {
  if (!i.medida) return "g";
  // Bebida com 1 medida: o nome já diz o tamanho ("xícara de café (50 ml)"), sem repetir.
  if (i.medida.ml && numero(i.valor) === 1) return i.medida.singular;
  return `${numero(i.valor) > 1 ? i.medida.plural : i.medida.singular} (≈ ${nf((numero(i.valor) || 0) * i.medida.gramas)} ${i.medida.ml ? "ml" : "g"})`;
}

function editorRefeicao(caixa, base, medidas, salvar, previa = null, aoAdicionarAoCardapio = null) {
  const itens = base
    .filter((i) => i.tacoId)
    .map((i) => {
      // Decisão 67: sempre na medida caseira, mesmo quando a porção salva não cai numa meia medida.
      const m = medidas[String(i.tacoId)];
      return { tacoId: i.tacoId, nome: i.alimento, medida: m ?? null, valor: m ? Math.round((i.quantidade / m.gramas) * 100) / 100 : i.quantidade };
    });
  const lista = () =>
    itens
      .map((i) => ({ i, v: numero(i.valor) }))
      .filter(({ v }) => v > 0)
      .map(({ i, v }) => ({ tacoId: i.tacoId, quantidade: i.medida ? v * i.medida.gramas : v, apelido: i.nome }));
  let trocando = null;
  const atualizarPrevia = aoParar(async () => {
    const alvo = caixa.querySelector(".previa-refeicao");
    if (!previa || !alvo) return;
    const l = lista();
    if (l.length === 0) {
      alvo.innerHTML = "";
      return;
    }
    try {
      const r = await previa(l);
      const c = r.comparacao;
      alvo.innerHTML = html`
        <p class="suave">Esta refeição: <strong>${nf(r.kcal)} kcal</strong> · ${nf(r.proteinaG)} g de proteína
          <small>(opções da dieta: ${c.menorKcal === c.maiorKcal ? `${nf(c.maiorKcal)} kcal` : `${nf(c.menorKcal)} a ${nf(c.maiorKcal)} kcal`})</small></p>
        ${c.avisos.length ? html`<p class="aviso atencao pequeno" role="status">${textoAvisosRefeicao(c)}</p>` : ""}
        ${r.boa && aoAdicionarAoCardapio ? html`<div class="cardapio-novo">
            <p>Esta refeição ficou boa para a sua dieta. Quer que ela entre no cardápio fixo?</p>
            <label>No lugar de
              <select id="opcaoTroca" aria-label="Opção do cardápio que será trocada">${r.opcoes.map((o) => html`<option value="${o.numero}"${o.numero === (r.marcada ?? r.opcoes[0]?.numero) ? " selected" : ""}>${o.nome} (${nf(o.kcal)} kcal)</option>`)}</select>
            </label>
            <button type="button" class="botao pequeno" id="adicionarCardapio">Adicionar ao cardápio fixo</button>
            <p class="aviso erro" role="alert" hidden></p>
          </div>` : ""}`;
      alvo.querySelector("#adicionarCardapio")?.addEventListener("click", async (ev) => {
        const botao = ev.currentTarget;
        const erroBox = alvo.querySelector(".cardapio-novo .aviso.erro");
        botao.disabled = true;
        try {
          await aoAdicionarAoCardapio(l, Number(alvo.querySelector("#opcaoTroca").value));
        } catch (e) {
          mostrarErro(erroBox, e);
          botao.disabled = false;
        }
      });
    } catch {
      alvo.innerHTML = "";
    }
  });
  const desenhar = () => {
    caixa.hidden = false;
    caixa.innerHTML = html`
      <ul class="editor-itens">
        ${itens.map((i, n) => html`
          <li>
            ${trocando === n
              ? html`<span class="com-busca-linha troca"><input type="text" value="${i.nome.split(/[ ,]/)[0]}" aria-label="Trocar ${i.nome} por" data-trocar-busca="${n}"></span>`
              : html`<span class="nome-item">${i.nome}
                  <button type="button" class="link pequeno" data-trocar="${n}" aria-label="Trocar ${i.nome} por outro alimento">Trocar</button></span>`}
            <span class="porcao">
              <input type="number" min="0" step="${i.medida ? i.medida.passo : 5}" inputmode="decimal" value="${i.valor}" data-n="${n}" aria-label="Quantidade de ${i.nome}">
              <span class="medida">${textoMedida(i)}</span>
              <button type="button" class="tirar" data-tirar="${n}" aria-label="Tirar ${i.nome}" title="Tirar">✕</button>
            </span>
          </li>`)}
      </ul>
      <div class="com-busca-linha"><input type="text" placeholder="+ adicionar alimento (ex.: ovo cozido)" aria-label="Adicionar alimento" id="buscaNovo"></div>
      <div class="previa-refeicao" aria-live="polite"></div>
      <p class="aviso erro" role="alert" hidden></p>
      <div class="acoes esquerda">
        <button type="button" class="botao pequeno" id="salvarRefeicao">Salvar o que comi</button>
        <button type="button" class="botao secundario pequeno" id="cancelarRefeicao">Cancelar</button>
      </div>`;
    caixa.querySelectorAll("input[data-n]").forEach((inp) =>
      inp.addEventListener("input", () => {
        const item = itens[Number(inp.dataset.n)];
        item.valor = inp.value;
        // O texto da medida acompanha a quantidade digitada ("2 ovos (≈ 100 g)").
        const rotulo = inp.parentElement.querySelector(".medida");
        if (rotulo) rotulo.textContent = textoMedida(item);
        atualizarPrevia();
      }),
    );
    caixa.querySelectorAll("[data-tirar]").forEach((b) =>
      b.addEventListener("click", () => {
        itens.splice(Number(b.dataset.tirar), 1);
        trocando = null;
        desenhar();
      }),
    );
    caixa.querySelectorAll("[data-trocar]").forEach((b) =>
      b.addEventListener("click", () => {
        trocando = Number(b.dataset.trocar);
        desenhar();
      }),
    );
    const busca = caixa.querySelector("[data-trocar-busca]");
    if (busca) {
      const n = Number(busca.dataset.trocarBusca);
      // Troca o alimento mantendo mais ou menos os mesmos gramas, convertidos para a medida do novo alimento.
      ligarBuscaTaco(busca, (a) => {
        const velho = itens[n];
        const gramas = velho.medida ? (numero(velho.valor) || 0) * velho.medida.gramas : numero(velho.valor);
        const m = medidas[String(a.id)] ?? null;
        itens[n] = { tacoId: a.id, nome: a.nome, medida: m, valor: valorNaMedida(gramas > 0 ? gramas : 100, m) };
        trocando = null;
        desenhar();
      });
      busca.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          trocando = null;
          desenhar();
        }
      });
      busca.focus();
      busca.select();
      busca.dispatchEvent(new Event("input", { bubbles: true }));
    }
    ligarBuscaTaco(caixa.querySelector("#buscaNovo"), (a) => {
      const m = medidas[String(a.id)];
      itens.push({ tacoId: a.id, nome: a.nome, medida: m ?? null, valor: m ? 1 : 100 });
      desenhar();
    });
    caixa.querySelector("#cancelarRefeicao").addEventListener("click", () => {
      caixa.hidden = true;
      caixa.innerHTML = "";
    });
    const botao = caixa.querySelector("#salvarRefeicao");
    botao.addEventListener("click", async () => {
      const l = lista();
      const caixaErro = caixa.querySelector(".aviso.erro");
      if (l.length === 0) return mostrarErro(caixaErro, new Error("Informe pelo menos um alimento com quantidade."));
      botao.disabled = true;
      try {
        await salvar(l);
      } catch (e) {
        mostrarErro(caixaErro, e);
        botao.disabled = false;
      }
    });
    atualizarPrevia();
  };
  desenhar();
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "2026-11-24" → "24 de novembro" */
const dataExtenso = (iso) => `${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;

/** Mini gráfico do peso dos últimos 30 dias (decisão 60). Só desenha; os pontos vêm do servidor. */
function graficoPeso(pesos) {
  if (!pesos || pesos.length < 2) return html`<p class="suave dica">Registre o peso por alguns dias para ver a linha.</p>`;
  const kgs = pesos.map((x) => x.kg);
  const min = Math.min(...kgs) - 0.5;
  const max = Math.max(...kgs) + 0.5;
  const pontos = pesos
    .map((x, i) => `${((i / (pesos.length - 1)) * 200).toFixed(1)},${(56 - ((x.kg - min) / (max - min)) * 52).toFixed(1)}`)
    .join(" ");
  return html`<svg class="mini-grafico" viewBox="0 0 200 60" preserveAspectRatio="none" role="img"
    aria-label="Peso de ${nf(kgs[0], 1)} a ${nf(kgs.at(-1), 1)} kg nos últimos dias"><polyline points="${pontos}"></polyline></svg>`;
}
