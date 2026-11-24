// Dia a dia (SPEC 6): painel, check-in, "algo mudou", detalhar o dia e registrar peso.
// A tela só mostra e envia: o servidor (motor) calcula gasto, ingestão, saldo e projeção.
import { kcalDaPorcao, ligarBuscaTaco, tacoInstalada } from "./alimentos.js";
import { aoParar, api, dataBr, DIAS_SEMANA, html, mostrarErro, nf, NOME_TIPO, numero, SEMAFORO } from "./ui.js";

const STATUS = {
  confirmado: { rotulo: "Confirmado", classe: "ok" },
  alterado: { rotulo: "Alterado", classe: "ok" },
  pendente: { rotulo: "Falta detalhar", classe: "atencao" },
  presumido: { rotulo: "Presumido", classe: "" },
};

const diaSemana = (iso) => DIAS_SEMANA[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7];
const nomeDoDia = (iso, hoje) => (iso === hoje ? "Hoje" : `${diaSemana(iso)}, ${dataBr(iso).slice(0, 5)}`);

/** Saldo em palavras neutras (SPEC 6.7): positivo adianta, negativo atrasa. */
function textoSaldo(saldo) {
  if (saldo === null || saldo === undefined) return "—";
  const v = Math.round(saldo);
  if (v === 0) return "no plano";
  return v > 0 ? `adiantou ${nf(v)} kcal` : `atrasou ${nf(-v)} kcal`;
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

export async function telaPainel(alvo, irPara) {
  const p = await api("painel");
  const h = p.hojeDia;
  const s = SEMAFORO[p.semaforo.cor];
  const proj = p.projecao;
  const ritmo = p.ritmoReal;

  const avisos = p.avisos.map((a) => {
    switch (a.tipo) {
      case "detalhar":
        return html`<li><span>${nomeDoDia(a.data, p.hoje)}: algo mudou e ainda falta detalhar (prazo até o fim de ${dataBr(a.prazo).slice(0, 5)}).</span>
          <a class="botao pequeno" href="#/dia/${a.data}">Detalhar</a></li>`;
      case "sem_detalhes":
        return html`<li><span>${nomeDoDia(a.data, p.hoje)}: alteração sem detalhes. Esse dia fica fora do saldo até ser detalhado.</span>
          <a class="botao secundario pequeno" href="#/dia/${a.data}">Detalhar</a></li>`;
      case "confirmar_ingestao":
        return html`<li><span>${nomeDoDia(a.data, p.hoje)}: a ingestão registrada ficou muito baixa. Foi isso mesmo?</span>
          <a class="botao pequeno" href="#/dia/${a.data}">Conferir</a></li>`;
      case "presumidos_seguidos":
        return html`<li><span>Faz ${a.quantidade} dias que nada é registrado. Esses dias seguiram o plano? Confira abaixo.</span></li>`;
      default:
        return "";
    }
  });

  alvo.innerHTML = html`
    ${avisos.length ? html`<section class="cartao avisos"><h2>Pendências</h2><ul class="itens">${avisos}</ul></section>` : ""}

    <section class="cartao" id="hoje">
      <div class="topo-cartao">
        <h1>Hoje <span class="suave">· ${diaSemana(p.hoje)}, ${dataBr(p.hoje)} · ${NOME_TIPO[h.tipo]}</span></h1>
        <span class="etiqueta ${STATUS[h.status].classe}">${h.status === "presumido" ? "Ainda não registrado" : STATUS[h.status].rotulo}</span>
      </div>
      <dl class="numeros compacto">
        <div><dt>Meta de calorias</dt><dd>${nf(p.metaCalorica)} kcal</dd></div>
        <div><dt>Seu plano alimentar</dt><dd>${nf(h.planoKcal)} kcal</dd></div>
        <div><dt>Treino planejado</dt><dd class="texto">${h.treinos.length ? h.treinos.map((t) => `${t.nome} (${t.minutos} min)`).join("; ") : "Nenhum"}</dd></div>
        ${h.fechamento ? html`<div><dt>Saldo de hoje</dt><dd>${textoSaldo(h.fechamento.saldo)}</dd></div>` : ""}
      </dl>
      <div class="acoes esquerda" id="acoesHoje">
        <button class="botao" id="segui" type="button">${h.status === "confirmado" ? "Segui o plano ✓" : "Segui o plano"}</button>
        <button class="botao secundario" id="mudou" type="button" aria-expanded="false">Algo mudou</button>
        ${h.status === "alterado" || h.status === "pendente" ? html`<a class="botao secundario" href="#/dia/${p.hoje}">Ver o que mudou</a>` : ""}
      </div>
      <div id="segundoToque" class="segundo-toque" hidden>
        <p>O que mudou? <span class="suave">(opcional)</span></p>
        <div class="acoes esquerda">
          <button class="botao secundario pequeno" data-mudou="comida" type="button">Comida</button>
          <button class="botao secundario pequeno" data-mudou="treino" type="button">Treino</button>
          <button class="botao secundario pequeno" data-mudou="ambos" type="button">Os dois</button>
          <button class="botao secundario pequeno" data-mudou="" type="button">Não sei agora</button>
        </div>
      </div>
      <div id="resultadoHoje"></div>
      ${erroBox}
    </section>

    <section class="cartao">
      <h2>Sua meta</h2>
      <div class="semaforo ${p.semaforo.cor}">
        <div class="semaforo-topo"><span class="luz" aria-hidden="true"></span><strong>${s.titulo}</strong>: ${s.texto}</div>
      </div>
      <dl class="numeros">
        <div><dt>Meta</dt><dd>${nf(p.meta.pesoAlvoKg, 1)} kg</dd>
          <small>${p.meta.metaAtingida ? "meta atingida" : `até ${dataBr(p.meta.dataAlvo)} · déficit de ${nf(p.meta.deficitDiario)} kcal/dia`}</small></div>
        <div><dt>Ritmo real</dt>
          <dd>${ritmo ? `${ritmo.kgPorSemana <= 0 ? "−" : "+"}${nf(Math.abs(ritmo.kgPorSemana), 2)} kg/sem` : "—"}</dd>
          <small>${ritmo ? `${nf(Math.abs(ritmo.percentualPorSemana), 2)}% do peso por semana` : "precisa de mais registros de peso"}</small></div>
        <div><dt>Projeção de chegada</dt>
          <dd>${proj.tipo === "data" ? dataBr(proj.data) : proj.tipo === "atingida" ? "Atingida" : "—"}</dd>
          <small>${proj.tipo === "data" ? `em ${nf(proj.dias)} dias, no ritmo real` : proj.tipo === "sem_queda" ? "o peso não está caindo no ritmo atual" : proj.tipo === "atingida" ? "o peso tendência chegou ao alvo" : "dados insuficientes por enquanto"}</small></div>
        <div><dt>Saldo da semana</dt><dd>${textoSaldo(p.saldoSemana)}</dd><small>dias fechados desde segunda</small></div>
      </dl>
    </section>

    <section class="cartao">
      <h2>Peso</h2>
      <form id="formPeso" class="linha" novalidate>
        <label class="campo curto">Peso de hoje (kg)
          <input type="number" name="kg" inputmode="decimal" min="1" step="0.1" value="${p.peso.registradoHoje ? p.peso.ultimoRegistro.kg : ""}" required>
        </label>
        <button class="botao secundario" type="submit">${p.peso.registradoHoje ? "Atualizar" : "Registrar"}</button>
      </form>
      <p class="suave dica">${p.peso.tendencia ? `Peso tendência (média dos últimos dias): ${nf(p.peso.tendencia.kg, 1)} kg.` : ""}
        ${p.peso.ultimoRegistro ? `Último registro: ${nf(p.peso.ultimoRegistro.kg, 1)} kg em ${dataBr(p.peso.ultimoRegistro.data)}.` : ""}
        O peso do dia oscila; o app usa a média para não se assustar com um dia isolado.</p>
      <p class="aviso erro" role="alert" hidden id="erroPeso"></p>
    </section>

    <section class="cartao">
      <h2>Últimos dias</h2>
      <ul class="itens dias-lista">
        ${p.dias.map((d) => html`
          <li>
            <a href="#/dia/${d.data}"><strong>${nomeDoDia(d.data, p.hoje)}</strong></a>
            <span class="etiqueta ${STATUS[d.status].classe}">${d.semDetalhes ? "Sem detalhes" : d.data === p.hoje && d.status === "presumido" ? "Em andamento" : STATUS[d.status].rotulo}</span>
            <span class="saldo">${d.status === "pendente" ? "fora do saldo" : textoSaldo(d.saldo)}</span>
          </li>`)}
      </ul>
      <p class="suave dica">Dia presumido é o dia sem nenhum registro: o app considera que você seguiu o plano, mas ele nunca conta como adiantado.</p>
    </section>`;

  // ----- ações de hoje -----
  const cartaoHoje = alvo.querySelector("#hoje");
  const mostrarResultado = (r, data) => {
    const caixa = alvo.querySelector("#resultadoHoje");
    caixa.innerHTML = resultadoHtml(r, data);
    ligarConfirmacao(caixa, data, () => irPara("/"));
  };
  alvo.querySelector("#segui").addEventListener("click", (ev) =>
    enviando(cartaoHoje, ev.currentTarget, async () => {
      const r = await api("dia/segui", { body: { data: p.hoje } });
      if (r.tipo === "requer_confirmacao") return mostrarResultado(r, p.hoje);
      irPara("/");
    }),
  );
  const botaoMudou = alvo.querySelector("#mudou");
  botaoMudou.addEventListener("click", () => {
    const toque = alvo.querySelector("#segundoToque");
    toque.hidden = !toque.hidden;
    botaoMudou.setAttribute("aria-expanded", String(!toque.hidden));
  });
  alvo.querySelectorAll("[data-mudou]").forEach((b) =>
    b.addEventListener("click", () =>
      enviando(cartaoHoje, b, async () => {
        await api("dia/algo-mudou", { body: { data: p.hoje, oQueMudou: b.dataset.mudou || null } });
        alvo.querySelector("#segundoToque").innerHTML = html`
          <p>Anotado. Você pode detalhar agora ou até o fim de amanhã; enquanto isso, hoje fica fora do saldo.</p>
          <div class="acoes esquerda"><a class="botao" href="#/dia/${p.hoje}">Detalhar agora</a>
          <a class="botao secundario" href="#/">Depois</a></div>`;
      }),
    ),
  );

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
    <p>Comeu ${nf(r.ingestao)} kcal; gasto estimado de ${nf(r.gastoReal)} kcal antes da digestão. Saldo do dia: ${textoSaldo(r.saldo)}.
    ${r.limitadoAZero ? "Como o dia foi presumido, o saldo positivo não conta." : ""}</p></div>`;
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
  const vazio = () => ({ alimento: "", quantidade: "", unidade: "g", kcal: "", tacoId: null });
  const deRegistro = (i) => ({
    alimento: i.alimento, quantidade: i.quantidade ?? "", unidade: i.unidade ?? "", kcal: i.kcal,
    tacoId: null, // itens já salvos voltam como texto; as calorias gravadas são mantidas
  });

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
          <td><input type="text" data-k="${chave}" data-i="${ii}" data-c="alimento" value="${i.alimento}" placeholder="ex.: arroz branco" aria-label="Alimento">
            ${i.tacoId ? html`<span class="etiqueta ok" title="Calorias da tabela TACO">TACO</span>` : ""}</td>
          <td><input type="number" min="0" step="any" inputmode="decimal" data-k="${chave}" data-i="${ii}" data-c="quantidade" value="${i.quantidade}" aria-label="Quantidade"></td>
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
        ${d.fechamento ? html`<p class="suave">Situação atual: comeu ${nf(d.fechamento.ingestao)} kcal · saldo ${textoSaldo(d.fechamento.saldo)}.</p>` : ""}

        <h2>Comida</h2>
        ${comTaco ? html`<p class="suave dica">Ao trocar uma refeição, digite o alimento e escolha na lista da TACO, ou informe as calorias à mão.</p>` : ""}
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
        ${treinos.length === 0 ? html`<p class="suave">Nenhum treino planejado para esse dia.</p>` : ""}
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
        if (it.tacoId && inp.dataset.c === "quantidade") recalcular(it, inp);
        if (it.tacoId && inp.dataset.c === "alimento") {
          it.tacoId = null;
          const linha = inp.closest("tr");
          linha.classList.remove("da-taco");
          linha.querySelector(".etiqueta")?.remove();
          linha.querySelectorAll("[data-c=unidade], [data-c=kcal]").forEach((x) => x.removeAttribute("readonly"));
        }
      });
      if (comTaco && inp.dataset.c === "alimento") {
        ligarBuscaTaco(inp, async (a) => {
          const it = item();
          const qtd = numero(it.quantidade) > 0 && it.unidade === "g" ? it.quantidade : 100;
          Object.assign(it, { tacoId: a.id, alimento: a.nome, unidade: "g", quantidade: qtd });
          it.kcal = await kcalDaPorcao(a.id, numero(qtd));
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
    item.kcal = await kcalDaPorcao(item.tacoId, numero(item.quantidade));
    const campo = inp.closest("tr")?.querySelector("[data-c=kcal]");
    if (campo) campo.value = item.kcal;
  }, 250);

  const itemVazio = (i) => !String(i.alimento).trim() && numero(i.quantidade) === null && numero(i.kcal) === null;
  const envioItem = (i) =>
    i.tacoId
      ? { tacoId: i.tacoId, quantidade: numero(i.quantidade) }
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
      if (t.modo === "duracao") ajustes.push({ tipo: "feito", treinoPlanejadoId: t.planejado.id, minutos: t.minutos });
      if (t.modo === "nao_feito") ajustes.push({ tipo: "nao_feito", treinoPlanejadoId: t.planejado.id });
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

