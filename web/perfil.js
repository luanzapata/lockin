// Perfil (decisões 68 e 69): os dados da pessoa, a meta atual e a opção de mudar a meta.
// A tela só mostra e envia: o servidor (motor) avalia a meta nova com o semáforo completo.
import {
  blocoDefinicao, camposGanho, destinoHtml, marcarEscolhas, mensagemMeta, NIVEIS, OBJETIVOS, objetivoDe, previaHtml, reduzirFoto, treinoDoDestino,
} from "./cadastro.js";
import { aoParar, api, AVISO_CARDAPIO_LONGE, dataBr, html, mostrarErro, MOTIVOS_SEMAFORO, nf, numero, SEMAFORO, SEMAFORO_GANHO, textoLimite } from "./ui.js";
import { icone } from "./pixel.js";

const METODOS = { estimativa_visual: "estimativa visual", dexa: "DEXA", bioimpedancia_clinica: "bioimpedância clínica", dobras_profissional: "dobras cutâneas (profissional)" };

/** `metaSalva`: logo depois de salvar uma meta nova, a tela já mostra a meta nova e oferece ajustar o cardápio. */
export async function telaPerfil(alvo, { metaSalva = false } = {}) {
  const p = await api("perfil");
  const m = p.meta;
  const manter = m.modo === "manter";
  const definir = m.objetivo === "recomposicao";
  const ganhar = m.objetivo === "ganhar";
  // No celular (decisão 106) não há servidor nem pasta de dados: aparece o backup por arquivo.
  const celular = Boolean(globalThis.lockinPronto);
  const s = (ganhar ? SEMAFORO_GANHO : SEMAFORO)[p.previa.cor];
  const motivos = p.previa.motivos.filter((x) => MOTIVOS_SEMAFORO[x]).map((x) => MOTIVOS_SEMAFORO[x]);
  const d = p.previa.deficit;
  const semanas = !manter && !d.metaAtingida && d.diasRestantes > 0 ? Math.ceil(d.diasRestantes / 7) : null;
  alvo.innerHTML = html`
    <header class="cabeca-dia">
      <div><p class="sobre">Perfil</p><h1>Seus dados e a sua meta</h1></div>
    </header>

    <div class="grade-perfil-topo">
      <section class="cartao">
        <h2 class="com-icone">${icone("bandeira")}Sua meta</h2>
        <p class="meta-titulo">${OBJETIVOS[objetivoDe(m)].titulo}
          <span class="suave">· ${m.gordura ? `${NIVEIS[m.gordura.nivel].titulo}, ${nf(m.gordura.alvoPct)}% de gordura ${manter ? "mantendo o peso, por volta de" : "até"} ${dataBr(m.dataAlvo)}`
            : manter ? `peso de referência ${nf(m.pesoAlvoKg, 1)} kg`
            : `${nf(m.pesoAlvoKg, 1)} kg até ${dataBr(p.previa.deficit.dataAlvo)}`}</span></p>
        ${metaSalva ? avisoMetaSalva(p) : ""}
        <div class="semaforo ${p.previa.cor}">
          <div class="semaforo-topo"><span class="luz" aria-hidden="true"></span><strong>${s.titulo}</strong>: ${s.texto}</div>
          ${motivos.length && p.previa.cor !== "verde" ? html`<p>Porque ${motivos.join("; ")}.</p>` : ""}
        </div>
        ${p.previa.limite ? html`<p class="aviso atencao">${textoLimite(p.previa.limite, p.previa.metaCalorica)} Escolha uma data nova em "Mudar o objetivo ou a meta".</p>` : ""}
        ${p.progresso ? barraProgresso(p.progresso, p.hoje) : ""}
        <dl class="numeros compacto resumo-meta">
          <div><dt>Calorias por dia</dt><dd>${p.previa.metaCalorica !== null ? html`${nf(p.previa.metaCalorica)} <span class="unidade">kcal</span>` : "—"}</dd>
            <small>a mesma da Dieta e do painel</small></div>
          <div><dt>Proteína por dia</dt><dd>${nf(p.destino.proteina.gramas)} <span class="unidade">g</span></dd><small>${nf(p.destino.proteina.gPorKg, 1)} g por kg</small></div>
          ${semanas ? html`<div><dt>Chegada</dt><dd>${dataBr(d.dataAlvo).slice(0, 5)}</dd><small>cerca de ${nf(semanas)} semana${semanas === 1 ? "" : "s"}</small></div>` : ""}
        </dl>
        <p class="suave"><strong>Treino:</strong> ${treinoDoDestino(p.destino)}</p>
        <details class="detalhes-meta">
          <summary>Ver todos os detalhes da meta</summary>
          ${destinoHtml({ ...p.previa, destino: p.destino })}
        </details>
        <div class="acoes esquerda"><button class="botao" id="mudarMeta" type="button">Mudar o objetivo ou a meta</button></div>
        <p class="suave dica-meta">Troca o objetivo (emagrecer, definir o corpo ou ganhar massa), o peso ou a data. Seus dados, dias e pesos continuam.</p>
        <div id="editorMeta"></div>
      </section>

      <section class="cartao">
        <h2>Seus dados</h2>
        <dl class="lista-dados">
          <div><dt>Sexo biológico</dt><dd>${p.corpo.sexo === "masculino" ? "Masculino" : "Feminino"}</dd></div>
          <div><dt>Idade</dt><dd>${p.corpo.idade} anos</dd></div>
          <div><dt>Altura</dt><dd>${nf(p.corpo.alturaCm)} cm</dd></div>
          <div><dt>Peso hoje</dt><dd>${p.peso.tendencia ? `${nf(p.peso.tendencia.kg, 1)} kg` : "—"}</dd></div>
          <div><dt>Peso no início</dt><dd>${p.peso.primeiro ? `${nf(p.peso.primeiro.kg, 1)} kg` : "—"}</dd></div>
          ${p.corpoAtual ? html`<div><dt>IMC</dt><dd>${nf(p.corpoAtual.imc, 1)}</dd></div>` : ""}
          ${p.cintura ? html`<div><dt>Cintura</dt><dd>${nf(p.cintura.cm, 1)} cm</dd></div>` : ""}
          ${p.corpo.gordura ? html`<div><dt>Gordura corporal</dt><dd>${nf(p.corpo.gordura.percentual, 1)}%</dd></div>` : ""}
          <div><dt>Metabolismo basal</dt><dd>${nf(p.tmb.tmb)} kcal</dd></div>
          <div><dt>Gasto médio por dia</dt><dd>${nf(p.composicao.basal + p.composicao.rotina + p.composicao.treinos)} kcal</dd></div>
        </dl>
      </section>
    </div>

    <div class="grade-perfil-meio">
      <section class="cartao" id="corpo">
        <h2 class="com-icone">${icone("balanca")}Acompanhar o corpo</h2>
        <form id="fCintura" class="linha-form" novalidate>
          <label class="campo curto">Cintura hoje (cm)
            <input type="number" name="cm" min="1" step="0.5" inputmode="decimal" placeholder="ex.: 90">
          </label>
          <button class="botao secundario" type="submit">Registrar</button>
        </form>
        ${p.cinturas?.length >= 2 ? html`<p class="suave">Desde ${dataBr(p.cinturas[0].data)}: ${sinalCm(p.cinturas.at(-1).cm - p.cinturas[0].cm)} cm de cintura.</p>` : ""}
        <p class="aviso erro" role="alert" hidden id="erroCintura"></p>
        <h3>Fotos de progresso</h3>
        <div id="galeria"></div>
      </section>

      <div class="coluna-painel">
        <section class="cartao" id="aguaPerfil"></section>
        <section class="cartao">
          <h2>Sua rotina</h2>
          <p class="suave">Trabalho, deslocamento e tarefas: cerca de <strong>${nf(p.composicao.rotina)} kcal</strong> por dia.</p>
          <div class="acoes esquerda"><a class="botao secundario pequeno" href="#/rotina">Mudar a rotina</a></div>
        </section>
      </div>

      <section class="cartao" id="seusAlimentos"></section>
    </div>

    <section class="cartao mais-perfil">
      <details>
        <summary>Histórico de metas</summary>
        <ol class="itens historico-metas">
          ${[...p.historicoDeMetas].reverse().map((h, i) => html`
            <li><span>${h.objetivo === "ganhar" ? `Ganhar massa até ${nf(h.pesoAlvoKg, 1)} kg` : h.objetivo === "recomposicao" ? `Definir o corpo${h.gordura ? ` · ${NIVEIS[h.gordura.nivel].titulo} (${nf(h.gordura.alvoPct)}%)` : ""}` : `Emagrecer até ${nf(h.pesoAlvoKg, 1)} kg`}</span>
              <span class="suave">${i === 0 ? "atual · " : ""}desde ${dataBr(h.criadaEm.slice(0, 10))}</span></li>`)}
        </ol>
      </details>
      ${celular ? html`
      <details id="backup">
        <summary>Seus dados neste celular</summary>
        <p class="suave">Tudo fica só neste aparelho. Exporte de vez em quando para não perder nada se trocar ou perder o celular.
          O arquivo leva o cadastro, as metas, os dias e os pesos; as fotos ficam só no aparelho.</p>
        <div class="acoes esquerda">
          <button class="botao secundario" type="button" id="exportar">Exportar meus dados</button>
          <label class="botao secundario">Importar um arquivo<input type="file" id="importar" accept=".sqlite,application/octet-stream" hidden></label>
        </div>
        <p class="aviso erro" role="alert" hidden id="erroBackup"></p>
      </details>` : ""}
      <details class="zerar">
        <summary>Apagar todas as informações</summary>
        <p class="suave"><strong>Só quer trocar o objetivo?</strong> Use "Mudar o objetivo ou a meta", lá em cima: nada é apagado.</p>
        <p class="suave">Este botão apaga tudo: o cadastro (nome, altura, idade), as metas, os dias, as refeições, os treinos, os pesos e as escolhas, e volta para o cadastro.
          ${celular ? "Se quiser guardar uma cópia, use antes \"Exportar meus dados\"." : html`Antes de apagar, o app guarda uma cópia de tudo na pasta <code>dados</code>.`}</p>
        <form id="fZerar" class="linha-form" novalidate>
          <label class="campo curto">Digite ZERAR para confirmar
            <input type="text" name="confirmacao" autocomplete="off" placeholder="ZERAR">
          </label>
          <button class="botao perigo" type="submit">Apagar tudo e recomeçar</button>
        </form>
        <p class="aviso erro" role="alert" hidden id="erroZerar"></p>
      </details>
    </section>`;

  alvo.querySelector("#mudarMeta").addEventListener("click", () => editorMeta(alvo.querySelector("#editorMeta"), p, () => telaPerfil(alvo, { metaSalva: true })));
  ligarAvisoMetaSalva(alvo);

  // Cintura (decisão 82): uma medida por dia.
  alvo.querySelector("#fCintura").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const erro = alvo.querySelector("#erroCintura");
    try {
      const cm = numero(ev.currentTarget.cm.value);
      if (!(cm > 0)) throw new Error("Informe a cintura em cm.");
      await api("cintura", { body: { cm } });
      await telaPerfil(alvo);
      alvo.querySelector("#corpo")?.scrollIntoView({ block: "start" });
    } catch (e) {
      mostrarErro(erro, e);
    }
  });
  galeria(alvo.querySelector("#galeria"));
  seusAlimentos(alvo.querySelector("#seusAlimentos"));
  aguaPerfil(alvo.querySelector("#aguaPerfil"));
  if (celular) ligarBackup(alvo.querySelector("#backup"), p.hoje);

  // Começar do zero (decisão 83): exige ZERAR digitado; o servidor guarda uma cópia antes de apagar.
  alvo.querySelector("#fZerar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const erro = alvo.querySelector("#erroZerar");
    const botao = ev.currentTarget.querySelector("button");
    try {
      const confirmacao = ev.currentTarget.confirmacao.value;
      if (confirmacao.trim().toUpperCase() !== "ZERAR") throw new Error("Digite ZERAR para confirmar.");
      botao.disabled = true;
      await api("zerar", { body: { confirmacao } });
      location.hash = "#/";
      location.reload();
    } catch (e) {
      mostrarErro(erro, e);
      botao.disabled = false;
    }
  });
}

/** Logo depois de salvar a meta (decisão 126): confirma e, se o cardápio ficou longe da meta nova, oferece ajustar. */
function avisoMetaSalva(p) {
  if (!p.cardapioForaDaMeta) {
    return html`<div class="aviso info" role="status" id="avisoMeta"><strong>Meta salva.</strong> A Dieta e o painel já usam a meta nova.</div>`;
  }
  return html`
    <div class="aviso info aviso-acao" role="status" id="avisoMeta">
      <span><strong>Meta salva.</strong> Seu cardápio ficou longe da meta nova de ${nf(p.previa.metaCalorica)} kcal. Ajustar mantém os mesmos
        alimentos e muda só as porções.</span>
      <button type="button" class="botao pequeno" id="ajustarCardapio">Ajustar o cardápio</button>
      <button type="button" class="botao secundario pequeno" id="depois">Agora não</button>
    </div>`;
}

function ligarAvisoMetaSalva(alvo) {
  const caixa = alvo.querySelector("#avisoMeta");
  if (!caixa) return;
  caixa.querySelector("#depois")?.addEventListener("click", () => caixa.remove());
  caixa.querySelector("#ajustarCardapio")?.addEventListener("click", async (ev) => {
    const botao = ev.currentTarget;
    botao.disabled = true;
    botao.textContent = "Ajustando…";
    try {
      const r = await api("dieta/ajustar-a-meta", { body: {} });
      caixa.className = r.aindaLonge ? "aviso atencao" : "aviso info";
      caixa.innerHTML = r.aindaLonge
        ? html`<strong>Cardápio ajustado em parte.</strong> ${AVISO_CARDAPIO_LONGE}`
        : html`<strong>Cardápio ajustado.</strong> A Dieta já mostra as porções novas.`;
    } catch (e) {
      caixa.className = "aviso erro";
      caixa.textContent = e.message;
    }
  });
}

/**
 * Backup no celular (decisão 106): os dados ficam só no aparelho. Exportar baixa o banco num arquivo; importar
 * confere se o arquivo é do lockin, troca os dados e recarrega o app.
 */
function ligarBackup(caixa, hoje) {
  const erro = caixa.querySelector("#erroBackup");
  caixa.querySelector("#exportar").addEventListener("click", async () => {
    mostrarErro(erro, null);
    try {
      const motor = await globalThis.lockinPronto;
      const blob = new Blob([await motor.exportar()], { type: "application/octet-stream" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `lockin-${hoje ?? new Date().toISOString().slice(0, 10)}.sqlite`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      mostrarErro(erro, e);
    }
  });
  caixa.querySelector("#importar").addEventListener("change", async (ev) => {
    mostrarErro(erro, null);
    const arquivo = ev.currentTarget.files?.[0];
    if (!arquivo) return;
    if (!confirm("Importar troca todos os dados deste celular pelos do arquivo. Continuar?")) return;
    try {
      const motor = await globalThis.lockinPronto;
      await motor.importar(new Uint8Array(await arquivo.arrayBuffer()));
      location.hash = "#/";
      location.reload();
    } catch (e) {
      mostrarErro(erro, e);
    }
  });
}

/** Água (decisão 102): a meta do dia e o tamanho da garrafa, que dá para mudar aqui. */
async function aguaPerfil(caixa) {
  const a = await api("agua").catch(() => null);
  if (!a) return (caixa.hidden = true);
  caixa.innerHTML = html`
    <h2 class="com-icone">${icone("agua")}Água</h2>
    <p class="suave">Meta de hoje: <strong>${nf(a.metaMl / 1000, 1)} L</strong>${a.garrafas ? html` · ${a.garrafas} garrafa${a.garrafas > 1 ? "s" : ""} de ${nf(a.garrafaMl)} ml` : ""}.
      Cerca de 1 ml para cada kcal que você gasta no dia, então é maior em dia de treino.</p>
    <form id="fGarrafa" class="linha-form" novalidate>
      <label class="campo curto">Sua garrafa (ml)
        <input type="number" name="ml" min="100" step="50" inputmode="numeric" placeholder="ex.: 500" value="${a.garrafaMl ?? ""}">
      </label>
      <button class="botao secundario" type="submit">Salvar</button>
    </form>
    <p class="aviso erro" role="alert" hidden></p>`;
  caixa.querySelector("#fGarrafa").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    try {
      await api("agua/garrafa", { body: { ml: numero(ev.currentTarget.ml.value) } });
      await aguaPerfil(caixa);
    } catch (e) {
      mostrarErro(caixa.querySelector(".aviso.erro"), e);
    }
  });
}

const sinalCm = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), 1)}`;

/** Fotos de progresso (decisão 82): todas as fotos "atual", com a data; ficam só neste computador. */
async function galeria(caixa) {
  const fotos = await api("fotos").catch(() => null);
  if (!fotos) {
    caixa.innerHTML = html`<p class="suave">As fotos não estão disponíveis neste modo.</p>`;
    return;
  }
  const atuais = fotos.filter((f) => f.tipo === "atual");
  const objetivo = fotos.find((f) => f.tipo === "objetivo");
  caixa.innerHTML = html`
    <div class="galeria">
      ${atuais.map((f) => html`<figure><img src="api/fotos/${f.id}" alt="Foto de ${dataBr(f.data)}" loading="lazy">
        <figcaption>${dataBr(f.data)} <button type="button" class="link" data-remover="${f.id}" aria-label="Apagar a foto de ${dataBr(f.data)}">✕</button></figcaption></figure>`)}
      ${objetivo ? html`<figure class="objetivo"><img src="api/fotos/${objetivo.id}" alt="Onde quero chegar" loading="lazy"><figcaption>Onde quero chegar</figcaption></figure>` : ""}
    </div>
    ${atuais.length === 0 ? html`<p class="suave">Nenhuma foto ainda. Uma por mês, sempre no mesmo lugar e com a mesma luz, já ajuda a comparar.</p>` : ""}
    <label class="botao secundario pequeno arquivo">+ Foto de hoje<input type="file" accept="image/*" hidden></label>
    <p class="suave dica">As fotos ficam só neste computador.</p>
    <p class="aviso erro" role="alert" hidden></p>`;
  const erro = caixa.querySelector(".aviso.erro");
  caixa.querySelector("input[type=file]").addEventListener("change", async (ev) => {
    const arquivo = ev.currentTarget.files?.[0];
    if (!arquivo) return;
    try {
      await api("fotos", { body: { tipo: "atual", dataUrl: await reduzirFoto(arquivo) } });
      await galeria(caixa);
    } catch (e) {
      mostrarErro(erro, e);
    }
  });
  caixa.querySelectorAll("[data-remover]").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await api("fotos/remover", { body: { id: Number(b.dataset.remover) } });
        await galeria(caixa);
      } catch (e) {
        mostrarErro(erro, e);
      }
    }),
  );
}

/** Editor da meta: objetivo, peso-alvo e data ou ritmo, com o semáforo completo ao vivo (decisão 69). */
function editorMeta(caixa, p, recarregar) {
  let objetivo = objetivoDe(p.meta);
  const m = objetivo === "emagrecer" ? p.meta : null;
  const metaGanhar = objetivo === "ganhar" ? p.meta : null;
  let definicao = null;
  const desenhar = () => {
    caixa.innerHTML = html`
      <form id="fMeta" class="editor-meta" novalidate>
        <div class="escolhas">
          ${Object.entries(OBJETIVOS).map(([k, o]) => html`
            <button type="button" class="escolha ${objetivo === k ? "marcada" : ""}" data-objetivo="${k}" aria-pressed="${objetivo === k}"><strong>${o.titulo}</strong><span>${o.texto}</span></button>`)}
        </div>
        ${objetivo === "emagrecer" ? html`
          <label class="campo curto">Peso-alvo (kg)
            <input type="number" name="alvo" inputmode="decimal" min="1" step="0.1" value="${m?.pesoAlvoKg ?? ""}">
            ${p.corpoAtual ? html`<small class="suave">Faixa saudável para a sua altura: ${nf(p.corpoAtual.faixaSaudavel.minKg, 0)} a ${nf(p.corpoAtual.faixaSaudavel.maxKg, 0)} kg.</small>` : ""}
          </label>
          <fieldset class="campo"><legend>Como definir</legend>
            <div class="opcoes">
              <label><input type="radio" name="modo" value="data" ${m?.modo !== "ritmo" ? "checked" : ""}> Chegar até uma data</label>
              <label><input type="radio" name="modo" value="ritmo" ${m?.modo === "ritmo" ? "checked" : ""}> Perder num ritmo por semana</label>
            </div>
          </fieldset>
          <label class="campo curto" id="cData">Data-alvo <input type="date" name="data" min="${p.hoje}" value="${m?.modo === "data" ? m.dataAlvo : ""}"></label>
          <div class="grade" id="cRitmo">
            <label class="campo">Ritmo por semana <input type="number" name="ritmo" inputmode="decimal" min="0" step="0.05" value="${m?.modo === "ritmo" ? m.ritmo.valor : ""}"></label>
            <label class="campo">Unidade
              <select name="unidade"><option value="percentual">% do peso</option><option value="kg" ${m?.modo === "ritmo" && m.ritmo.unidade === "kg" ? "selected" : ""}>kg</option></select>
            </label>
          </div>` : objetivo === "ganhar" ? camposGanho(p, metaGanhar) : html`<div id="definicao" class="definicao"></div>`}
        <div id="previaMeta" class="previa"></div>
        <div id="cinturaDef"></div>
        <p class="aviso erro" role="alert" hidden></p>
        <div class="acoes esquerda">
          <button class="botao" type="submit">Salvar a nova meta</button>
          <button class="botao secundario" type="button" id="cancelarMeta">Cancelar</button>
        </div>
      </form>`;
    const f = caixa.querySelector("#fMeta");
    const ler = () => {
      if (objetivo === "ganhar") {
        const alvo = numero(f.alvo.value);
        const ritmo = f.querySelector("input[name=ritmoGanho]:checked")?.value;
        return alvo && ritmo ? { objetivo, pesoAlvoKg: alvo, ritmoGanho: ritmo } : null;
      }
      if (objetivo !== "emagrecer") {
        const parte = definicao?.ler();
        return parte ? { objetivo, ...parte } : null;
      }
      const alvo = numero(f.alvo.value);
      if (!alvo) return null;
      if (f.modo.value === "data") return f.data.value ? { objetivo, pesoAlvoKg: alvo, modo: "data", dataAlvo: f.data.value } : null;
      const v = numero(f.ritmo.value);
      return v ? { objetivo, pesoAlvoKg: alvo, modo: "ritmo", ritmo: { unidade: f.unidade.value, valor: v } } : null;
    };
    const campos = () => {
      if (objetivo !== "emagrecer") return;
      caixa.querySelector("#cData").hidden = f.modo.value !== "data";
      caixa.querySelector("#cRitmo").hidden = f.modo.value !== "ritmo";
    };
    const previa = caixa.querySelector("#previaMeta");
    const usarData = (data) => {
      f.modo.value = "data";
      f.data.value = data;
      campos();
      atualizar();
    };
    const atualizar = aoParar(async () => {
      const def = ler();
      if (!def) return (previa.innerHTML = html`<p class="suave">${objetivo === "emagrecer" ? "Preencha o peso-alvo e a data ou o ritmo." : objetivo === "ganhar" ? "Preencha o peso de chegada e o ritmo." : "Escolha a data para chegar."}</p>`);
      try {
        const r = await api("cadastro/meta/previa", { body: def });
        // Com rotina e treinos conhecidos, o semáforo já é o completo.
        previa.innerHTML = html`${objetivo === "emagrecer" || objetivo === "ganhar" || (r.destino.gordura && !r.destino.mantendoOPeso) ? previaHtml(r, p.hoje) : ""}${destinoHtml(r)}`;
        previa.querySelectorAll("[data-usar]").forEach((b) => b.addEventListener("click", () => usarData(b.dataset.usar)));
      } catch (e) {
        previa.innerHTML = html`<div class="aviso erro">${mensagemMeta(e)}</div>`;
      }
    });
    caixa.querySelectorAll("[data-objetivo]").forEach((b) => b.addEventListener("click", () => ((objetivo = b.dataset.objetivo), desenhar())));
    const doBloco = (ev) => ev.target.closest?.("#definicao, .bloco-cintura");
    f.addEventListener("input", (ev) => !doBloco(ev) && atualizar());
    f.addEventListener("change", (ev) => !doBloco(ev) && (campos(), atualizar()));
    if (objetivo === "ganhar") marcarEscolhas(f);
    definicao = objetivo === "emagrecer" || objetivo === "ganhar" ? null
      : blocoDefinicao(caixa.querySelector("#definicao"), {
        hoje: p.hoje, atual: p.meta.objetivo === "recomposicao" ? p.meta : null, aoMudar: atualizar, caixaCintura: caixa.querySelector("#cinturaDef"),
      });
    caixa.querySelector("#cancelarMeta").addEventListener("click", () => (caixa.innerHTML = ""));
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const erro = caixa.querySelector(".aviso.erro");
      mostrarErro(erro, null);
      const def = ler();
      if (!def) return mostrarErro(erro, new Error(objetivo === "emagrecer" ? "Preencha o peso-alvo e a data ou o ritmo." : objetivo === "ganhar" ? "Preencha o peso de chegada e o ritmo." : "Escolha a data para chegar."));
      try {
        await api("perfil/meta", { body: def });
        await recarregar();
        window.scrollTo({ top: 0 });
      } catch (e) {
        mostrarErro(erro, new Error(mensagemMeta(e)));
        if (e.codigo === "META_INSEGURA") atualizar();
      }
    });
    campos();
    atualizar();
  };
  desenhar();
}

// ---------- Barra de progresso (decisão 92) ----------

/** Quando a barra anda: depende de onde vem o % de gordura de hoje. */
function fonteDoProgresso(pr) {
  if (pr.fonte.tipo === "cintura") return `Anda a cada cintura nova (a última, em ${dataBr(pr.fonte.data)}).`;
  if (pr.fonte.tipo === "peso") return "Anda quando o peso tendência (média de 7 dias) cai.";
  return "Anda quando você registra a cintura, abaixo, a cada 1 ou 2 semanas.";
}

/** Barra do começo até a meta: % de gordura (definir o corpo com nível) ou peso (emagrecer). */
function barraProgresso(pr, hoje) {
  if (!pr) {
    return html`<p class="suave">Sem barra de chegada: o objetivo é manter o peso. Para ter uma, escolha um nível de definição em
      <strong>Mudar o objetivo ou a meta</strong>.</p>`;
  }
  const g = pr.tipo === "gordura";
  const un = g ? "%" : " kg";
  const ini = g ? pr.inicialPct : pr.inicialKg;
  const agora = g ? pr.atualPct : pr.atualKg;
  const fim = g ? pr.alvoPct : pr.alvoKg;
  const pct = Math.round(pr.fracao * 100);
  // Onde a barra estaria hoje pelo prazo (só com data): ajuda a ver se está no ritmo.
  const esperado = pr.fracaoTempo !== undefined && pr.dataAlvo ? Math.round(pr.fracaoTempo * 100) : null;
  const dias = Math.max(Math.round((Date.parse(hoje) - Date.parse(pr.inicio)) / 864e5), 0);
  return html`
    <div class="progresso-meta">
      <div class="progresso-topo">
        <span>${g ? "Gordura" : "Peso"} hoje <strong>${nf(agora, 1)}${un}</strong></span>
        <span class="progresso-pct">${nf(pct)}%</span>
      </div>
      <div class="barra-com-marca">
        <div class="barra grossa" role="img" aria-label="${nf(pct)}% do caminho até a meta">
          <span style="width:${(pr.fracao * 100).toFixed(1)}%"></span>
        </div>
        ${esperado !== null ? html`<i class="marca-esperado" style="left:${esperado}%" title="Esperado hoje pelo prazo: ${nf(esperado)}%"></i>` : ""}
      </div>
      <div class="progresso-pontas">
        <span><small class="suave">Começo</small><strong>${nf(ini, 1)}${un}</strong><small class="suave">${dataBr(pr.inicio)}</small></span>
        <span class="fim"><small class="suave">${icone("bandeira", 12)} Meta</small><strong>${nf(fim, g ? 0 : 1)}${un}</strong>
          ${pr.dataAlvo ? html`<small class="suave">${dataBr(pr.dataAlvo)}</small>` : ""}</span>
      </div>
      <p class="suave dica">${g ? fonteDoProgresso(pr) : "Anda quando o peso tendência (média de 7 dias) muda."}
        ${esperado !== null ? ` A marca branca é onde você estaria hoje pelo prazo.` : ""}
        ${pr.fracao === 0 && dias < 14 ? ` Conta desde ${dataBr(pr.inicio)}, quando esta meta começou: nas primeiras 1 a 2 semanas é normal ficar em 0%.` : ""}</p>
    </div>`;
}

// ---------- Seus alimentos (decisão 97): whey e outros produtos que não estão na tabela ----------

const CAMPOS_ALIMENTO = [
  ["porcaoG", "Porção (g)", "30"],
  ["kcal", "Calorias (kcal)", "120"],
  ["proteinaG", "Proteína (g)", "24"],
  ["carboidratoG", "Carboidrato (g)", "3"],
  ["gorduraG", "Gordura (g)", "1,5"],
];

/** Lista dos alimentos da pessoa e o formulário para cadastrar ou editar, com os valores do rótulo. */
async function seusAlimentos(caixa, editando = null) {
  const lista = await api("alimentos/proprios").catch(() => []);
  const e = editando ? lista.find((a) => a.id === editando) : null;
  caixa.innerHTML = html`
    <h2 class="com-icone">${icone("prato")}Seus alimentos</h2>
    ${lista.length ? html`<ul class="itens compacta">${lista.map((a) => html`
      <li><span><strong>${a.nome}</strong><br><small class="suave">1 ${a.medida} (${nf(a.porcaoG, 1)} g) · ${nf(a.kcal)} kcal ·
        P ${nf(a.proteinaG, 1)} g · C ${nf(a.carboidratoG, 1)} g · G ${nf(a.gorduraG, 1)} g</small></span>
        <span><button type="button" class="link" data-editar="${a.id}">Editar</button>
        <button type="button" class="link" data-apagar="${a.id}" aria-label="Apagar ${a.nome}">✕</button></span></li>`)}</ul>`
      : html`<p class="suave">Whey, barrinha ou outro produto que não está na tabela? Cadastre com os valores do rótulo.</p>`}
    <details class="form-alimento" ${e ? "open" : ""}>
    <summary>${e ? `Editar ${e.nome}` : "+ Adicionar alimento"}</summary>
    <form id="fAlimento" novalidate>
      <div class="grade">
        <label class="campo">Nome <input type="text" name="nome" maxlength="60" placeholder="ex.: Whey da marca X" value="${e?.nome ?? ""}"></label>
        <label class="campo">Nome da porção <input type="text" name="medida" maxlength="20" placeholder="porção" value="${e?.medida ?? "scoop"}">
          <small class="suave">Como aparece ao registrar: "1 scoop", "2 scoops".</small></label>
      </div>
      <div class="grade">
        ${CAMPOS_ALIMENTO.map(([n, rotulo, ex]) => html`<label class="campo">${rotulo}
          <input type="number" name="${n}" inputmode="decimal" min="0" step="0.1" placeholder="ex.: ${ex}" value="${e ? e[n] : ""}"></label>`)}
      </div>
      <p class="aviso erro" role="alert" hidden></p>
      <div class="acoes esquerda">
        <button class="botao" type="submit">${e ? "Salvar" : "Adicionar"}</button>
        ${e ? html`<button class="botao secundario" type="button" id="cancelarAlimento">Cancelar</button>` : ""}
      </div>
      ${e ? html`<p class="suave dica">Os dias já registrados continuam com os valores antigos.</p>` : ""}
    </form>
    </details>`;
  const f = caixa.querySelector("#fAlimento");
  const erro = f.querySelector(".aviso.erro");
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    try {
      const corpo = { nome: f.nome.value, medida: f.medida.value };
      for (const [n] of CAMPOS_ALIMENTO) corpo[n] = numero(f[n].value);
      if (e) corpo.id = e.id;
      await api("alimentos/proprios", { body: corpo });
      await seusAlimentos(caixa);
    } catch (err) {
      mostrarErro(erro, err);
    }
  });
  caixa.querySelector("#cancelarAlimento")?.addEventListener("click", () => seusAlimentos(caixa));
  caixa.querySelectorAll("[data-editar]").forEach((b) => b.addEventListener("click", async () => {
    await seusAlimentos(caixa, Number(b.dataset.editar));
    caixa.querySelector("#fAlimento").scrollIntoView({ block: "nearest" });
  }));
  caixa.querySelectorAll("[data-apagar]").forEach((b) => b.addEventListener("click", async () => {
    await api("alimentos/proprios/remover", { body: { id: Number(b.dataset.apagar) } });
    await seusAlimentos(caixa);
  }));
}
