// Resumos diário, semanal e mensal (SPEC 6.6). Os números vêm prontos do servidor (motor).
import { icone } from "./pixel.js";
import { api, cap, dataBr, DIAS_SEMANA, html, nf, NOME_TIPO, SEMAFORO } from "./ui.js";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const STATUS = { confirmado: "Confirmado", alterado: "Alterado", pendente: "Falta detalhar", presumido: "Presumido" };

// Navegação entre datas (só aritmética de calendário; regras ficam no servidor).
const mais = (iso, dias) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const mesMais = (mes, n) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const diaSemana = (iso) => DIAS_SEMANA[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7];
const nomeMes = (mes) => `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`;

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

/** Nomes das escolhas da semana (bloco E, decisão 81). */
const NOME_ESCOLHA = { estender: "mudar a data", redistribuir: "manter a data", manter: "manter o plano", usar_margem: "usar parte da margem" };

/** Explicação do déficit e do superávit, mostrada nos resumos (decisões 78 e 79). */
const EXPLICA_SALDO = html`<details class="explica">
  <summary>O que é déficit e superávit?</summary>
  <ul>
    <li><strong>Déficit</strong>: você comeu menos do que o corpo gastou. É o que faz o peso descer.</li>
    <li><strong>Superávit</strong>: você comeu mais do que o corpo gastou.</li>
  </ul>
  <p>O <strong>planejado</strong> é o déficit por dia que leva ao peso-alvo na data escolhida. Quando o déficit fica
    abaixo do planejado, a chegada fica um pouco mais longe; acima, um pouco mais perto. Embaixo aparece quantos dias
    isso muda na data. O gasto é uma estimativa.</p>
</details>`;

/** Impacto na data em palavras neutras (SPEC 6.5 e 6.7). */
function textoImpacto(dias) {
  if (dias === null || dias === undefined) return "—";
  const v = Math.round(dias * 10) / 10;
  if (v === 0) return "sem mudança na data";
  return `a meta chega ${nf(Math.abs(v), 1)} dia${Math.abs(v) >= 2 ? "s" : ""} mais ${v > 0 ? "perto" : "longe"}`;
}

/** Cor com que o dia fechou (decisão 100), pela distância entre o que foi comido e a meta. */
const COR_DO_DIA = {
  verde: "Dia no verde: na meta ou perto dela",
  amarelo: "Dia no amarelo: um pouco longe da meta",
  vermelho: "Dia no vermelho: longe da meta",
};

/** Cor da semana (decisão 101): a mesma regra do dia, pela média por dia do que foi comido. */
const COR_DA_SEMANA = {
  verde: "Semana no verde: na meta ou perto dela",
  amarelo: "Semana no amarelo: um pouco longe da meta",
  vermelho: "Semana no vermelho: longe da meta",
};

const pct = (a, b) => (b ? `${nf((a / b) * 100)}%` : "—");

/** "faltam 20 g", "na meta" ou "5 g acima" (mesmo arredondamento para o inteiro que a barra usa). */
const textoProteina = (feito, meta) => {
  const d = Math.round(feito) - Math.round(meta);
  return d === 0 ? "na meta" : d < 0 ? `faltaram ${nf(-d)} g` : `${nf(d)} g acima`;
};

export async function telaResumos(alvo, resto) {
  const [tipoBruto, ref = ""] = resto.split("/");
  // "#/resumos" (pelo menu) vem sem o tipo: mostra a semana e marca a aba dela.
  const tipo = tipoBruto || "semana";
  const abas = html`
    <div class="abas" role="tablist">
      <a role="tab" class="aba" href="#/resumos/dia" aria-selected="${tipo === "dia"}">Dia</a>
      <a role="tab" class="aba" href="#/resumos/semana" aria-selected="${tipo === "semana"}">Semana</a>
      <a role="tab" class="aba" href="#/resumos/mes" aria-selected="${tipo === "mes"}">Mês</a>
    </div>`;
  try {
    if (tipo === "dia") return await telaDiario(alvo, abas, ref);
    if (tipo === "mes") return await telaMensal(alvo, abas, ref);
    return await telaSemanal(alvo, abas, ref);
  } catch (e) {
    alvo.innerHTML = html`<section class="cartao resumo"><h1>Resumos</h1>${abas}
      <p class="aviso erro">${e.message}</p>
      <p><a href="#/resumos/${tipo}">Voltar ao período atual</a></p></section>`;
  }
}

const navegacao = (titulo, anterior, proximo, podeAvancar) => html`
  <div class="navegacao-periodo">
    <a class="botao secundario pequeno" href="${anterior}" aria-label="Período anterior">‹</a>
    <h2>${titulo}</h2>
    ${podeAvancar ? html`<a class="botao secundario pequeno" href="${proximo}" aria-label="Próximo período">›</a>` : html`<span class="botao secundario pequeno" aria-disabled="true">›</span>`}
  </div>`;

// ---------- Diário ----------

async function telaDiario(alvo, abas, data) {
  const r = await api(`resumo/dia${data ? `?data=${data}` : ""}`);
  const n = r.numeros;
  const s = SEMAFORO[r.semaforo];
  alvo.innerHTML = html`
    <section class="cartao resumo">
      <h1>Resumos</h1>
      ${abas}
      ${navegacao(`${r.data === r.hoje ? "Hoje" : diaSemana(r.data)}, ${dataBr(r.data)}`, `#/resumos/dia/${mais(r.data, -1)}`, `#/resumos/dia/${mais(r.data, 1)}`, r.data < r.hoje)}
      <p class="suave">${cap(NOME_TIPO[r.tipo])} · ${r.semDetalhes ? "alteração sem detalhes" : STATUS[r.status]}${r.estimativa ? " · com estimativa" : ""}
        · semáforo da semana: <span class="ponto ${r.semaforo}" aria-hidden="true"></span> ${s.titulo}</p>

      ${r.emAndamento ? html`<p class="aviso info">O dia ainda está em andamento. Os números aparecem quando você registrar algo ou quando o dia acabar.</p>` : ""}
      ${r.status === "pendente" ? html`<p class="aviso atencao">Algo mudou e falta detalhar. Até lá, o dia fica fora da conta. <a href="#/dia/${r.data}">Detalhar</a></p>` : ""}

      <h2>${icone("maca")}Dieta</h2>
      <dl class="numeros quatro">
        ${n ? html`<div><dt>${icone("moeda")}Comeu</dt><dd>${nf(n.ingestao)} kcal</dd><small>meta do dia: ${nf(r.metaCalorica)} kcal<br>${Math.round(n.comeuMenosMeta) > 0 ? `${nf(n.comeuMenosMeta)} kcal acima` : Math.round(n.comeuMenosMeta) < 0 ? `${nf(-n.comeuMenosMeta)} kcal abaixo` : "na meta"}</small></div>
        <div><dt>Gastou (estimado)</dt><dd>${nf(n.gastoTotal)} kcal</dd></div>` : ""}
        <div><dt>${icone("frango")}Proteína</dt><dd>${r.proteina.registrado ? `${nf(r.proteina.consumidaG)} g` : "—"}</dd>
          <small>${r.proteina.registrado ? html`meta do dia: ${nf(r.proteina.metaG)} g<br>${textoProteina(r.proteina.consumidaG, r.proteina.metaG)}` : html`meta do dia: ${nf(r.proteina.metaG)} g<br>nenhuma refeição marcada`}</small></div>
        ${n ? html`<div><dt>${icone("bandeira")}Resultado do dia</dt><dd>${textoDeficit(n.deficitFeito)}</dd>
          <small class="cor-do-dia"><span class="ponto ${n.cor}" aria-hidden="true"></span>${COR_DO_DIA[n.cor]}</small></div>` : ""}
      </dl>
      ${n ? EXPLICA_SALDO : ""}

      <h2>${icone("haltere")}Treino</h2>
      <dl class="numeros compacto">
        <div><dt>Na semana</dt><dd class="texto">${r.treinos.planejados.length ? r.treinos.planejados.map((t) => `${t.nome} (${t.vezesPorSemana}x)`).join("; ") : "Nenhum"}</dd>
          <small>${nf(r.treinos.kcalPrevista)} kcal de treino em média por dia</small>
          <p class="checagem-treino">${r.treinos.realizados === null ? (r.status === "pendente" ? "Falta detalhar" : "Sem resposta (conta a média)") : r.treinos.realizados.length ? `✓ Treinou: ${r.treinos.realizados.map((t) => t.nome).join(", ")}` : "Descanso"}</p></div>
        ${r.treinos.realizados && r.treinos.realizados.length > 1 ? html`<div><dt>Segundo treino</dt><dd class="texto">${r.treinos.realizados.slice(1).map((t) => `${t.nome} (${t.minutos} min)`).join("; ")}</dd>
          <small>${nf(r.treinos.kcalReal)} kcal de treino no dia</small></div>` : ""}
      </dl>
      <div class="acoes esquerda"><a class="botao secundario" href="#/dia/${r.data}">Ver ou corrigir este dia</a></div>

      <h2>Resumo do dia</h2>
      ${r.feedback.length ? html`<ul class="feedback-dia">${r.feedback.map((f) => html`<li>${f}</li>`)}</ul>` : html`<p class="suave">Ainda não há o que resumir: registre as refeições ou o treino.</p>`}
    </section>`;
}

// ---------- Semanal ----------

async function telaSemanal(alvo, abas, data) {
  const r = await api(`resumo/semana${data ? `?data=${data}` : ""}`);
  const t = r.treinos;
  const a = r.aderencia;
  const s = SEMAFORO[r.semaforo];
  const comeu = r.medias.ingestao;
  // Proteína em média por dia, nos dias com refeição marcada (como a janela do dia).
  const np = r.proteina.dias.length;
  const protDia = np ? r.proteina.consumidaG / np : null;
  const metaProtDia = np ? r.proteina.metaG / np : null;
  const protPorDia = new Map(r.proteina.dias.map((p) => [p.data, p]));
  const difKcal = comeu === null ? 0 : Math.round(comeu - r.metaCalorica);
  alvo.innerHTML = html`
    <section class="cartao resumo">
      <h1>Resumos</h1>
      ${abas}
      ${navegacao(`Semana de ${dataBr(r.segunda).slice(0, 5)} a ${dataBr(r.domingo)}`, `#/resumos/semana/${mais(r.segunda, -7)}`, `#/resumos/semana/${mais(r.segunda, 7)}`, r.domingo < r.hoje)}
      <p class="suave">${a.registrados} de ${a.dias} dia${a.dias === 1 ? "" : "s"} registrado${a.registrados === 1 ? "" : "s"}${a.pendentes ? ` · ${a.pendentes} falta${a.pendentes === 1 ? "" : "m"} detalhar` : ""}
        · semáforo da meta: <span class="ponto ${r.semaforo}" aria-hidden="true"></span> ${s.titulo}</p>

      <h2>${icone("maca")}Dieta</h2>
      <dl class="numeros quatro">
        <div><dt>${icone("moeda")}Comeu</dt><dd>${comeu === null ? "—" : `${nf(comeu)} kcal`}</dd>
          <small>média por dia · meta: ${nf(r.metaCalorica)} kcal${comeu === null ? "" : html`<br>${difKcal > 0 ? `${nf(difKcal)} kcal acima` : difKcal < 0 ? `${nf(-difKcal)} kcal abaixo` : "na meta"}`}</small></div>
        <div><dt>Gastou (estimado)</dt><dd>${r.medias.gasto === null ? "—" : `${nf(r.medias.gasto)} kcal`}</dd><small>média por dia</small></div>
        <div><dt>${icone("frango")}Proteína</dt><dd>${protDia === null ? "—" : `${nf(protDia)} g`}</dd>
          <small>${protDia === null ? "nenhuma refeição marcada" : html`média por dia · meta: ${nf(metaProtDia)} g<br>${textoProteina(protDia, metaProtDia)}`}</small></div>
        <div><dt>${icone("bandeira")}Resultado da semana</dt><dd>${textoDeficit(r.deficitDoPeriodo?.feito)}</dd>
          ${r.cor ? html`<small class="cor-do-dia"><span class="ponto ${r.cor}" aria-hidden="true"></span>${COR_DA_SEMANA[r.cor]}</small>` : html`<small>nenhum dia fechado ainda</small>`}</div>
      </dl>
      ${r.deficitDoPeriodo ? EXPLICA_SALDO : ""}

      <h2>${icone("haltere")}Treino</h2>
      <dl class="numeros compacto">
        <div><dt>Planejados</dt><dd class="texto">${t.planejados ? `${t.feitos} de ${t.planejados} feitos` : "Nenhum até agora"}</dd>
          ${t.naoFeitos || t.trocados ? html`<small>${[t.naoFeitos ? `${t.naoFeitos} não feito${t.naoFeitos > 1 ? "s" : ""}` : "", t.trocados ? `${t.trocados} trocado${t.trocados > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}</small>` : ""}</div>
        ${t.extras ? html`<div><dt>Extras</dt><dd class="texto">${t.extras} treino${t.extras > 1 ? "s" : ""} a mais</dd></div>` : ""}
      </dl>

      <h2>${icone("calendario")}Dias</h2>
      ${r.dias.length ? html`<ul class="dias-semana">
        ${r.dias.map((d) => html`<li>
          <a href="#/resumos/dia/${d.data}"><strong>${diaSemana(d.data)}, ${dataBr(d.data).slice(0, 5)}</strong>${d.status === "presumido" ? html` <span class="suave">· sem registro</span>` : ""}</a>
          <span class="resultado">${d.status === "pendente" ? html`<span class="suave">falta detalhar</span>` : html`${d.cor ? html`<span class="ponto ${d.cor}" aria-hidden="true"></span>` : ""}${textoDeficit(d.deficitFeito)}`}</span>
          <span class="suave">${protPorDia.has(d.data) ? `${nf(protPorDia.get(d.data).consumidaG)} / ${nf(protPorDia.get(d.data).metaG)} g de proteína` : ""}</span>
        </li>`)}
      </ul>` : html`<p class="suave">Nenhum dia fechado nesta semana ainda.</p>`}

      <h2>Resumo da semana</h2>
      ${r.feedback.length ? html`<ul class="feedback-dia">${r.feedback.map((f) => html`<li>${f}</li>`)}</ul>` : html`<p class="suave">Ainda não há o que resumir: registre as refeições ou o treino.</p>`}
    </section>`;
}

// ---------- Mensal ----------

async function telaMensal(alvo, abas, mes) {
  const r = await api(`resumo/mes${mes ? `?mes=${mes}` : ""}`);
  const a = r.aderencia;
  const proj = r.projecao;
  const ritmo = r.ritmoReal;
  alvo.innerHTML = html`
    <section class="cartao resumo">
      <h1>Resumos</h1>
      ${abas}
      ${navegacao(cap(nomeMes(r.mes)), `#/resumos/mes/${mesMais(r.mes, -1)}`, `#/resumos/mes/${mesMais(r.mes, 1)}`, r.ate < r.hoje)}

      <h2 class="titulo-grafico">Peso no mês</h2>
      <p class="suave dica">Pontos: peso do dia. Linha: peso tendência (média móvel), que é o que o app usa.</p>
      ${graficoPeso(r)}

      <dl class="numeros">
        <div><dt>${icone("balanca")}Peso tendência</dt><dd>${r.peso.fim === null ? "—" : `${nf(r.peso.fim, 1)} kg`}</dd>
          <small>${r.peso.variacao === null ? "dados insuficientes" : `${r.peso.variacao <= 0 ? "−" : "+"}${nf(Math.abs(r.peso.variacao), 1)} kg no mês`}</small></div>
        <div><dt>Ritmo real</dt><dd>${ritmo ? `${ritmo.kgPorSemana <= 0 ? "−" : "+"}${nf(Math.abs(ritmo.kgPorSemana), 2)} kg/sem` : "—"}</dd>
          <small>${ritmo ? `${nf(Math.abs(ritmo.percentualPorSemana), 2)}% do peso por semana` : "precisa de mais registros de peso"}</small></div>
        <div><dt>Projeção de chegada</dt><dd>${proj.tipo === "data" ? dataBr(proj.data) : proj.tipo === "atingida" ? "Atingida" : "—"}</dd>
          <small>${proj.tipo === "sem_queda" ? "o peso não está caindo no ritmo atual" : proj.tipo === "sem_subida" ? "o peso não está subindo no ritmo atual" : proj.tipo === "dados_insuficientes" ? "dados insuficientes" : `meta: ${nf(r.pesoAlvoKg, 1)} kg`}</small></div>
        <div><dt>${icone("bandeira")}Resultado do mês</dt><dd>${textoDeficit(r.deficitDoPeriodo?.feito)}</dd><small>${r.deficitDoPeriodo ? `planejado: ${textoDeficit(r.deficitDoPeriodo.planejado)} · ${textoImpacto(r.impactoDias)}` : "nenhum dia fechado ainda"}</small></div>
      </dl>
      ${EXPLICA_SALDO}

      <h2>Aderência</h2>
      <dl class="numeros compacto">
        <div><dt>Dias registrados</dt><dd>${a.registrados} de ${a.dias}</dd><small>${pct(a.registrados, a.dias)} com check-in ou detalhes</small></div>
        <div><dt>No plano ou melhor</dt><dd>${a.noPlanoOuMelhor} de ${a.contabilizados}</dd><small>dias que alcançaram o déficit planejado</small></div>
        <div><dt>Presumidos</dt><dd>${a.presumidos}</dd><small>sem nenhum registro</small></div>
        <div><dt>Sem detalhes</dt><dd>${a.pendentes}</dd><small>fora da conta</small></div>
      </dl>

      <h2>Escolhas do mês</h2>
      ${r.escolhas.length ? html`<ul class="itens">${r.escolhas.map((e) => html`<li><span>Semana até ${dataBr(e.data).slice(0, 5)} ·
        ${e.tipo === "deslize" ? "déficit abaixo do planejado" : "déficit acima do planejado"}: <strong>${NOME_ESCOLHA[e.escolhida] ?? e.escolhida}</strong>
        ${e.recomendada && e.recomendada !== e.escolhida ? html`<small class="suave">(o app recomendava: ${NOME_ESCOLHA[e.recomendada] ?? e.recomendada})</small>` : ""}</span></li>`)}</ul>`
        : html`<p class="suave">Nenhuma escolha de semana neste mês.</p>`}
    </section>`;
  ligarGrafico(alvo, r);
}

// ---------- Gráfico de peso (SVG, um eixo, com dica ao passar o mouse e tabela) ----------

const G = { largura: 720, altura: 260, esq: 48, dir: 64, topo: 16, base: 32 };

function escalas(r) {
  const valores = r.peso.serie.flatMap((s) => [s.kg, s.tendencia]).filter((v) => v !== null);
  if (valores.length === 0) return null;
  let min = Math.floor(Math.min(...valores) - 0.5);
  let max = Math.ceil(Math.max(...valores) + 0.5);
  if (max - min < 2) max = min + 2;
  const n = r.peso.serie.length;
  const x = (i) => G.esq + (n <= 1 ? 0 : (i / (n - 1)) * (G.largura - G.esq - G.dir));
  const y = (v) => G.topo + ((max - v) / (max - min)) * (G.altura - G.topo - G.base);
  const passo = Math.max(1, Math.ceil((max - min) / 4));
  const ticks = [];
  for (let v = Math.ceil(min); v <= max; v += passo) ticks.push(v);
  return { x, y, ticks, n };
}

function graficoPeso(r) {
  const e = escalas(r);
  if (!e) return html`<p class="aviso info">Nenhum peso registrado neste mês.</p>`;
  const { x, y, ticks, n } = e;
  const serie = r.peso.serie;
  const pontos = serie.map((s, i) => ({ ...s, i })).filter((s) => s.kg !== null);
  const linha = serie.map((s, i) => (s.tendencia === null ? null : `${x(i).toFixed(1)},${y(s.tendencia).toFixed(1)}`));
  // Linha quebra onde não há tendência.
  const trechos = [];
  let atual = [];
  for (const p of linha) {
    if (p === null) {
      if (atual.length) trechos.push(atual);
      atual = [];
    } else atual.push(p);
  }
  if (atual.length) trechos.push(atual);
  const ultimo = [...serie.entries()].reverse().find(([, s]) => s.tendencia !== null);
  const marcasX = serie.map((s, i) => ({ s, i })).filter(({ i }) => i === 0 || i === n - 1 || (i + 1) % 7 === 0);
  const yAlvo = y(r.pesoAlvoKg);
  const alvoVisivel = yAlvo >= G.topo && yAlvo <= G.altura - G.base;

  return html`
    <div class="grafico-peso">
      <div class="legenda" aria-hidden="true">
        <span><svg width="12" height="12"><circle cx="6" cy="6" r="4" class="g-ponto"/></svg> Peso do dia</span>
        <span><svg width="18" height="12"><line x1="1" y1="6" x2="17" y2="6" class="g-linha"/></svg> Peso tendência</span>
        ${alvoVisivel
          ? html`<span><svg width="18" height="12"><line x1="1" y1="6" x2="17" y2="6" class="g-alvo"/></svg> Meta (${nf(r.pesoAlvoKg, 1)} kg)</span>`
          : html`<span>Meta: ${nf(r.pesoAlvoKg, 1)} kg (fora da escala deste mês)</span>`}
      </div>
      <div class="grafico-area">
        <svg class="g-plot" viewBox="0 0 ${G.largura} ${G.altura}" role="img" aria-label="Gráfico do peso em ${nomeMes(r.mes)}: veja a tabela abaixo para os valores">
          ${ticks.map((v) => html`<line class="g-grade" x1="${G.esq}" x2="${G.largura - G.dir}" y1="${y(v)}" y2="${y(v)}"/>
            <text class="g-eixo" x="${G.esq - 8}" y="${y(v) + 4}" text-anchor="end">${nf(v)}</text>`)}
          ${marcasX.map(({ s, i }) => html`<text class="g-eixo" x="${x(i)}" y="${G.altura - 10}" text-anchor="middle">${dataBr(s.data).slice(0, 5)}</text>`)}
          ${alvoVisivel ? html`<line class="g-alvo" x1="${G.esq}" x2="${G.largura - G.dir}" y1="${yAlvo}" y2="${yAlvo}"/>
            <text class="g-eixo" x="${G.largura - G.dir + 6}" y="${yAlvo + 4}">meta</text>` : ""}
          ${trechos.map((t) => html`<polyline class="g-linha" points="${t.join(" ")}"/>`)}
          ${pontos.map((p) => html`<circle class="g-ponto" cx="${x(p.i)}" cy="${y(p.kg)}" r="4"/>`)}
          ${ultimo ? html`<text class="g-rotulo" x="${x(ultimo[0]) + 8}" y="${y(ultimo[1].tendencia) + 4}">${nf(ultimo[1].tendencia, 1)} kg</text>` : ""}
          <line class="g-mira" x1="0" x2="0" y1="${G.topo}" y2="${G.altura - G.base}" visibility="hidden"/>
          <rect class="g-captura" x="${G.esq}" y="${G.topo}" width="${G.largura - G.esq - G.dir}" height="${G.altura - G.topo - G.base}"/>
        </svg>
        <div class="g-dica" role="status" hidden></div>
      </div>
      <details class="tabela-grafico">
        <summary>Ver os valores em tabela</summary>
        <table class="tabela">
          <thead><tr><th>Dia</th><th>Peso do dia</th><th>Peso tendência</th></tr></thead>
          <tbody>${serie.filter((s) => s.kg !== null || s.tendencia !== null).map((s) => html`<tr>
            <td>${dataBr(s.data)}</td><td>${s.kg === null ? "—" : `${nf(s.kg, 1)} kg`}</td><td>${s.tendencia === null ? "—" : `${nf(s.tendencia, 1)} kg`}</td></tr>`)}</tbody>
        </table>
      </details>
    </div>`;
}

/** Mira vertical + dica com os valores do dia mais próximo do mouse (ou do toque). */
function ligarGrafico(alvo, r) {
  const svg = alvo.querySelector(".grafico-peso svg.g-plot");
  if (!svg) return;
  const e = escalas(r);
  const mira = svg.querySelector(".g-mira");
  const dica = alvo.querySelector(".g-dica");
  const captura = svg.querySelector(".g-captura");
  const mover = (ev) => {
    const caixa = svg.getBoundingClientRect();
    const xSvg = ((ev.clientX - caixa.left) / caixa.width) * G.largura;
    const i = Math.max(0, Math.min(e.n - 1, Math.round(((xSvg - G.esq) / (G.largura - G.esq - G.dir)) * (e.n - 1))));
    const s = r.peso.serie[i];
    const xi = e.x(i);
    mira.setAttribute("x1", xi);
    mira.setAttribute("x2", xi);
    mira.setAttribute("visibility", "visible");
    dica.hidden = false;
    dica.innerHTML = html`<strong>${diaSemana(s.data)}, ${dataBr(s.data)}</strong>
      <span>Peso do dia: ${s.kg === null ? "não registrado" : `${nf(s.kg, 1)} kg`}</span>
      <span>Tendência: ${s.tendencia === null ? "—" : `${nf(s.tendencia, 1)} kg`}</span>`;
    const px = (xi / G.largura) * caixa.width;
    dica.style.left = `${Math.min(Math.max(px, 70), caixa.width - 70)}px`;
  };
  const sair = () => {
    mira.setAttribute("visibility", "hidden");
    dica.hidden = true;
  };
  captura.addEventListener("pointermove", mover);
  captura.addEventListener("pointerdown", mover);
  captura.addEventListener("pointerleave", sair);
}
