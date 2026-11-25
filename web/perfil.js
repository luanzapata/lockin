// Perfil (decisões 68 e 69): os dados da pessoa, a meta atual e a opção de mudar a meta.
// A tela só mostra e envia: o servidor (motor) avalia a meta nova com o semáforo completo.
import { destinoHtml, mensagemMeta, OBJETIVOS, previaHtml, ritmoHtml } from "./cadastro.js";
import { aoParar, api, dataBr, html, mostrarErro, nf, numero, SEMAFORO } from "./ui.js";

const METODOS = { dexa: "DEXA", bioimpedancia_clinica: "bioimpedância clínica", dobras_profissional: "dobras cutâneas (profissional)" };

export async function telaPerfil(alvo) {
  const p = await api("perfil");
  const m = p.meta;
  const manter = m.modo === "manter";
  const s = SEMAFORO[p.previa.cor];
  alvo.innerHTML = html`
    <header class="cabeca-dia">
      <div><p class="sobre">Perfil</p><h1>Seus dados e a sua meta</h1></div>
    </header>

    <div class="grade-painel">
      <section class="cartao">
        <h2>Sua meta</h2>
        <p class="meta-titulo">${OBJETIVOS[manter ? "recomposicao" : "emagrecer"].titulo}
          <span class="suave">· ${manter ? `peso de referência ${nf(m.pesoAlvoKg, 1)} kg` : `${nf(m.pesoAlvoKg, 1)} kg até ${dataBr(p.previa.deficit.dataAlvo)}`}</span></p>
        <div class="semaforo ${p.previa.cor}">
          <div class="semaforo-topo"><span class="luz" aria-hidden="true"></span><strong>${s.titulo}</strong>: ${s.texto}</div>
        </div>
        ${destinoHtml({ ...p.previa, destino: p.destino })}
        <div class="acoes esquerda"><button class="botao" id="mudarMeta" type="button">Mudar a meta</button></div>
        <div id="editorMeta"></div>
      </section>

      <div class="coluna-painel">
        <section class="cartao">
          <h2>Seus dados</h2>
          <dl class="lista-dados">
            <div><dt>Sexo biológico</dt><dd>${p.corpo.sexo === "masculino" ? "Masculino" : "Feminino"}</dd></div>
            <div><dt>Idade</dt><dd>${p.corpo.idade} anos</dd></div>
            <div><dt>Altura</dt><dd>${nf(p.corpo.alturaCm)} cm</dd></div>
            <div><dt>Peso (tendência)</dt><dd>${p.peso.tendencia ? `${nf(p.peso.tendencia.kg, 1)} kg` : "—"}</dd></div>
            <div><dt>Peso no início</dt><dd>${p.peso.primeiro ? `${nf(p.peso.primeiro.kg, 1)} kg em ${dataBr(p.peso.primeiro.data)}` : "—"}</dd></div>
            ${p.corpoAtual ? html`<div><dt>IMC</dt><dd>${nf(p.corpoAtual.imc, 1)}</dd></div>` : ""}
            ${p.cintura ? html`<div><dt>Cintura</dt><dd>${nf(p.cintura.cm, 1)} cm em ${dataBr(p.cintura.data)}</dd></div>` : ""}
            ${p.corpo.gordura ? html`<div><dt>Gordura corporal</dt><dd>${nf(p.corpo.gordura.percentual, 1)}% (${METODOS[p.corpo.gordura.metodo] ?? p.corpo.gordura.metodo})</dd></div>` : ""}
            <div><dt>Metabolismo basal</dt><dd>${nf(p.tmb.tmb)} kcal/dia</dd></div>
            <div><dt>Gasto médio</dt><dd>${nf(p.composicao.basal + p.composicao.rotina + p.composicao.treinos)} kcal/dia</dd></div>
          </dl>
          <p class="suave dica">Altura e data de nascimento vêm do cadastro. O peso muda pelos registros do painel.</p>
        </section>

        <section class="cartao">
          <h2>Histórico de metas</h2>
          <ol class="itens historico-metas">
            ${[...p.historicoDeMetas].reverse().map((h, i) => html`
              <li><span>${h.modo === "manter" ? "Definir o corpo" : `Emagrecer até ${nf(h.pesoAlvoKg, 1)} kg`}</span>
                <span class="suave">${i === 0 ? "atual · " : ""}desde ${dataBr(h.criadaEm.slice(0, 10))}</span></li>`)}
          </ol>
        </section>

        <section class="cartao">
          <h2>Para outra pessoa usar</h2>
          <p class="suave">O lockin guarda os dados neste computador, de uma pessoa só. Para um amigo usar com os dados dele,
            ele instala o app no computador dele e faz o próprio cadastro. Perfis de várias pessoas no mesmo app chegam
            junto com as contas, quando o app for para a nuvem.</p>
        </section>
      </div>
    </div>`;

  alvo.querySelector("#mudarMeta").addEventListener("click", () => editorMeta(alvo.querySelector("#editorMeta"), p, () => telaPerfil(alvo)));
}

/** Editor da meta: objetivo, peso-alvo e data ou ritmo, com o semáforo completo ao vivo (decisão 69). */
function editorMeta(caixa, p, recarregar) {
  let objetivo = p.meta.modo === "manter" ? "recomposicao" : "emagrecer";
  const m = p.meta.modo === "manter" ? null : p.meta;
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
          </div>` : ""}
        <div id="previaMeta" class="previa"></div>
        <p class="aviso erro" role="alert" hidden></p>
        <div class="acoes esquerda">
          <button class="botao" type="submit">Salvar a nova meta</button>
          <button class="botao secundario" type="button" id="cancelarMeta">Cancelar</button>
        </div>
      </form>`;
    const f = caixa.querySelector("#fMeta");
    const ler = () => {
      if (objetivo !== "emagrecer") return { objetivo };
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
      if (!def) return (previa.innerHTML = html`<p class="suave">Preencha o peso-alvo e a data ou o ritmo.</p>`);
      try {
        const r = await api("cadastro/meta/previa", { body: def });
        // Com rotina e treinos conhecidos, o semáforo já é o completo.
        previa.innerHTML = html`${objetivo === "emagrecer" ? previaHtml(r, p.hoje) : ritmoHtml(r)}${destinoHtml(r)}`;
        previa.querySelectorAll("[data-usar]").forEach((b) => b.addEventListener("click", () => usarData(b.dataset.usar)));
      } catch (e) {
        previa.innerHTML = html`<div class="aviso erro">${mensagemMeta(e)}</div>`;
      }
    });
    caixa.querySelectorAll("[data-objetivo]").forEach((b) => b.addEventListener("click", () => ((objetivo = b.dataset.objetivo), desenhar())));
    f.addEventListener("input", atualizar);
    f.addEventListener("change", () => (campos(), atualizar()));
    caixa.querySelector("#cancelarMeta").addEventListener("click", () => (caixa.innerHTML = ""));
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const erro = caixa.querySelector(".aviso.erro");
      mostrarErro(erro, null);
      const def = ler();
      if (!def) return mostrarErro(erro, new Error("Preencha o peso-alvo e a data ou o ritmo."));
      try {
        await api("perfil/meta", { body: def });
        caixa.innerHTML = html`
          <div class="aviso info aviso-acao">
            <span><strong>Meta salva.</strong> A meta de calorias mudou; quer ajustar o cardápio a ela?</span>
            <button type="button" class="botao pequeno" id="ajustarCardapio">Ajustar o cardápio</button>
            <button type="button" class="botao secundario pequeno" id="depois">Agora não</button>
          </div>`;
        caixa.querySelector("#ajustarCardapio").addEventListener("click", async () => {
          try {
            await api("dieta/ajustar-a-meta", { body: {} });
          } finally {
            recarregar();
          }
        });
        caixa.querySelector("#depois").addEventListener("click", recarregar);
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
