// Cadastro em etapas (SPEC 3): corpo → triagem → meta → rotina → treinos → alimentação → preferências → revisão.
// Cada etapa salva no servidor, que valida tudo com o motor. A tela só mostra e envia.
import {
  api, aoParar, AVISO_CARDAPIO_LONGE, cap, dataBr, DIAS_CURTOS, DIAS_SEMANA, html, MOTIVOS_SEMAFORO, mostrarErro, textoLimite, nf, NOME_TIPO, numero, SEMAFORO, SEMAFORO_GANHO,
} from "./ui.js";
import { kcalDaPorcao, ligarBuscaTaco, porcaoDaTaco, tacoInstalada } from "./alimentos.js";
import { icone } from "./pixel.js";

const ROTULOS = {
  corpo: "Corpo", triagem: "Saúde", meta: "Meta", rotina: "Rotina", treinos: "Treinos",
  alimentacao: "Alimentação", revisao: "Revisão",
};
const ORDEM = Object.keys(ROTULOS);

let irPara = () => {};

/** Mostra a etapa pedida (ou a etapa atual, se a pedida ainda não estiver liberada). */
export async function telaCadastro(alvo, pedida, navegar) {
  irPara = navegar;
  const estado = await api("cadastro");
  if (estado.etapa === "concluido") return irPara("/");
  const atual = ORDEM.indexOf(estado.etapa);
  const etapa = ORDEM.includes(pedida) && ORDEM.indexOf(pedida) <= atual ? pedida : estado.etapa;

  alvo.innerHTML = html`
    <ol class="passos" aria-label="Etapas do cadastro">
      ${ORDEM.map((e, i) => {
        const classe = e === etapa ? "atual" : i < atual || (i === atual && e !== etapa) ? "feito" : "";
        const conteudo = html`<span class="num">${i + 1}</span><span class="rotulo">${ROTULOS[e]}</span>`;
        return i <= atual && e !== etapa
          ? html`<li class="${classe}"><a href="#/cadastro/${e}">${conteudo}</a></li>`
          : html`<li class="${classe}" ${e === etapa ? html`aria-current="step"` : ""}>${conteudo}</li>`;
      })}
    </ol>
    <section class="cartao" id="etapa"></section>`;

  const cartao = alvo.querySelector("#etapa");
  // Depois de salvar, vai para a etapa mais adiantada já liberada (ao corrigir uma etapa antiga, volta para onde parou).
  await ETAPAS[etapa](cartao, estado, () => irPara("/cadastro"));
  cartao.querySelector("input, select, button")?.focus({ preventScroll: true });
}

const erroBox = html`<p class="aviso erro" role="alert" hidden></p>`;

/** Executa `fn` com o botão travado, mostrando o erro na caixa da etapa. */
async function enviando(cartao, botao, fn) {
  mostrarErro(cartao.querySelector(".aviso.erro"), null);
  botao.disabled = true;
  try {
    await fn();
  } catch (e) {
    // Busca a caixa de novo: a etapa pode ter sido redesenhada durante o envio.
    const caixa = cartao.querySelector(".aviso.erro");
    mostrarErro(caixa, e);
    caixa?.scrollIntoView({ block: "nearest" });
  } finally {
    botao.disabled = false;
  }
}

const ETAPAS = {
  // ---------- 1. Corpo (SPEC 3.1) ----------
  corpo(cartao, estado, avancar) {
    const p = estado.perfil;
    const metodos = [
      ["dexa", "DEXA (exame de densitometria)"],
      ["bioimpedancia_clinica", "Bioimpedância clínica"],
      ["dobras_profissional", "Dobras cutâneas medidas por profissional"],
      ["balanca_domestica", "Balança de casa"],
      ["fita_metrica", "Fita métrica"],
      ["estimativa_visual", "Estimativa visual"],
    ];
    cartao.innerHTML = html`
      <h1>Seu corpo</h1>
      <p class="suave">Usado para calcular quanto seu corpo gasta em repouso (metabolismo basal).</p>
      <form id="f" novalidate>
        <fieldset class="campo">
          <legend>Sexo biológico</legend>
          <div class="opcoes">
            <label><input type="radio" name="sexo" value="feminino" ${p.sexo === "feminino" ? "checked" : ""}> Feminino</label>
            <label><input type="radio" name="sexo" value="masculino" ${p.sexo === "masculino" ? "checked" : ""}> Masculino</label>
          </div>
          <small class="suave">A fórmula do metabolismo usa o sexo biológico.</small>
        </fieldset>
        <div class="grade">
          <label class="campo">Data de nascimento
            <input type="date" name="nascimento" value="${p.nascimento ?? ""}" max="${estado.hoje}" required>
          </label>
          <label class="campo">Altura (cm)
            <input type="number" name="altura" inputmode="decimal" min="1" step="0.5" value="${p.alturaCm ?? ""}" placeholder="ex.: 175" required>
          </label>
          <label class="campo">Peso de hoje (kg)
            <input type="number" name="peso" inputmode="decimal" min="1" step="0.1" value="${estado.pesoHoje ?? ""}" placeholder="ex.: 82,5" required>
          </label>
        </div>
        <label class="marcar"><input type="checkbox" name="temGordura" ${p.gordura ? "checked" : ""}> Sei meu percentual de gordura (opcional)</label>
        <div class="grade" id="gordura" ${p.gordura ? "" : "hidden"}>
          <label class="campo">Gordura (%)
            <input type="number" name="gordura" inputmode="decimal" min="1" max="99" step="0.1" value="${p.gordura?.percentual ?? ""}">
          </label>
          <label class="campo">Como foi medido
            <select name="metodo">
              ${metodos.map(([v, t]) => html`<option value="${v}" ${p.gordura?.metodo === v ? "selected" : ""}>${t}</option>`)}
            </select>
          </label>
          <p class="suave dica">Só DEXA, bioimpedância clínica ou dobras medidas por profissional entram no cálculo.
          As outras formas têm erro grande; nesse caso o app usa a fórmula padrão.</p>
        </div>
        ${erroBox}
        <div class="acoes"><button class="botao" type="submit">Continuar</button></div>
      </form>`;
    const f = cartao.querySelector("#f");
    f.temGordura.addEventListener("change", () => (cartao.querySelector("#gordura").hidden = !f.temGordura.checked));
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      enviando(cartao, f.querySelector("[type=submit]"), async () => {
        if (!f.sexo.value) throw new Error("Escolha o sexo biológico.");
        const corpo = {
          sexo: f.sexo.value,
          nascimento: f.nascimento.value,
          alturaCm: numero(f.altura.value),
          pesoKg: numero(f.peso.value),
          gordura: f.temGordura.checked ? { percentual: numero(f.gordura.value), metodo: f.metodo.value } : null,
        };
        await api("cadastro/corpo", { body: corpo });
        avancar();
      });
    });
  },

  // ---------- 2. Triagem de saúde (SPEC 3.6) ----------
  triagem(cartao, estado, avancar) {
    const t = estado.perfil.triagem;
    const perguntas = [
      ...(estado.perfil.sexo === "feminino" ? [["gravidezOuAmamentacao", "Você está grávida ou amamentando?"]] : []),
      ["historicoTranstornoAlimentar", "Você já teve algum transtorno alimentar (por exemplo anorexia, bulimia ou compulsão alimentar)?"],
      ["condicaoQueExigeAcompanhamento", "Você tem alguma condição de saúde que exige acompanhamento (por exemplo diabetes, doença renal ou uso de medicamentos que afetam o peso ou o apetite)?"],
    ];
    const marcado = (campo, valor) => (t && t[campo] === valor ? "checked" : "");
    cartao.innerHTML = html`
      <h1>Triagem de saúde</h1>
      <p class="suave">Perguntas rápidas de segurança. A idade é conferida pela sua data de nascimento.</p>
      <form id="f" novalidate>
        ${perguntas.map(([campo, texto]) => html`
          <fieldset class="campo">
            <legend>${texto}</legend>
            <div class="opcoes">
              <label><input type="radio" name="${campo}" value="nao" ${marcado(campo, false)}> Não</label>
              <label><input type="radio" name="${campo}" value="sim" ${marcado(campo, true)}> Sim</label>
            </div>
          </fieldset>`)}
        <div id="bloqueio" class="aviso atencao" hidden></div>
        ${erroBox}
        <div class="acoes"><button class="botao" type="submit">Continuar</button></div>
      </form>`;
    const f = cartao.querySelector("#f");
    const motivos = {
      menor_de_idade: "você tem menos de 18 anos",
      gravidez_ou_amamentacao: "gravidez ou amamentação",
      transtorno_alimentar: "histórico de transtorno alimentar",
      condicao_de_saude: "uma condição de saúde que exige acompanhamento",
    };
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      enviando(cartao, f.querySelector("[type=submit]"), async () => {
        const corpo = { gravidezOuAmamentacao: false };
        for (const [campo] of perguntas) {
          if (!f[campo].value) throw new Error("Responda todas as perguntas.");
          corpo[campo] = f[campo].value === "sim";
        }
        const r = await api("cadastro/triagem", { body: corpo });
        if (r.liberado) return avancar();
        const caixa = cartao.querySelector("#bloqueio");
        caixa.hidden = false;
        caixa.innerHTML = html`
          <strong>O lockin não vai gerar um plano de perda de peso neste caso.</strong>
          <p>Motivo: ${r.motivos.map((m) => motivos[m] ?? m).join("; ")}.</p>
          <p>Nessa situação, perder peso precisa de acompanhamento de um médico ou nutricionista.
          Se alguma resposta estiver errada, é só corrigir e continuar.</p>`;
      });
    });
  },

  // ---------- 3. Objetivo e meta (SPEC 3.2, decisões 25, 32 e 47) ----------
  meta(cartao, estado, avancar) {
    const atual = estado.rascunhoMeta ?? estado.metaAtiva;
    const ir = (tela, objetivo) => {
      if (tela === "ajuda") return ajudaObjetivo(cartao, estado, ir);
      if (tela === "detalhes") return detalhesObjetivo(cartao, estado, avancar, objetivo, ir);
      escolherObjetivo(cartao, estado, ir);
    };
    if (atual) ir("detalhes", objetivoDe(atual));
    else ir("escolher");
  },

  // ---------- 4. Rotina por perguntas (SPEC 3.3, decisões 50 e 58) ----------
  rotina(cartao, estado, avancar) {
    const pr = estado.perguntasRotina;
    const salvas = pr.respostas ?? {};
    const tipos = estado.rotina.dias.every((t) => t) ? [...estado.rotina.dias] : ["util", "util", "util", "util", "util", "folga", "folga"];
    const vazio = { sonoHoras: "", trabalho: undefined, trabalhoHoras: "", deslocamento: "", deslocamentoMinutos: "", tarefasMinutos: 0 };
    const r = { util: { ...vazio, ...salvas.util }, folga: { ...vazio, ...salvas.folga } };
    if (salvas.util && salvas.util.trabalho === null) r.util.trabalho = "";
    const usados = () => ["util", "folga"].filter((t) => tipos.includes(t));
    const TAREFAS = [0, 30, 60, 90, 120, 180];
    // Decisão 58: quem trabalha dirigindo já passa o deslocamento no trabalho; quem não trabalha fora não se desloca.
    const DIRIGINDO = "16010";
    const temDeslocamento = () => r.util.trabalho && r.util.trabalho !== DIRIGINDO;

    const sono = (t) => html`
      <label class="campo">Horas de sono
        <input type="number" min="1" max="16" step="0.5" inputmode="decimal" data-t="${t}" data-c="sonoHoras" value="${r[t].sonoHoras}" placeholder="ex.: 7">
      </label>`;
    const tarefas = (t) => html`
      <label class="campo">Tarefas de casa, compras ou passeios a pé
        <select data-t="${t}" data-c="tarefasMinutos">
          ${TAREFAS.map((m) => html`<option value="${m}" ${Number(r[t].tarefasMinutos) === m ? "selected" : ""}>${m === 0 ? "Quase nada" : m < 60 ? `${m} min por dia` : `${nf(m / 60, m % 60 ? 1 : 0)} h por dia`}</option>`)}
        </select>
      </label>`;

    const desenhar = () => {
      cartao.innerHTML = html`
        <h1>Sua rotina</h1>
        <p class="suave">O que mais muda o seu gasto fora do treino é o tipo de trabalho e quanto tempo você passa nele.
          Responda pensando num dia típico; o resto do dia conta como descanso.</p>

        <section class="bloco">
          <h2>Quais dias você trabalha?</h2>
          <div class="dias" role="group" aria-label="Tipo de cada dia">
            ${DIAS_SEMANA.map((d, i) => html`
              <button type="button" class="dia ${tipos[i]}" data-dia="${i}" aria-label="${d}: ${NOME_TIPO[tipos[i]]}">
                <span>${DIAS_CURTOS[i]}</span><small>${tipos[i] === "util" ? "Trabalho" : "Folga"}</small>
              </button>`)}
          </div>
          <p class="suave dica">Toque num dia para trocar entre trabalho e folga.</p>
        </section>

        ${usados().includes("util") ? html`
          <section class="bloco">
            <h2>Seu trabalho</h2>
            <p class="suave dica">Escolha o que mais se parece com o seu dia de trabalho.</p>
            <div class="lista-escolha">
              ${pr.trabalhos.map((x) => html`<label><input type="radio" name="trabalho" value="${x.codigo}" ${r.util.trabalho === x.codigo ? "checked" : ""}><span>${x.nome}</span></label>`)}
              <label><input type="radio" name="trabalho" value="" ${r.util.trabalho === "" ? "checked" : ""}><span>Não trabalho nem estudo fora de casa</span></label>
            </div>
            ${r.util.trabalho ? html`
              <label class="campo curto">Quantas horas por dia?
                <input type="number" min="0" max="16" step="0.5" inputmode="decimal" data-t="util" data-c="trabalhoHoras" value="${r.util.trabalhoHoras}" placeholder="ex.: 8">
              </label>` : ""}
          </section>

          ${temDeslocamento() ? html`
            <section class="bloco">
              <h2>Ida e volta do trabalho</h2>
              <div class="lista-escolha linha">
                ${pr.deslocamentos.map((x) => html`<label><input type="radio" name="deslocamento" value="${x.codigo}" ${r.util.deslocamento === x.codigo ? "checked" : ""}><span>${x.nome}</span></label>`)}
                <label><input type="radio" name="deslocamento" value="" ${!r.util.deslocamento ? "checked" : ""}><span>Trabalho perto ou em casa</span></label>
              </div>
              ${r.util.deslocamento ? html`
                <label class="campo curto">Quanto tempo, somando ida e volta? (minutos)
                  <input type="number" min="0" max="600" step="5" inputmode="numeric" data-t="util" data-c="deslocamentoMinutos" value="${r.util.deslocamentoMinutos}" placeholder="ex.: 60">
                </label>` : ""}
            </section>` : ""}

          <section class="bloco">
            <h2>${usados().includes("folga") ? "Sono e casa num dia de trabalho" : "Sono e casa"}</h2>
            <div class="grade">${sono("util")}${tarefas("util")}</div>
          </section>` : ""}

        ${usados().includes("folga") ? html`
          <section class="bloco">
            <h2>Num dia de folga</h2>
            <div class="grade">${sono("folga")}${tarefas("folga")}</div>
          </section>` : ""}

        ${erroBox}
        <div class="acoes"><button class="botao" id="continuar" type="button">${estado.foraDoCadastro ? "Salvar a rotina" : "Continuar"}</button></div>`;

      cartao.querySelectorAll("[data-dia]").forEach((b) =>
        b.addEventListener("click", () => {
          const i = Number(b.dataset.dia);
          tipos[i] = tipos[i] === "util" ? "folga" : "util";
          desenhar();
        }),
      );
      cartao.querySelectorAll("[data-c]").forEach((inp) => inp.addEventListener("input", () => (r[inp.dataset.t][inp.dataset.c] = inp.value)));
      cartao.querySelectorAll("[name=trabalho]").forEach((x) =>
        x.addEventListener("change", () => {
          r.util.trabalho = x.value;
          if (!temDeslocamento()) r.util.deslocamento = "";
          redesenharNoLugar();
        }),
      );
      cartao.querySelectorAll("[name=deslocamento]").forEach((x) =>
        x.addEventListener("change", () => {
          r.util.deslocamento = x.value;
          redesenharNoLugar();
        }),
      );

      const botao = cartao.querySelector("#continuar");
      botao.addEventListener("click", () =>
        enviando(cartao, botao, async () => {
          const dia = (t) => ({
            sonoHoras: numero(r[t].sonoHoras),
            trabalho: t === "util" && r.util.trabalho ? r.util.trabalho : null,
            trabalhoHoras: numero(r[t].trabalhoHoras) ?? 0,
            deslocamento: t === "util" && temDeslocamento() && r.util.deslocamento ? r.util.deslocamento : null,
            deslocamentoMinutos: numero(r[t].deslocamentoMinutos) ?? 0,
            tarefasMinutos: Number(r[t].tarefasMinutos) || 0,
          });
          if (usados().includes("util") && r.util.trabalho === undefined) throw new Error("Escolha com o que o seu trabalho se parece.");
          if (usados().includes("util") && r.util.trabalho && !(numero(r.util.trabalhoHoras) > 0)) throw new Error("Informe quantas horas você trabalha.");
          if (temDeslocamento() && r.util.deslocamento && !(numero(r.util.deslocamentoMinutos) > 0)) throw new Error("Informe o tempo de ida e volta.");
          for (const t of usados()) if (!(numero(r[t].sonoHoras) > 0)) throw new Error(`Informe as horas de sono do ${NOME_TIPO[t]}.`);
          const corpo = { tipos, util: dia("util"), folga: dia("folga") };
          // Decisão 82: depois do cadastro, salva e mostra o que mudou no gasto e na meta de calorias.
          if (estado.foraDoCadastro) return avancar(await api("rotina", { body: corpo }));
          await api("cadastro/rotina/perguntas", { body: corpo });
          avancar();
        }),
      );
    };

    // Redesenha sem pular a página para o topo (ao escolher uma opção que mostra ou esconde perguntas).
    const redesenharNoLugar = () => {
      const y = window.scrollY;
      desenhar();
      window.scrollTo(0, y);
    };

    desenhar();
    window.scrollTo(0, 0);
  },

  // ---------- 5. Treinos: já tenho minha ficha (SPEC 3.4) ou monte para mim (SPEC 3.8) ----------
  async treinos(cartao, estado, avancar) {
    const ir = async (modo, atual = estado) => {
      const depoisDeSalvar = () => recarregar("salva");
      if (modo === "manual") return treinosManual(cartao, atual, avancar, () => recarregar("inicio"));
      if (modo === "perguntas") {
        return perguntasTreino(cartao, atual, (ficha) => editorFicha(cartao, atual, fichaDaProposta(ficha), {
          titulo: "Sua ficha de treino",
          avisos: ficha.avisos.map((a) => textoAvisoTreino(a, atual.montadorTreino.divisoes)),
          aoSalvar: depoisDeSalvar, voltar: () => ir("perguntas"),
        }), () => recarregar("inicio"));
      }
      if (modo === "propria") {
        return quantosTreinos(cartao, (ficha) => editorFicha(cartao, atual, ficha, {
          titulo: "Digite a sua ficha",
          intro: 'Em cada treino, use "+ Escolher da lista" para pôr os exercícios da sua ficha e ajuste séries, repetições e descanso. Marque os dias de cada treino. Se um exercício não estiver na lista, escolha "Outro (digitar)" no fim dela.',
          aoSalvar: depoisDeSalvar, voltar: () => ir("propria"),
        }), () => recarregar("inicio-forcado"));
      }
      if (modo === "editar") return editorFicha(cartao, atual, fichaSalvaParaEditar(atual), { titulo: "Editar a ficha", aoSalvar: depoisDeSalvar, voltar: () => ir("salva") });
      if (modo === "salva") return Object.keys(atual.fichas).length ? fichaSalva(cartao, atual, avancar, ir) : treinosManual(cartao, atual, avancar, () => recarregar("inicio-forcado"));
      if (modo !== "inicio-forcado" && atual.treinos.length > 0) return ir(Object.keys(atual.fichas).length ? "salva" : "manual", atual);
      escolherComoTreinar(cartao, avancar, ir, atual);
    };
    // Volta ao começo com os dados atualizados (algo pode ter sido salvo ou removido).
    const recarregar = async (modo) => ir(modo, Object.assign(estado, await api("cadastro")));
    ir("inicio");
  },

  // ---------- 6. Alimentação: montar comigo (SPEC 3.8) ou informar a dieta (SPEC 3.5) ----------
  async alimentacao(cartao, estado, avancar) {
    const comTaco = await tacoInstalada();
    // Decisões 54 e 55: o gasto (basal, rotina, treinos), a meta e o semáforo completo vêm antes da dieta.
    try {
      estado.balanco = await api("cadastro/balanco");
      const quadro = document.createElement("section");
      quadro.className = "cartao balanco";
      cartao.before(quadro);
      desenharBalanco(quadro, estado.balanco, avancar, !estado.foraDoCadastro);
    } catch {
      estado.balanco = null;
    }
    const usados = ["util", "folga"].filter((t) => estado.rotina.dias.includes(t));
    const plano = estado.alimentacao[usados[0]] ?? [];
    const montado = plano.some((r) => r.opcoes.length > 1);
    const ir = (modo) => {
      if (modo === "manual") return planoManual(cartao, estado, avancar, comTaco, () => ir("inicio"));
      if (modo === "perguntas") return perguntasDieta(cartao, estado, (proposta) => cardapio(cartao, estado, avancar, proposta, ir), () => ir("inicio"));
      if (modo === "montado") return cardapio(cartao, estado, avancar, cardapioDoPlano(plano, estado.montadorDieta.medidas), ir);
      escolherComoMontar(cartao, comTaco, ir);
    };
    ir(plano.length === 0 ? "inicio" : montado && comTaco ? "montado" : "manual");
  },

  // ---------- 7. Revisão em três blocos (decisões 32 e 62) ----------
  async revisao(cartao, estado) {
    cartao.innerHTML = html`<p class="carregando">Calculando seu plano…</p>`;
    let r;
    try {
      r = await api("cadastro/revisao");
    } catch (e) {
      cartao.innerHTML = html`<h1>Revisão</h1><p class="aviso erro">${e.message}</p>`;
      return;
    }
    const p = r.previa;
    const m = r.meta;
    const manter = m.modo === "manter";
    const vermelho = p.cor === "vermelho";
    const metodo = r.tmb.formula === "katch-mcardle" ? "Katch-McArdle, com o seu % de gordura" : "Mifflin-St Jeor";
    const c = r.composicao;
    const ganhar = m.objetivo === "ganhar";
    const s = (ganhar ? SEMAFORO_GANHO : SEMAFORO)[p.cor];
    const refeicoes = estado.alimentacao[estado.rotina.dias.find((t) => t) ?? "util"] ?? [];
    const sessoes = estado.treinos.reduce((n, t) => n + t.diasDaSemana.length, 0);
    const avisoPlano = r.planos.some((pl) => pl.aviso);

    cartao.innerHTML = html`
      <h1>Revisão do seu plano</h1>
      <p class="suave">Três blocos com o essencial. Toque num bloco para ver os detalhes.</p>

      <div class="revisao-blocos">
        <details class="bloco-revisao">
          <summary>
            <span class="rotulo-bloco">1 · Seu objetivo</span>
            <strong>${manter ? `Definir o corpo` : html`${nf(r.pesoTendencia.kg, 1)} → ${nf(m.pesoAlvoKg, 1)} kg`}</strong>
            <small>${manter ? `peso de referência ${nf(m.pesoAlvoKg, 1)} kg` : ganhar ? `chegada estimada em ${dataBr(p.deficit.dataAlvo)}` : `até ${dataBr(p.deficit.dataAlvo)}`}</small>
          </summary>
          <div class="detalhes-bloco">${destinoHtml(p.destino ? p : { ...p, destino: r.destino })}</div>
        </details>

        <details class="bloco-revisao ${p.cor}">
          <summary>
            <span class="rotulo-bloco">2 · Suas calorias</span>
            <strong>${p.metaCalorica !== null ? `${nf(p.metaCalorica)} kcal` : "—"}</strong>
            <small><span class="luz-mini" aria-hidden="true"></span>${s.titulo}${manter ? " · no gasto do dia" : ganhar ? ` · ${nf(p.deficit.ganho?.kcalAMais ?? 0)} kcal acima do que mantém o peso` : ` · déficit de ${nf(p.deficit.D)} kcal`}</small>
          </summary>
          <div class="detalhes-bloco">
            <dl class="numeros conta">
              <div><dt>Basal</dt><dd>${nf(c.basal)} <span class="unidade">kcal</span></dd><small>${metodo}</small></div>
              <div><dt>Dia a dia</dt><dd>+${nf(c.rotina)} <span class="unidade">kcal</span></dd><small>trabalho, deslocamento e tarefas</small></div>
              <div><dt>Treinos</dt><dd>+${nf(c.treinos)} <span class="unidade">kcal</span></dd><small>média por dia</small></div>
              <div class="total"><dt>Meta de calorias</dt><dd>${p.metaCalorica !== null ? html`${nf(p.metaCalorica)} <span class="unidade">kcal</span>` : "—"}</dd><small>todos os dias da semana</small></div>
            </dl>
            ${manter ? "" : previaHtml(p, estado.hoje, { completo: true })}
          </div>
        </details>

        <details class="bloco-revisao ${avisoPlano ? "amarelo" : ""}">
          <summary>
            <span class="rotulo-bloco">3 · Seu plano</span>
            <strong>${refeicoes.length} refeiç${refeicoes.length === 1 ? "ão" : "ões"} · ${sessoes} treino${sessoes === 1 ? "" : "s"}</strong>
            <small>${nf(r.destino.proteina.gramas)} g de proteína por dia${avisoPlano ? " · dieta longe da meta" : ""}</small>
          </summary>
          <div class="detalhes-bloco">
            <h3>Dieta comparada à meta</h3>
            <ul class="itens">
              ${r.planos.map((pl) => html`
                <li>
                  <div><strong>${cap(NOME_TIPO[pl.tipo])}</strong>: ${nf(pl.total)} kcal
                    ${pl.diferenca !== undefined ? html`<div class="suave">${pl.diferenca >= 0 ? `${nf(pl.diferenca)} kcal acima` : `${nf(-pl.diferenca)} kcal abaixo`} da meta (${nf(Math.abs(pl.fracao) * 100, 0)}%)</div>` : ""}
                  </div>
                  ${pl.aviso ? html`<span class="etiqueta atencao">diferença grande</span>` : html`<span class="etiqueta ok">ok</span>`}
                </li>`)}
            </ul>
            ${avisoPlano ? html`<p class="aviso atencao">A dieta difere mais de 10% da meta de calorias.
              ${manter ? "Seguindo assim, o peso tende a sair do lugar." : "Seguindo assim, a chegada na data fica comprometida."}
              Dá para ajustar agora (etapa Alimentação) ou depois, na página Dieta.</p>` : ""}
            <h3>Treinos da semana</h3>
            ${estado.treinos.length ? html`<ul class="itens">${estado.treinos.map((t) => html`
              <li><div><strong>${t.grupoMuscular ?? (t.aproximado && t.atividadeReal ? t.atividadeReal : (estado.catalogo.grupos.flatMap((g) => g.atividades).find((a) => a.codigo === t.codigo)?.nome ?? t.codigo))}</strong>
                <div class="suave">${t.minutos} min · ${t.diasDaSemana.length}x por semana</div></div></li>`)}</ul>`
              : html`<p class="suave">Nenhum treino cadastrado.</p>`}
          </div>
        </details>
      </div>

      ${vermelho ? html`<p class="aviso erro">A meta está no vermelho: ${p.motivos.filter((x) => MOTIVOS_SEMAFORO[x]).map((x) => MOTIVOS_SEMAFORO[x]).join("; ")}.
        ${ganhar ? "Escolha um peso de chegada menor para continuar." : "Ajuste a data da meta (ou some treinos) para continuar."}</p>` : ""}
      ${erroBox}
      <div class="acoes">
        ${vermelho
          ? html`<a class="botao" href="#/cadastro/meta">Ajustar a meta</a>`
          : html`<button class="botao" id="concluir" type="button">Salvar e começar</button>`}
      </div>
      <p class="suave dica">O lockin faz estimativas e não substitui a orientação de um nutricionista, médico ou educador físico.</p>`;

    const botao = cartao.querySelector("#concluir");
    botao?.addEventListener("click", () =>
      enviando(cartao, botao, async () => {
        await api("cadastro/concluir", { body: {} });
        irPara("/");
      }),
    );
  },
};

/** Caixa do semáforo com os números da prévia (SPEC 5). */
export function previaHtml(p, hoje, opcoes = {}) {
  if (p.deficit.ganho) return ganhoHtml(p, opcoes);
  const d = p.deficit;
  const s = SEMAFORO[p.cor];
  if (d.metaAtingida) {
    return html`<div class="semaforo verde"><strong>Você já está no peso-alvo.</strong> Não há déficit a cumprir.</div>`;
  }
  const motivos = p.motivos.filter((x) => MOTIVOS_SEMAFORO[x]).map((x) => MOTIVOS_SEMAFORO[x]);
  return html`
    <div class="semaforo ${p.cor}">
      <div class="semaforo-topo"><span class="luz" aria-hidden="true"></span><strong>${s.titulo}</strong>: ${s.texto}</div>
      ${motivos.length ? html`<p>Porque ${motivos.join("; ")}.</p>` : ""}
      <ul>
        <li>Ritmo: <strong>${nf(d.ritmoPercentualSemana, 2)}%</strong> do peso por semana (${nf(d.ritmoKgSemana, 2)} kg/semana)</li>
        <li>Chegada: <strong>${dataBr(d.dataAlvo)}</strong> (${nf(d.diasRestantes)} dias)</li>
        <li>Déficit: <strong>${nf(d.D)} kcal</strong> por dia</li>
        ${p.metaCalorica !== null && !opcoes.completo ? html`<li>Meta de calorias: <strong>${nf(p.metaCalorica)} kcal</strong> por dia</li>` : ""}
      </ul>
      ${!p.semaforoCompleto ? html`<p class="suave dica">Por enquanto o semáforo olha só o ritmo. Depois da rotina e dos treinos, a revisão confere
        também o mínimo de calorias e o tamanho do déficit.</p>` : ""}
      ${p.cor === "vermelho" && p.sugestao && opcoes.completo ? html`
        <p>Para sair do vermelho, escolha uma data a partir de <strong>${dataBr(p.sugestao.primeiraSegura) || "—"}</strong>
        ${p.sugestao.primeiraVerde ? html`(verde a partir de <strong>${dataBr(p.sugestao.primeiraVerde)}</strong>)` : ""}.</p>` : ""}
      ${p.cor === "vermelho" && p.sugestao && !opcoes.completo ? html`
        <p>Datas mais seguras para esse peso-alvo:</p>
        <div class="sugestoes">
          ${p.sugestao.primeiraSegura ? html`<button type="button" class="botao secundario pequeno" data-usar="${p.sugestao.primeiraSegura}">A partir de ${dataBr(p.sugestao.primeiraSegura)} (sai do vermelho)</button>` : ""}
          ${p.sugestao.primeiraVerde ? html`<button type="button" class="botao secundario pequeno" data-usar="${p.sugestao.primeiraVerde}">A partir de ${dataBr(p.sugestao.primeiraVerde)} (verde)</button>` : ""}
        </div>` : ""}
    </div>`;
}

/** Explica em português os erros da meta. */
export function mensagemMeta(e) {
  if (e.codigo === "META_INSEGURA" && e.detalhes?.imc !== undefined) {
    return `Com esse peso-alvo seu IMC ficaria em ${nf(e.detalhes.imc, 1)}, abaixo do mínimo de ${nf(e.detalhes.imcMinimo, 1)}. Escolha um peso-alvo maior.`;
  }
  if (e.codigo === "DATA_ALVO_PASSADA") return "A data-alvo precisa ser depois de hoje.";
  return e.message;
}

// ---------- Alimentação: plano informado à mão (SPEC 3.5) ----------

/** Editor do plano que a pessoa já segue. `voltar` leva de volta à escolha entre montar ou informar. */
async function planoManual(cartao, estado, avancar, comTaco, voltar) {
  const usados = ["util", "folga"].filter((t) => estado.rotina.dias.includes(t));
  const vazio = () => ({ alimento: "", quantidade: "", unidade: "g", kcal: "", tacoId: null });
  const padrao = () => ["Café da manhã", "Almoço", "Lanche", "Jantar"].map((nome) => ({ nome, itens: [vazio()] }));
  const planos = {};
  for (const t of usados) {
    planos[t] = estado.alimentacao[t].length
      ? estado.alimentacao[t].map((r) => ({ nome: r.nome, itens: r.itens.map((i) => ({ ...i })) }))
      : padrao();
  }
  let aba = usados[0];
  const temOpcoes = usados.some((t) => estado.alimentacao[t].some((r) => r.opcoes.length > 1));

  const itemVazio = (i) => !String(i.alimento).trim() && numero(i.quantidade) === null && numero(i.kcal) === null;
  const totalDia = (t) => planos[t].reduce((s, r) => s + r.itens.reduce((x, i) => x + (numero(i.kcal) || 0), 0), 0);

  const desenhar = () => {
    cartao.innerHTML = html`
      <button type="button" class="link" id="voltar">← Voltar</button>
      <h1>Seu plano alimentar</h1>
      <p class="suave">Informe o que você já come num dia típico. O app confere se o total combina com a sua meta.</p>
      ${temOpcoes ? html`<p class="aviso atencao">Seu cardápio montado tem várias opções por refeição. Aqui aparece só a
        primeira opção de cada uma; se salvar por aqui, as outras opções saem do plano.</p>` : ""}
      ${comTaco
        ? html`<p class="aviso info">Comece a digitar o nome do alimento e escolha na lista: as calorias vêm da
          <strong>tabela brasileira de alimentos (TACO)</strong>, pela quantidade em gramas. Se não achar o alimento,
          digite as calorias à mão (do rótulo ou de um app de nutrição).</p>`
        : html`<p class="aviso info">Informe as calorias de cada alimento (do rótulo ou de um app de nutrição).
          A busca na tabela TACO aparece quando ela estiver instalada (comando <code>npm run taco</code>).</p>`}
      ${usados.length > 1 ? html`<div class="abas" role="tablist">
        ${usados.map((t) => html`<button type="button" role="tab" class="aba" data-aba="${t}" aria-selected="${t === aba}">${cap(NOME_TIPO[t])}</button>`)}
      </div>` : ""}
      ${aba === "folga" && usados.includes("util") ? html`<button type="button" class="botao secundario pequeno" id="copiar">Copiar do dia útil</button>` : ""}
      ${planos[aba].map((r, ri) => html`
        <div class="refeicao">
          <div class="refeicao-topo">
            <input type="text" class="nome-refeicao" data-r="${ri}" value="${r.nome}" aria-label="Nome da refeição" maxlength="40">
            <button type="button" class="link" data-remover-r="${ri}">Remover refeição</button>
          </div>
          <table class="tabela alimentos">
            <thead><tr><th>Alimento</th><th>Qtd.</th><th>Unidade</th><th>kcal</th><th></th></tr></thead>
            <tbody>
              ${r.itens.map((i, ii) => html`
                <tr class="${i.tacoId ? "da-taco" : ""}">
                  <td class="com-busca">
                    <input type="text" data-r="${ri}" data-i="${ii}" data-c="alimento" value="${i.alimento}" placeholder="ex.: arroz branco"
                      aria-label="Alimento" autocomplete="off">
                    ${i.tacoId ? html`<span class="etiqueta ok" title="Calorias da tabela TACO">TACO</span>` : ""}
                  </td>
                  <td><input type="number" min="0" step="any" inputmode="decimal" data-r="${ri}" data-i="${ii}" data-c="quantidade" value="${i.quantidade}" aria-label="Quantidade"></td>
                  <td><input type="text" data-r="${ri}" data-i="${ii}" data-c="unidade" value="${i.unidade}" list="unidades" aria-label="Unidade" ${i.tacoId ? "readonly" : ""}></td>
                  <td><input type="number" min="0" step="any" inputmode="decimal" data-r="${ri}" data-i="${ii}" data-c="kcal" value="${i.kcal}" aria-label="Calorias" ${i.tacoId ? "readonly" : ""}></td>
                  <td><button type="button" class="link" data-remover-i="${ri}:${ii}" aria-label="Remover alimento">✕</button></td>
                </tr>`)}
            </tbody>
          </table>
          <button type="button" class="link" data-novo-i="${ri}">+ alimento</button>
        </div>`)}
      <datalist id="unidades"><option value="g"><option value="ml"><option value="unidade"><option value="colher"><option value="fatia"><option value="xícara"><option value="porção"></datalist>
      <button type="button" class="botao secundario pequeno" id="novaRefeicao">+ refeição</button>
      <p class="soma" id="total"></p>
      ${erroBox}
      <div class="acoes"><button class="botao" id="continuar" type="button">Continuar</button></div>`;
    mostrarTotal();

    cartao.querySelectorAll("[data-aba]").forEach((b) => b.addEventListener("click", () => ((aba = b.dataset.aba), desenhar())));
    cartao.querySelector("#voltar").addEventListener("click", voltar);
    cartao.querySelector("#copiar")?.addEventListener("click", () => {
      planos.folga = structuredClone(planos.util);
      desenhar();
    });
    cartao.querySelectorAll(".nome-refeicao").forEach((inp) => inp.addEventListener("input", () => (planos[aba][inp.dataset.r].nome = inp.value)));
    cartao.querySelectorAll("input[data-c]").forEach((inp) =>
      inp.addEventListener("input", () => {
        const item = planos[aba][inp.dataset.r].itens[inp.dataset.i];
        item[inp.dataset.c] = inp.value;
        if (inp.dataset.c === "kcal") mostrarTotal();
        if (item.tacoId && inp.dataset.c === "quantidade") recalcular(item, inp);
        if (item.tacoId && inp.dataset.c === "alimento") {
          // Mudou o nome: deixa de ser o alimento da TACO e vira um item digitado.
          item.tacoId = null;
          const linha = inp.closest("tr");
          linha.classList.remove("da-taco");
          linha.querySelector(".etiqueta")?.remove();
          linha.querySelectorAll("[data-c=unidade], [data-c=kcal]").forEach((x) => x.removeAttribute("readonly"));
        }
      }),
    );
    if (comTaco) cartao.querySelectorAll("input[data-c=alimento]").forEach((inp) => ligarBusca(inp));
    cartao.querySelectorAll("[data-novo-i]").forEach((b) => b.addEventListener("click", () => (planos[aba][b.dataset.novoI].itens.push(vazio()), desenhar())));
    cartao.querySelectorAll("[data-remover-i]").forEach((b) =>
      b.addEventListener("click", () => {
        const [ri, ii] = b.dataset.removerI.split(":").map(Number);
        planos[aba][ri].itens.splice(ii, 1);
        if (planos[aba][ri].itens.length === 0) planos[aba][ri].itens.push(vazio());
        desenhar();
      }),
    );
    cartao.querySelectorAll("[data-remover-r]").forEach((b) => b.addEventListener("click", () => (planos[aba].splice(Number(b.dataset.removerR), 1), desenhar())));
    cartao.querySelector("#novaRefeicao").addEventListener("click", () => (planos[aba].push({ nome: "Nova refeição", itens: [vazio()] }), desenhar()));

    const botao = cartao.querySelector("#continuar");
    botao.addEventListener("click", () =>
      enviando(cartao, botao, async () => {
        for (const t of usados) {
          const refeicoes = planos[t]
            .map((r) => ({
              nome: r.nome,
              itens: r.itens.filter((i) => !itemVazio(i)).map((i) =>
                i.tacoId
                  ? { tacoId: i.tacoId, quantidade: numero(i.quantidade) }
                  : { alimento: i.alimento, quantidade: numero(i.quantidade), unidade: i.unidade, kcal: numero(i.kcal) },
              ),
            }))
            .filter((r) => r.itens.length > 0);
          if (refeicoes.length === 0) {
            aba = t;
            desenhar();
            throw new Error(`Informe pelo menos uma refeição do ${NOME_TIPO[t]}.`);
          }
          try {
            await api("cadastro/alimentacao", { body: { tipo: t, refeicoes } });
          } catch (e) {
            aba = t;
            desenhar();
            throw new Error(`${cap(NOME_TIPO[t])}: ${e.message}`);
          }
        }
        await api("cadastro/etapa", { body: { etapa: "alimentacao" } });
        avancar();
      }),
    );
  };

  const mostrarTotal = () => (cartao.querySelector("#total").textContent = `Total do ${NOME_TIPO[aba]}: ${nf(totalDia(aba))} kcal`);

  /** Calorias de um item da TACO pela quantidade em gramas: quem calcula é o servidor (motor). */
  const recalcular = aoParar(async (item, inp) => {
    const campoKcal = inp.closest("tr")?.querySelector("[data-c=kcal]");
    item.kcal = await kcalDaPorcao(item.tacoId, numero(item.quantidade));
    if (campoKcal) campoKcal.value = item.kcal;
    mostrarTotal();
  }, 250);

  /** Ao escolher um alimento da TACO, o item passa a usar gramas e as calorias da tabela. */
  const ligarBusca = (inp) =>
    ligarBuscaTaco(inp, async (a) => {
      const item = planos[aba][inp.dataset.r].itens[inp.dataset.i];
      const qtd = numero(item.quantidade) > 0 && item.unidade === "g" ? item.quantidade : 100;
      Object.assign(item, { tacoId: a.id, alimento: a.nome, unidade: "g", quantidade: qtd });
      item.kcal = await kcalDaPorcao(a.id, numero(qtd));
      desenhar();
      cartao.querySelector(`input[data-r="${inp.dataset.r}"][data-i="${inp.dataset.i}"][data-c=quantidade]`)?.select();
    });

  desenhar();
}

// ---------- Alimentação: montador de dieta (SPEC 3.8, decisão 45) ----------

/** Primeira tela: montar a dieta com o app ou informar a que a pessoa já segue. */
function escolherComoMontar(cartao, comTaco, ir) {
  cartao.innerHTML = html`
    <h1>Sua alimentação</h1>
    <p class="suave">Como você prefere começar?</p>
    <div class="escolhas">
      <button type="button" class="escolha" data-ir="perguntas" ${comTaco ? "" : "disabled"}>
        <strong>Monte minha dieta</strong>
        <span>Responda 4 perguntas rápidas e receba opções prontas para cada refeição, já na quantidade certa para a sua meta.</span>
      </button>
      <button type="button" class="escolha" data-ir="manual">
        <strong>Já tenho minha dieta</strong>
        <span>Informe o que você já come num dia típico. O app confere se combina com a sua meta.</span>
      </button>
    </div>
    ${comTaco ? "" : html`<p class="aviso info">Para o app montar a dieta, a tabela de alimentos (TACO) precisa estar
      instalada (comando <code>npm run taco</code>).</p>`}`;
  cartao.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.ir)));
}

const DESCRICAO_REFEICOES = {
  3: "café da manhã, almoço e jantar",
  4: "café da manhã, almoço, lanche da tarde e jantar",
  5: "café da manhã, lanche da manhã, almoço, lanche da tarde e jantar",
};

/** Perguntas do montador. `aoPropor(proposta)` recebe o cardápio que o servidor montou. */
function perguntasDieta(cartao, estado, aoPropor, voltar) {
  const m = estado.montadorDieta;
  const r = m.respostas ?? { refeicoesPorDia: 4, estilo: "tudo", alergias: [], naoCome: [] };
  const marcas = (nome, lista) =>
    m.restricoes.map((x) => html`<label><input type="checkbox" name="${nome}" value="${x.codigo}" ${lista.includes(x.codigo) ? "checked" : ""}> ${x.nome}</label>`);
  cartao.innerHTML = html`
    <button type="button" class="link" id="voltar">← Voltar</button>
    <h1>Vamos montar sua dieta</h1>
    <p class="suave">Quatro perguntas rápidas. Depois você recebe opções para cada refeição e pode trocar o que quiser.</p>
    <form id="f" novalidate>
      <fieldset class="campo"><legend>1. Quantas refeições você quer fazer por dia?</legend>
        <div class="opcoes coluna">
          ${m.quantidades.map((n) => html`<label><input type="radio" name="refeicoes" value="${n}" ${r.refeicoesPorDia === n ? "checked" : ""}>
            <span><strong>${n} refeições</strong> <span class="suave">(${DESCRICAO_REFEICOES[n] ?? ""})</span></span></label>`)}
        </div>
      </fieldset>
      <fieldset class="campo"><legend>2. Como você come?</legend>
        <div class="opcoes coluna">
          ${m.estilos.map((e) => html`<label><input type="radio" name="estilo" value="${e.codigo}" ${r.estilo === e.codigo ? "checked" : ""}> ${e.nome}</label>`)}
        </div>
      </fieldset>
      <fieldset class="campo"><legend>3. Tem alergia ou intolerância a algum destes? <small class="suave">(se não tiver, deixe tudo em branco)</small></legend>
        <div class="opcoes coluna">${marcas("alergias", r.alergias)}</div>
      </fieldset>
      <fieldset class="campo"><legend>4. Tem algum que você não come ou não gosta? <small class="suave">(se come de tudo, deixe em branco)</small></legend>
        <div class="opcoes coluna">${marcas("naoCome", r.naoCome)}</div>
      </fieldset>
      ${erroBox}
      <div class="acoes"><button class="botao" type="submit">Ver minhas opções</button></div>
    </form>`;
  window.scrollTo(0, 0);
  cartao.querySelector("#voltar").addEventListener("click", voltar);
  const f = cartao.querySelector("#f");
  f.addEventListener("submit", (ev) => {
    ev.preventDefault();
    enviando(cartao, f.querySelector("[type=submit]"), async () => {
      const marcados = (nome) => [...f.querySelectorAll(`[name=${nome}]:checked`)].map((x) => x.value);
      const escolhida = f.querySelector("[name=refeicoes]:checked");
      const estilo = f.querySelector("[name=estilo]:checked");
      if (!escolhida) throw new Error("Escolha quantas refeições por dia.");
      if (!estilo) throw new Error("Escolha como você come.");
      const respostas = { refeicoesPorDia: Number(escolhida.value), estilo: estilo.value, alergias: marcados("alergias"), naoCome: marcados("naoCome") };
      const proposta = await api("cadastro/dieta/propor", { body: respostas });
      m.respostas = respostas;
      aoPropor(proposta);
    });
  });
}

/** Nome da medida ao lado do número digitado: "unidade" ou "unidades", "concha média" ou "conchas médias". */
function nomeMedida(m) {
  return (Number(m.quantidade) || 0) > 1 ? m.plural : m.singular;
}

/** Medida caseira de um item salvo (o plano guarda gramas; a medida vem da tabela do cardápio). */
function medidaDoItem(medidas, i) {
  const m = i.tacoId ? medidas?.[String(i.tacoId)] : null;
  if (!m) return null;
  // Decisão 67: sempre na medida caseira, mesmo quando a porção salva não cai numa meia medida (ex.: 1,3 unidade).
  const quantidade = Math.round((i.quantidade / m.gramas) * 100) / 100;
  return { quantidade, singular: m.singular, plural: m.plural, gramasPorMedida: m.gramas, passo: m.passo, ml: Boolean(m.ml) };
}

/** Cardápio já salvo no plano, no mesmo formato da proposta do servidor. */
function cardapioDoPlano(plano, medidas) {
  return {
    metaKcal: null,
    refeicoes: plano.map((r) => ({
      nome: r.nome,
      alvoKcal: null,
      opcoes: r.opcoes.map((o) => ({
        nome: o.nome ?? `Opção ${o.numero}`,
        itens: o.itens.map((i) => ({ tacoId: i.tacoId, nome: i.alimento, gramas: i.quantidade, kcal: i.kcal, macros: i.macros ?? null, medida: medidaDoItem(medidas, i) })),
      })),
    })),
  };
}

/**
 * Mostra as opções de cada refeição. A pessoa pode pedir outras opções, tirar uma opção e mudar as gramas
 * (as calorias são recalculadas pelo servidor). "Usar este cardápio" salva para todos os tipos de dia.
 */
function cardapio(cartao, estado, avancar, proposta, ir) {
  const usados = ["util", "folga"].filter((t) => estado.rotina.dias.includes(t));
  const refeicoes = structuredClone(proposta.refeicoes);
  const deslocamentos = refeicoes.map(() => 0);
  let metaKcal = proposta.metaKcal;

  const kcalOpcao = (o) => o.itens.reduce((s, i) => s + (Number(i.kcal) || 0), 0);
  const totalDia = () => refeicoes.reduce((s, r) => s + Math.max(...r.opcoes.map(kcalOpcao)), 0);
  const macro = (o, k) => o.itens.reduce((s, i) => s + (i.macros?.[k] ?? 0), 0);
  const macrosTexto = (o) =>
    o.itens.some((i) => i.macros)
      ? `Proteína ${nf(macro(o, "proteinaG"))} g · Carbo ${nf(macro(o, "carboidratoG"))} g · Gordura ${nf(macro(o, "lipidiosG"))} g`
      : "";
  const metaProteina = estado.balanco?.proteina?.gramas ?? null;
  // Decisão 103: na página Dieta (fora do cadastro), a dieta já foi escolhida. Os botões do cadastro somem:
  // "Salvar alterações" só aparece depois de mudar algo, e montar outro cardápio fica recolhido.
  const escolhida = Boolean(estado.foraDoCadastro);
  let alterado = false;
  const marcarAlterado = () => {
    alterado = true;
    const b = cartao.querySelector("#usar");
    if (b) b.hidden = false;
  };

  const desenhar = () => {
    cartao.innerHTML = html`
      <h1>Seu cardápio</h1>
      ${escolhida ? html`<p class="suave">Em cada refeição, coma qualquer uma das opções. Para mudar, altere as quantidades ou troque as opções.</p>` : html`
      <p class="suave">Cada refeição tem opções com praticamente as mesmas calorias. No dia a dia, coma <strong>qualquer uma</strong>
        delas: o "Segui o plano" vale para todas. Você pode mudar as gramas ou trocar as opções.</p>
      ${metaKcal ? html`<p><strong>Sua meta:</strong> ${nf(metaKcal)} kcal por dia.</p>` : ""}`}
      ${refeicoes.map((r, ri) => html`
        <section class="refeicao">
          <div class="refeicao-topo">
            <h2>${r.nome}</h2>
            ${r.alvoKcal ? html`<span class="suave">cerca de ${nf(r.alvoKcal)} kcal</span>` : ""}
          </div>
          <div class="opcoes-refeicao">
            ${r.opcoes.map((o, oi) => html`
              <article class="opcao">
                <h3>${o.nome}</h3>
                <ul>
                  ${o.itens.map((i, ii) => html`
                    <li>
                      <span class="alimento-nome">${i.nome}</span>
                      ${i.medida ? html`
                        <span class="porcao">
                          <input type="number" min="${i.medida.passo}" step="${i.medida.passo}" inputmode="decimal" value="${i.medida.quantidade}"
                            aria-label="Quantidade de ${i.nome} em ${i.medida.plural}" data-r="${ri}" data-o="${oi}" data-i="${ii}">
                          <span class="medida" id="m-${ri}-${oi}-${ii}">${nomeMedida(i.medida)}</span>
                        </span>
                        <small class="suave porcao-extra" id="k-${ri}-${oi}-${ii}">≈ ${nf(i.gramas)} ${i.medida?.ml ? "ml" : "g"} · ${nf(i.kcal)} kcal</small>` : html`
                        <span class="porcao">
                          <input type="number" min="1" step="5" inputmode="numeric" value="${i.gramas}" aria-label="Gramas de ${i.nome}"
                            data-r="${ri}" data-o="${oi}" data-i="${ii}"> <span class="medida">g</span>
                        </span>
                        <small class="suave porcao-extra" id="k-${ri}-${oi}-${ii}">${nf(i.kcal)} kcal</small>`}
                    </li>`)}
                </ul>
                <p class="total-opcao" id="t-${ri}-${oi}">${nf(kcalOpcao(o))} kcal</p>
                <p class="macros-opcao" id="mo-${ri}-${oi}">${macrosTexto(o)}</p>
                ${r.opcoes.length > 1 ? html`<button type="button" class="link" data-tirar="${ri}:${oi}">Tirar esta opção</button>` : ""}
              </article>`)}
          </div>
          <div class="acoes esquerda">
            ${escolhida ? html`<button type="button" class="botao pequeno" data-montar="${ri}">Montar minha opção</button>` : ""}
            ${estado.montadorDieta.respostas ? html`<button type="button" class="botao secundario pequeno" data-outras="${ri}">Ver outras opções</button>` : ""}
          </div>
          <div class="montar-opcao" id="montar-${ri}" hidden></div>
        </section>`)}
      <p class="soma" id="total"></p>
      <div id="proteinaDia"></div>
      ${erroBox}
      ${escolhida ? html`
      <div class="acoes salvar-cardapio">
        <button class="botao" id="usar" type="button" ${alterado ? "" : "hidden"}>Salvar alterações</button>
      </div>
      <details class="mais-opcoes">
        <summary>Montar outro cardápio</summary>
        <div class="acoes esquerda">
          <button class="botao secundario pequeno" id="refazer" type="button">Refazer as perguntas</button>
          <button class="botao secundario pequeno" id="manual" type="button">Informar minha dieta</button>
        </div>
      </details>` : html`
      <div class="acoes">
        <button class="botao" id="usar" type="button">Usar este cardápio</button>
        <button class="botao secundario" id="refazer" type="button">Refazer as perguntas</button>
        <button class="link" id="manual" type="button">Prefiro informar minha dieta</button>
      </div>`}`;
    mostrarTotal();

    cartao.querySelectorAll("input[data-r]").forEach((inp) => inp.addEventListener("input", () => {
      marcarAlterado();
      recalcular(inp);
    }));
    cartao.querySelectorAll("[data-tirar]").forEach((b) =>
      b.addEventListener("click", () => {
        const [ri, oi] = b.dataset.tirar.split(":").map(Number);
        refeicoes[ri].opcoes.splice(oi, 1);
        alterado = true;
        desenhar();
      }),
    );
    cartao.querySelectorAll("[data-outras]").forEach((b) =>
      b.addEventListener("click", () =>
        enviando(cartao, b, async () => {
          const ri = Number(b.dataset.outras);
          deslocamentos[ri] += 1;
          const nova = await api("cadastro/dieta/propor", { body: { ...estado.montadorDieta.respostas, deslocamentos } });
          metaKcal = nova.metaKcal;
          // Troca só a refeição pedida; se a quantidade de refeições mudou, troca tudo.
          if (nova.refeicoes.length === refeicoes.length && nova.refeicoes[ri].nome === refeicoes[ri].nome) refeicoes[ri] = nova.refeicoes[ri];
          else refeicoes.splice(0, refeicoes.length, ...nova.refeicoes);
          alterado = true;
          desenhar();
        }),
      ),
    );
    cartao.querySelector("#refazer").addEventListener("click", () => ir("perguntas"));
    cartao.querySelector("#manual").addEventListener("click", () => ir("manual"));
    cartao.querySelectorAll("[data-montar]").forEach((b) =>
      b.addEventListener("click", () => {
        const ri = Number(b.dataset.montar);
        cartao.querySelectorAll(".montar-opcao").forEach((c) => ((c.hidden = true), (c.innerHTML = "")));
        montarOpcao(cartao.querySelector(`#montar-${ri}`), ri);
      }),
    );
    const usar = cartao.querySelector("#usar");
    usar.addEventListener("click", () => enviando(cartao, usar, salvar));
  };

  const salvar = async () => {
    for (const r of refeicoes) for (const o of r.opcoes) for (const i of o.itens) {
      if (!(numero(i.gramas) > 0)) throw new Error(`Informe as gramas de "${i.nome}" (${r.nome}).`);
    }
    const corpo = refeicoes.map((r) => ({
      nome: r.nome,
      opcoes: r.opcoes.map((o) => ({
        nome: o.nome,
        itens: o.itens.map((i) => ({ tacoId: i.tacoId, quantidade: numero(i.gramas), apelido: i.nome })),
      })),
    }));
    for (const t of usados) await api("cadastro/alimentacao", { body: { tipo: t, refeicoes: corpo } });
    await api("cadastro/etapa", { body: { etapa: "alimentacao" } });
    avancar();
  };

  /**
   * Decisão 119, "Montar minha opção": a pessoa escolhe os alimentos e as quantidades; o servidor mostra o alvo da
   * refeição, as calorias e os macros do que ela montou e pode ajustar as quantidades ao alvo. A opção pronta entra
   * no cardápio no lugar de uma das opções (ou como nova, se a refeição tiver menos de três) e o cardápio é salvo.
   */
  const montarOpcao = (caixa, ri) => {
    const r = refeicoes[ri];
    const medidas = estado.montadorDieta.medidas ?? {};
    const itens = [];
    let nome = "";
    let ajuda = null;
    const gramasDe = (i) => (i.medida ? numero(i.valor) * i.medida.gramas : numero(i.valor));
    const lista = () => itens.filter((i) => gramasDe(i) > 0).map((i) => ({ tacoId: i.tacoId, quantidade: gramasDe(i) }));
    const textoQtd = (i) => (i.medida ? `${(numero(i.valor) || 0) > 1 ? i.medida.plural : i.medida.singular} (≈ ${nf(gramasDe(i) || 0)} ${i.medida.ml ? "ml" : "g"})` : "g");

    const desenharAjuda = () => {
      const alvo = caixa.querySelector(".ajuda-opcao");
      if (!alvo) return;
      if (!ajuda) return (alvo.innerHTML = "");
      const fracao = ajuda.alvoKcal > 0 ? Math.min(ajuda.kcal / ajuda.alvoKcal, 1) : 0;
      const dif = Math.round(ajuda.kcal - ajuda.alvoKcal);
      const perto = Math.abs(dif) <= ajuda.alvoKcal * 0.05;
      const cor = perto ? "var(--verde)" : dif > 0 ? "var(--vermelho)" : "var(--amarelo)";
      alvo.innerHTML = html`
        <p><strong>Alvo desta refeição:</strong> ~${nf(ajuda.alvoKcal)} kcal · ${nf(ajuda.alvoProteinaG)} g de proteína</p>
        <div class="barra fina" role="img" aria-label="${nf(fracao * 100)}% do alvo"><span style="width:${(fracao * 100).toFixed(1)}%;background:${cor}"></span></div>
        <p class="suave">Sua opção: <strong>${nf(ajuda.kcal)} kcal</strong> · P ${nf(ajuda.proteinaG)} g · C ${nf(ajuda.carboidratoG)} g · G ${nf(ajuda.lipidiosG)} g
          · ${perto ? "na medida" : dif > 0 ? `${nf(dif)} kcal acima` : `faltam ${nf(-dif)} kcal`}</p>
        ${ajuda.proteinaG < ajuda.alvoProteinaG * 0.8 ? html`<p class="suave dica">Pouca proteína para esta refeição: inclua ovo, carne, frango, peixe, iogurte ou queijo.</p>` : ""}
        ${!perto && ajuda.ajustada ? html`<button type="button" class="botao secundario pequeno" id="ajustarAlvo">Ajustar as quantidades ao alvo</button>` : ""}`;
      alvo.querySelector("#ajustarAlvo")?.addEventListener("click", () => {
        for (const a of ajuda.ajustada) {
          const i = itens.find((x) => x.tacoId === a.tacoId);
          if (i) i.valor = i.medida ? Math.round((a.gramas / i.medida.gramas) * 100) / 100 : Math.round(a.gramas);
        }
        desenharMontagem();
      });
    };
    const pedirAjuda = aoParar(async () => {
      const l = lista();
      ajuda = l.length ? await api("dieta/ajuda-opcao", { body: { refeicao: r.nome, itens: l } }).catch(() => null) : null;
      desenharAjuda();
    }, 250);

    const desenharMontagem = () => {
      caixa.hidden = false;
      const vagas = r.opcoes.length < 3;
      caixa.innerHTML = html`
        <h3>Sua opção para ${r.nome.toLowerCase()}</h3>
        <label class="campo">Nome (opcional)<input type="text" id="nomeMinha" maxlength="60" placeholder="ex.: meu café de sempre" value="${nome}"></label>
        <ul class="editor-itens">
          ${itens.map((i, n) => html`
            <li>
              <span class="nome-item">${i.nome}</span>
              <span class="porcao">
                <input type="number" min="0" step="${i.medida ? i.medida.passo : 5}" inputmode="decimal" value="${i.valor}" data-n="${n}" aria-label="Quantidade de ${i.nome}">
                <span class="medida">${textoQtd(i)}</span>
                <button type="button" class="tirar" data-tirar-m="${n}" aria-label="Tirar ${i.nome}" title="Tirar">✕</button>
              </span>
            </li>`)}
        </ul>
        <div class="com-busca-linha"><input type="text" placeholder="+ adicionar alimento (ex.: ovo cozido)" aria-label="Adicionar alimento" id="buscaMinha"></div>
        <div class="ajuda-opcao" aria-live="polite"></div>
        ${itens.length ? html`<label class="campo">Entra no cardápio
          <select id="vagaMinha">
            ${vagas ? html`<option value="nova">como nova opção</option>` : ""}
            ${r.opcoes.map((o, oi) => html`<option value="${oi}">no lugar de: ${o.nome}</option>`)}
          </select></label>` : ""}
        <p class="aviso erro" role="alert" hidden></p>
        <div class="acoes esquerda">
          ${itens.length ? html`<button type="button" class="botao pequeno" id="colocarMinha">Colocar no cardápio</button>` : ""}
          <button type="button" class="botao secundario pequeno" id="cancelarMinha">Cancelar</button>
        </div>`;
      caixa.querySelector("#nomeMinha").addEventListener("input", (e) => (nome = e.target.value));
      caixa.querySelectorAll("input[data-n]").forEach((inp) =>
        inp.addEventListener("input", () => {
          const i = itens[Number(inp.dataset.n)];
          i.valor = inp.value;
          inp.parentElement.querySelector(".medida").textContent = textoQtd(i);
          pedirAjuda();
        }),
      );
      caixa.querySelectorAll("[data-tirar-m]").forEach((b) => b.addEventListener("click", () => (itens.splice(Number(b.dataset.tirarM), 1), desenharMontagem())));
      ligarBuscaTaco(caixa.querySelector("#buscaMinha"), (a) => {
        const m = medidas[String(a.id)] ?? null;
        itens.push({ tacoId: a.id, nome: a.nome, medida: m, valor: m ? 1 : 100 });
        desenharMontagem();
        caixa.querySelector("#buscaMinha").focus();
      });
      caixa.querySelector("#cancelarMinha").addEventListener("click", () => ((caixa.hidden = true), (caixa.innerHTML = "")));
      const colocar = caixa.querySelector("#colocarMinha");
      colocar?.addEventListener("click", () =>
        enviando(caixa, colocar, async () => {
          const l = lista();
          if (l.length === 0) throw new Error("Informe a quantidade de pelo menos um alimento.");
          const opcao = {
            nome: nome.trim() || `Minha opção`,
            itens: await Promise.all(l.map(async (x) => {
              const i = itens.find((y) => y.tacoId === x.tacoId);
              const porcao = await porcaoDaTaco(x.tacoId, x.quantidade);
              return { tacoId: x.tacoId, nome: i.nome, gramas: x.quantidade, kcal: porcao?.kcal ?? 0, macros: porcao?.macros ?? null, medida: medidaDoItem(medidas, { tacoId: x.tacoId, quantidade: x.quantidade }) };
            })),
          };
          const vaga = caixa.querySelector("#vagaMinha").value;
          if (vaga === "nova") r.opcoes.push(opcao);
          else r.opcoes[Number(vaga)] = opcao;
          await salvar();
        }),
      );
      desenharAjuda();
      pedirAjuda();
    };
    desenharMontagem();
    caixa.scrollIntoView({ block: "nearest" });
  };

  const mostrarTotal = () => {
    const total = totalDia();
    cartao.querySelector("#total").textContent = metaKcal
      ? `Total do dia: até ${nf(total)} kcal (meta: ${nf(metaKcal)} kcal)`
      : `Total do dia: até ${nf(total)} kcal`;
    // Proteína do dia (decisão 56): depende de quais opções a pessoa come; mostra a faixa.
    const caixa = cartao.querySelector("#proteinaDia");
    if (!refeicoes.some((r) => r.opcoes.some((o) => o.itens.some((i) => i.macros)))) return (caixa.innerHTML = "");
    const menor = refeicoes.reduce((s, r) => s + Math.min(...r.opcoes.map((o) => macro(o, "proteinaG"))), 0);
    const maior = refeicoes.reduce((s, r) => s + Math.max(...r.opcoes.map((o) => macro(o, "proteinaG"))), 0);
    const faixa = Math.round(menor) === Math.round(maior) ? `${nf(menor)} g` : `de ${nf(menor)} a ${nf(maior)} g`;
    caixa.innerHTML = html`
      <div class="proteina-dia">
        <p><strong>Proteína do cardápio:</strong> ${faixa} por dia, conforme as opções que você comer${metaProteina ? html` · <strong>meta: ${nf(metaProteina)} g</strong>` : ""}.</p>
        ${metaProteina && maior < metaProteina ? html`<p class="suave dica">Nem com as opções de mais proteína este cardápio chega à meta.
          "Refazer as perguntas" monta um cardápio novo que busca a meta de proteína; ou aumente as porções de carne, frango, peixe, ovo, iogurte ou queijo.</p>` : ""}
        ${metaProteina && maior >= metaProteina && menor < metaProteina ? html`<p class="suave dica">Para bater a meta, prefira as opções com mais proteína em cada refeição.</p>` : ""}
      </div>`;
  };

  /** Mudou as gramas: o servidor recalcula as calorias do alimento. */
  const recalcular = aoParar(async (inp) => {
    const { r, o, i } = inp.dataset;
    const item = refeicoes[r].opcoes[o].itens[i];
    const valor = numero(inp.value);
    if (item.medida) {
      // Quantidade em medidas caseiras (decisão 51): as gramas vêm da medida da tabela do IBGE.
      item.medida.quantidade = valor;
      item.gramas = valor > 0 ? valor * item.medida.gramasPorMedida : "";
      cartao.querySelector(`#m-${r}-${o}-${i}`).textContent = nomeMedida(item.medida);
    } else {
      item.gramas = inp.value;
    }
    const porcao = await porcaoDaTaco(item.tacoId, numero(item.gramas));
    item.kcal = porcao?.kcal ?? "";
    item.macros = porcao?.macros ?? null;
    cartao.querySelector(`#mo-${r}-${o}`).textContent = macrosTexto(refeicoes[r].opcoes[o]);
    cartao.querySelector(`#k-${r}-${o}-${i}`).textContent =
      item.kcal === "" ? "—" : item.medida ? `≈ ${nf(item.gramas)} ${item.medida.ml ? "ml" : "g"} · ${nf(item.kcal)} kcal` : `${nf(item.kcal)} kcal`;
    cartao.querySelector(`#t-${r}-${o}`).textContent = `${nf(kcalOpcao(refeicoes[r].opcoes[o]))} kcal`;
    mostrarTotal();
  }, 250);

  desenhar();
  window.scrollTo(0, 0);
}

// ---------- Treinos: informados à mão (SPEC 3.4) ----------

/** Formulário dos treinos que a pessoa já faz. `voltar` leva de volta à escolha inicial. */
function treinosManual(cartao, estado, avancar, voltar) {
  const grupos = estado.catalogo.grupos;
  const porCodigo = Object.fromEntries(grupos.flatMap((g) => g.atividades.map((a) => [a.codigo, a])));
  let codigoEscolhido = null;

  cartao.innerHTML = html`
    <button type="button" class="link" id="voltar">← Voltar</button>
    <h1>Seus treinos</h1>
    <p class="suave">Informe os treinos que você já faz na semana: atividade, dias e duração. Não precisa listar os exercícios
      da sua ficha; para as calorias, o que conta é o tipo de treino e o tempo.</p>
    <div id="lista"></div>
    <details class="novo" ${estado.treinos.length === 0 ? "open" : ""}>
      <summary>Adicionar um treino</summary>
      <form id="f" novalidate>
        <div class="grade">
          <label class="campo">Atividade
            <select name="grupo">
              <option value="">Escolha…</option>
              ${grupos.map((g) => html`<option value="${g.grupo}">${g.grupo}</option>`)}
            </select>
          </label>
          <label class="campo">Esforço: <strong id="esforcoValor">5</strong> de 10
            <input type="range" name="esforco" min="1" max="10" step="1" value="5">
            <small class="suave">1 = muito leve · 10 = o máximo que você aguenta</small>
          </label>
        </div>
        <div id="variante"></div>
        <fieldset class="campo">
          <legend>Quantas vezes por semana?</legend>
          <div class="opcoes">
            ${[1, 2, 3, 4, 5, 6, 7].map((n) => html`<label><input type="radio" name="vezes" value="${n}"> ${n}x</label>`)}
          </div>
          <small class="suave">Os dias ficam por sua conta: no dia, é só marcar "Treinei" na página Hoje.</small>
        </fieldset>
        <div class="grade">
          <label class="campo">Duração (minutos)
            <input type="number" name="minutos" min="1" step="5" inputmode="numeric" placeholder="ex.: 60">
          </label>
          <label class="campo">Grupo muscular (opcional)
            <input type="text" name="grupoMuscular" maxlength="60" placeholder="ex.: pernas">
          </label>
        </div>
        <label class="marcar"><input type="checkbox" name="aproximado"> Minha atividade não está na lista (escolhi a mais parecida)</label>
        <label class="campo" id="campoReal" hidden>Qual atividade você pratica de verdade?
          <input type="text" name="atividadeReal" maxlength="60" placeholder="ex.: beach tennis">
          <small class="suave">O treino fica marcado como estimativa menos precisa, e o pedido é guardado para ampliar a lista.</small>
        </label>
        ${erroBox}
        <div class="acoes"><button class="botao secundario" type="submit">Adicionar treino</button></div>
      </form>
    </details>
    <div class="acoes"><button class="botao" id="continuar" type="button">Continuar</button></div>`;

  cartao.querySelector("#voltar").addEventListener("click", voltar);
  const f = cartao.querySelector("#f");
  const desenharLista = (treinos) => {
    const lista = cartao.querySelector("#lista");
    lista.innerHTML = treinos.length
      ? html`<ul class="itens">${treinos.map((t) => html`
          <li>
            <div>
              <strong>${porCodigo[t.codigo]?.nome ?? t.codigo}</strong>
              ${t.aproximado ? html`<span class="etiqueta">estimativa menos precisa: ${t.atividadeReal}</span>` : ""}
              <div class="suave">${t.minutos} min · esforço ${t.esforco} · ${t.diasDaSemana.length}x por semana${t.grupoMuscular ? ` · ${t.grupoMuscular}` : ""}</div>
            </div>
            <button type="button" class="botao secundario pequeno" data-remover="${t.id}">Remover</button>
          </li>`)}</ul>`
      : html`<p class="suave">Nenhum treino cadastrado.</p>`;
    lista.querySelectorAll("[data-remover]").forEach((b) =>
      b.addEventListener("click", () =>
        enviando(cartao, b, async () => {
          await api("cadastro/treinos/remover", { body: { id: Number(b.dataset.remover) } });
          desenharLista((await api("cadastro")).treinos);
        }),
      ),
    );
  };
  desenharLista(estado.treinos);

  const variante = cartao.querySelector("#variante");
  const consultar = aoParar(async () => {
    codigoEscolhido = null;
    cartao.querySelector("#esforcoValor").textContent = f.esforco.value;
    if (!f.grupo.value) return (variante.innerHTML = "");
    try {
      const r = await api("cadastro/variante", { body: { grupo: f.grupo.value, esforco: Number(f.esforco.value) } });
      if (r.tipo === "automatica") {
        codigoEscolhido = r.atividade.codigo;
        variante.innerHTML = html`<p class="suave">Vai contar como: <strong>${r.atividade.nome}</strong></p>`;
      } else if (r.opcoes.some((a) => a.padrao)) {
        // Atividade com uma opção comum (ex.: musculação): já vem escolhida; as outras ficam escondidas.
        const padrao = r.opcoes.find((a) => a.padrao);
        codigoEscolhido = padrao.codigo;
        variante.innerHTML = html`
          <p class="suave">Vai contar como: <strong>${padrao.explicacao ?? padrao.nome}</strong></p>
          <details class="diferente"><summary>Meu treino é diferente disso</summary>
            <div class="opcoes coluna">
              ${r.opcoes.map((a) => html`<label><input type="radio" name="variante" value="${a.codigo}" ${a.padrao ? "checked" : ""}> ${a.explicacao ?? a.nome}</label>`)}
            </div>
          </details>`;
        variante.querySelectorAll("[name=variante]").forEach((x) => x.addEventListener("change", () => (codigoEscolhido = x.value)));
      } else {
        const explicacao =
          r.motivo === "sem_variante_para_esforco"
            ? "Esta atividade não tem uma versão para esse esforço. Escolha a que mais se parece com o seu treino:"
            : "Escolha a opção que descreve seu treino:";
        variante.innerHTML = html`
          <fieldset class="campo"><legend>${explicacao}</legend>
            <div class="opcoes coluna">
              ${r.opcoes.map((a) => html`<label><input type="radio" name="variante" value="${a.codigo}"> ${a.explicacao ?? a.nome}</label>`)}
            </div>
          </fieldset>`;
        variante.querySelectorAll("[name=variante]").forEach((x) => x.addEventListener("change", () => (codigoEscolhido = x.value)));
      }
    } catch (e) {
      variante.innerHTML = html`<p class="aviso erro">${e.message}</p>`;
    }
  }, 150);
  f.grupo.addEventListener("change", consultar);
  f.esforco.addEventListener("input", consultar);
  f.aproximado.addEventListener("change", () => (cartao.querySelector("#campoReal").hidden = !f.aproximado.checked));

  f.addEventListener("submit", (ev) => {
    ev.preventDefault();
    enviando(cartao, f.querySelector("[type=submit]"), async () => {
      if (!f.grupo.value) throw new Error("Escolha a atividade.");
      if (!codigoEscolhido) throw new Error("Escolha a opção que descreve seu treino.");
      const vezes = f.querySelector("[name=vezes]:checked");
      if (!vezes) throw new Error("Diga quantas vezes por semana você faz esse treino.");
      await api("cadastro/treinos", {
        body: {
          codigo: codigoEscolhido,
          esforco: Number(f.esforco.value),
          minutos: numero(f.minutos.value),
          vezesPorSemana: Number(vezes.value),
          grupoMuscular: f.grupoMuscular.value,
          aproximado: f.aproximado.checked,
          atividadeReal: f.atividadeReal.value,
        },
      });
      f.reset();
      variante.innerHTML = "";
      cartao.querySelector("#campoReal").hidden = true;
      cartao.querySelector("#esforcoValor").textContent = "5";
      desenharLista((await api("cadastro")).treinos);
    });
  });

  const botao = cartao.querySelector("#continuar");
  botao.addEventListener("click", () =>
    enviando(cartao, botao, async () => {
      await api("cadastro/etapa", { body: { etapa: "treinos" } });
      avancar();
    }),
  );
}

// ---------- Treinos: montador de treino (SPEC 3.8, decisão 46) ----------

/** Primeira tela: a pessoa já tem uma ficha, quer que o app monte, ou não treina. */
function escolherComoTreinar(cartao, avancar, ir, estado = {}) {
  cartao.innerHTML = html`
    <h1>Seus treinos</h1>
    <p class="suave">Você já tem uma ficha de treino?</p>
    <div class="escolhas">
      <button type="button" class="escolha" data-ir="propria">
        <strong>Sim, já tenho</strong>
        <span>Você digita a sua ficha: os treinos (A, B, C…), os exercícios, as séries, as repetições e os dias.</span>
      </button>
      <button type="button" class="escolha" data-ir="perguntas">
        <strong>Não, monte para mim</strong>
        <span>Responda 6 perguntas rápidas e receba uma ficha pronta, que você também pode editar.</span>
      </button>
      <button type="button" class="escolha" data-ir="manual">
        <strong>Só cardio, luta ou esporte</strong>
        <span>Corrida, jiu-jitsu, futebol, natação… Informe a atividade, os dias e a duração.</span>
      </button>
    </div>
    ${erroBox}
    ${estado.foraDoCadastro ? "" : html`<div class="acoes"><button class="link" id="naoTreino" type="button">Não treino por enquanto</button></div>`}`;
  window.scrollTo(0, 0);
  cartao.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.ir)));
  const nao = cartao.querySelector("#naoTreino");
  nao?.addEventListener("click", () =>
    enviando(cartao, nao, async () => {
      await api("cadastro/etapa", { body: { etapa: "treinos" } });
      avancar();
    }),
  );
}

/** Perguntas do montador. `aoPropor(ficha, respostas)` recebe a ficha que o servidor montou. */
function perguntasTreino(cartao, estado, aoPropor, voltar) {
  const m = estado.montadorTreino;
  const r = m.respostas ?? { diasDisponiveis: [], diasPorSemana: 3, minutos: 60, local: "academia", nivel: m.niveis[0].codigo, divisao: "auto" };
  const quantos = Array.from({ length: m.diasMaximos - m.diasMinimos + 1 }, (_, i) => m.diasMinimos + i);
  cartao.innerHTML = html`
    <button type="button" class="link" id="voltar">← Voltar</button>
    <h1>Vamos montar seu treino</h1>
    <p class="suave">Cinco perguntas rápidas. Depois você recebe a ficha de academia pronta e pode trocar os exercícios.</p>
    <form id="f" novalidate>
      <fieldset class="campo"><legend>1. O que você mais quer desenvolver?</legend>
        <div class="escolhas">${m.focos.map((x) => html`<label class="escolha ${r.foco === x.codigo ? "marcada" : ""}">
          <input type="radio" name="foco" value="${x.codigo}" ${r.foco === x.codigo ? "checked" : ""}><strong>${x.nome}</strong><span>${x.descricao}</span></label>`)}</div>
      </fieldset>
      <fieldset class="campo"><legend>2. Quantas vezes por semana você quer treinar?</legend>
        <div class="opcoes">${quantos.map((n) => html`<label><input type="radio" name="quantos" value="${n}" ${r.diasPorSemana === n ? "checked" : ""}> ${n}</label>`)}</div>
      </fieldset>
      <label class="campo curto">3. Quanto tempo você tem para cada treino?
        <select name="minutos">
          ${[30, 45, 60, 75, 90, 120].map((n) => html`<option value="${n}" ${r.minutos === n ? "selected" : ""}>${n} minutos</option>`)}
        </select>
      </label>
      <fieldset class="campo"><legend>4. Há quanto tempo você treina?</legend>
        <div class="opcoes coluna">${m.niveis.map((n) => html`<label><input type="radio" name="nivel" value="${n.codigo}" ${r.nivel === n.codigo ? "checked" : ""}> ${n.nome}</label>`)}</div>
      </fieldset>
      <fieldset class="campo"><legend>5. Tem preferência de divisão do treino?</legend>
        <div class="opcoes coluna">
          <label><input type="radio" name="divisao" value="auto" ${r.divisao === "auto" ? "checked" : ""}> <span><strong>Deixe o app escolher</strong> <span class="suave">(recomendado)</span></span></label>
          ${m.divisoes.map((d) => html`<label><input type="radio" name="divisao" value="${d.codigo}" ${r.divisao === d.codigo ? "checked" : ""}>
            <span><strong>${d.nome}</strong> <span class="suave">· ${d.descricao}</span></span></label>`)}
        </div>
      </fieldset>
      ${erroBox}
      <div class="acoes"><button class="botao" type="submit">Ver minha ficha</button></div>
    </form>`;
  window.scrollTo(0, 0);
  cartao.querySelector("#voltar").addEventListener("click", voltar);
  const f = cartao.querySelector("#f");
  f.addEventListener("change", (ev) => {
    if (ev.target.name !== "foco") return;
    f.querySelectorAll("[name=foco]").forEach((x) => x.closest(".escolha").classList.toggle("marcada", x.checked));
  });
  f.addEventListener("submit", (ev) => {
    ev.preventDefault();
    enviando(cartao, f.querySelector("[type=submit]"), async () => {
      const marcado = (nome) => f.querySelector(`[name=${nome}]:checked`)?.value;
      if (!marcado("foco")) throw new Error("Escolha o que você mais quer desenvolver.");
      // Decisão 120: sem dias fixos; a semana toda fica disponível e a pessoa escolhe o treino do dia na página Hoje.
      const diasDisponiveis = [0, 1, 2, 3, 4, 5, 6];
      if (!marcado("quantos")) throw new Error("Escolha quantas vezes por semana quer treinar.");
      if (!marcado("nivel")) throw new Error("Escolha há quanto tempo você treina.");
      const respostas = {
        diasDisponiveis, diasPorSemana: Number(marcado("quantos")), minutos: Number(f.minutos.value),
        local: "academia", nivel: marcado("nivel"), divisao: marcado("divisao") ?? "auto", foco: marcado("foco"),
      };
      const ficha = await api("cadastro/treino/propor", { body: respostas });
      m.respostas = respostas;
      aoPropor(ficha, respostas);
    });
  });
}

/** Avisos do montador em linguagem simples e neutra (SPEC 6.7). */
function textoAvisoTreino(a, divisoes) {
  const nome = (c) => divisoes.find((d) => d.codigo === c)?.nome ?? c;
  if (a.tipo === "poucas_vezes_por_grupo") {
    const lista = a.grupos.map((g) => g.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " e $1");
    if (a.todos) return `Nesta ficha, cada grupo muscular é treinado ${a.vezes} vez por semana. A recomendação geral é de pelo menos ${a.minimo} vezes por grupo (ACSM).`;
    return `Nesta ficha, ${lista} ${a.grupos.length > 1 ? "são treinados" : "é treinado"} ${a.vezes} vez por semana. A recomendação geral é de pelo menos ${a.minimo} vezes por grupo (ACSM).`;
  }
  if (a.tipo === "iniciante_muitos_dias") {
    return `Para quem está começando, a recomendação geral é de até ${a.maximo} dias de musculação por semana (ACSM).`;
  }
  if (a.tipo === "divisao_trocada") {
    return `Com os dias marcados, a divisão ${nome(a.pedida)} repetiria o mesmo treino sem 48 horas de descanso. Por isso o app usou ${nome(a.usada)}.`;
  }
  return "";
}

/** Ficha no formato do editor (decisão 75), a partir da proposta do montador. */
function fichaDaProposta(ficha) {
  return ficha.treinos.map((t) => ({
    letra: t.letra, nome: t.nome, diasDaSemana: [...t.diasDaSemana], minutos: ficha.minutos,
    exercicios: t.exercicios.map((x) => ({ grupo: x.grupo, nome: x.nome, series: x.series, repeticoes: x.repeticoes, descanso: x.descanso })),
  }));
}

/** Ficha salva no formato do editor. */
function fichaSalvaParaEditar(estado) {
  return estado.treinos
    .filter((t) => estado.fichas[t.id])
    .map((t, n) => {
      const m = /^Treino (\S+): (.*)$/.exec(t.grupoMuscular ?? "");
      return {
        letra: m?.[1] ?? String.fromCharCode(65 + n), nome: m?.[2] ?? t.grupoMuscular ?? `Treino ${n + 1}`,
        diasDaSemana: [...t.diasDaSemana], minutos: t.minutos, exercicios: estado.fichas[t.id].map((x) => ({ ...x })),
      };
    });
}

/**
 * "Sim, já tenho uma ficha": quantos treinos diferentes ela tem (A, AB, ABC…). O editor abre em branco: a pessoa escolhe
 * os exercícios da lista de cada grupo (ou "Outro (digitar)" no fim da lista); nada é sugerido pelo app.
 */
function quantosTreinos(cartao, aoEscolher, voltar) {
  const LETRAS = "ABCDE";
  cartao.innerHTML = html`
    <button type="button" class="link" id="voltar">← Voltar</button>
    <h1>Sua ficha de treino</h1>
    <p class="suave">Quantos treinos diferentes a sua ficha tem?</p>
    <div class="escolhas">
      ${[1, 2, 3, 4, 5].map((n) => html`<button type="button" class="escolha" data-n="${n}">
        <strong>${n === 1 ? "Um treino só (A)" : `${n} treinos (${LETRAS.slice(0, n)})`}</strong>
        <span>${n === 1 ? "O mesmo treino em todos os dias." : `Treinos de ${LETRAS.slice(0, n).split("").join(", ")}, revezando nos dias.`}</span>
      </button>`)}
    </div>`;
  window.scrollTo(0, 0);
  cartao.querySelector("#voltar").addEventListener("click", voltar);
  cartao.querySelectorAll("[data-n]").forEach((b) =>
    b.addEventListener("click", () =>
      aoEscolher(LETRAS.slice(0, Number(b.dataset.n)).split("").map((letra) => ({
        letra, nome: `Treino ${letra}`, diasDaSemana: [], minutos: 60, exercicios: [],
      }))),
    ),
  );
}

/**
 * Editor da ficha (decisão 75): cada treino com nome, dias e duração; cada exercício com troca (lista do grupo ou um
 * nome seu), séries, repetições e descanso; adicionar e tirar exercícios e treinos. Salva exatamente como ficou.
 */
function editorFicha(cartao, estado, ficha, { titulo = "Sua ficha de treino", intro = null, avisos = [], aoSalvar, voltar }) {
  const grupos = estado.montadorTreino.grupos;
  const nomeGrupo = Object.fromEntries(grupos.map((g) => [g.codigo, g.nome]));
  const LETRAS = "ABCDEFGH";
  // Decisão 120: uma frequência só para a ficha toda; os treinos se revezam e a pessoa escolhe o do dia na página Hoje.
  let vezes = Math.max(ficha.reduce((n, t) => n + (t.diasDaSemana?.length ?? 0), 0), ficha.length, 1);
  const desenhar = () => {
    vezes = Math.min(Math.max(vezes, ficha.length), 7);
    cartao.innerHTML = html`
      ${voltar ? html`<button type="button" class="link" id="voltar">← Voltar</button>` : ""}
      <h1>${titulo}</h1>
      <p class="suave">${intro ?? 'Troque o que quiser: exercícios, séries e repetições. Para um exercício que não está na lista, escolha "Outro (digitar)".'}</p>
      ${avisos.map((a) => html`<p class="aviso atencao">${a}</p>`)}
      <fieldset class="campo"><legend>Quantas vezes por semana você treina?</legend>
        <div class="opcoes">${[1, 2, 3, 4, 5, 6, 7].map((n) => html`<label><input type="radio" name="vezesFicha" value="${n}" ${n === vezes ? "checked" : ""} ${n < ficha.length ? "disabled" : ""}> ${n}x</label>`)}</div>
        <small class="suave">Os treinos se revezam; no dia, é só marcar qual você fez na página Hoje.</small>
      </fieldset>
      ${ficha.map((t, ti) => html`
        <section class="refeicao treino-editor">
          <div class="treino-topo">
            <span class="letra-treino">${t.letra}</span>
            <input type="text" class="nome-treino" maxlength="60" value="${t.nome}" data-t="${ti}" data-c="nome" aria-label="Nome do treino ${t.letra}">
            <label class="minutos-treino"><input type="number" min="5" step="5" inputmode="numeric" value="${t.minutos}" data-t="${ti}" data-c="minutos" aria-label="Duração do treino ${t.letra} em minutos"> min</label>
          </div>
          <table class="tabela ficha editavel">
            <thead><tr><th>Exercício</th><th>Séries</th><th>Repetições</th><th>Descanso</th><th></th></tr></thead>
            <tbody>
              ${t.exercicios.map((x, xi) => {
                const lista = grupos.find((g) => g.codigo === x.grupo)?.exercicios ?? [];
                const naLista = lista.includes(x.nome);
                return html`
                <tr>
                  <td>
                    ${lista.length ? html`<select data-t="${ti}" data-x="${xi}" data-c="exercicio" aria-label="Exercício">
                      ${lista.map((n) => html`<option ${n === x.nome ? "selected" : ""}>${n}</option>`)}
                      ${naLista ? "" : html`<option selected>${x.nome}</option>`}
                      <option value="__outro">Outro (digitar)…</option>
                    </select>` : html`<input type="text" maxlength="80" value="${x.nome}" data-t="${ti}" data-x="${xi}" data-c="nome" aria-label="Exercício" placeholder="ex.: Supino reto">`}
                    <small class="suave">${nomeGrupo[x.grupo] ?? "Exercício próprio"}</small>
                  </td>
                  <td><input type="number" min="1" max="20" step="1" inputmode="numeric" value="${x.series}" data-t="${ti}" data-x="${xi}" data-c="series" aria-label="Séries"></td>
                  <td><input type="text" maxlength="20" value="${x.repeticoes}" data-t="${ti}" data-x="${xi}" data-c="repeticoes" aria-label="Repetições"></td>
                  <td><input type="text" maxlength="20" value="${x.descanso}" data-t="${ti}" data-x="${xi}" data-c="descanso" aria-label="Descanso" placeholder="ex.: 1 min"></td>
                  <td><button type="button" class="link" data-tirar-x="${ti}:${xi}" aria-label="Tirar ${x.nome}">✕</button></td>
                </tr>`;
              })}
            </tbody>
          </table>
          <div class="acoes esquerda">
            <select data-novo-grupo="${ti}" aria-label="Escolher um exercício da lista">
              <option value="">+ Escolher da lista (grupo muscular)…</option>
              ${grupos.map((g) => html`<option value="${g.codigo}">${g.nome}</option>`)}
              <option value="__outro">Outro (digitar)</option>
            </select>
            ${ficha.length > 1 ? html`<button type="button" class="link" data-tirar-t="${ti}">Tirar o treino ${t.letra}</button>` : ""}
          </div>
        </section>`)}
      <div class="acoes esquerda"><button type="button" class="botao secundario" id="novoTreino">+ Adicionar treino</button></div>
      ${erroBox}
      <div class="acoes"><button type="button" class="botao" id="salvarFicha">Salvar ficha</button></div>`;
    window.scrollTo({ top: Math.min(window.scrollY, document.body.scrollHeight) });

    cartao.querySelector("#voltar")?.addEventListener("click", voltar);
    cartao.querySelectorAll("input[data-c], select[data-c]").forEach((inp) =>
      inp.addEventListener("change", () => {
        const t = ficha[inp.dataset.t];
        if (inp.dataset.x === undefined) {
          t[inp.dataset.c] = inp.dataset.c === "minutos" ? numero(inp.value) : inp.value;
          return;
        }
        const x = t.exercicios[inp.dataset.x];
        if (inp.dataset.c === "exercicio") {
          if (inp.value === "__outro") {
            const nome = prompt("Nome do exercício:");
            if (nome && nome.trim()) Object.assign(x, { nome: nome.trim(), grupo: "outro" });
            return desenharNoLugar();
          }
          x.nome = inp.value;
        } else if (inp.dataset.c === "series") x.series = numero(inp.value);
        else x[inp.dataset.c] = inp.value;
      }),
    );
    cartao.querySelectorAll("[name=vezesFicha]").forEach((c) => c.addEventListener("change", () => (vezes = Number(c.value))));
    cartao.querySelectorAll("[data-tirar-x]").forEach((b) =>
      b.addEventListener("click", () => {
        const [ti, xi] = b.dataset.tirarX.split(":").map(Number);
        ficha[ti].exercicios.splice(xi, 1);
        desenharNoLugar();
      }),
    );
    cartao.querySelectorAll("[data-tirar-t]").forEach((b) =>
      b.addEventListener("click", () => {
        ficha.splice(Number(b.dataset.tirarT), 1);
        desenharNoLugar();
      }),
    );
    cartao.querySelectorAll("[data-novo-grupo]").forEach((s) =>
      s.addEventListener("change", () => {
        const t = ficha[s.dataset.novoGrupo];
        const base = t.exercicios.at(-1) ?? { series: 3, repeticoes: "8 a 12", descanso: "1 a 2 min" };
        if (s.value === "__outro") {
          const nome = prompt("Nome do exercício:");
          if (nome && nome.trim()) t.exercicios.push({ grupo: "outro", nome: nome.trim(), series: base.series, repeticoes: base.repeticoes, descanso: base.descanso });
        } else if (s.value) {
          const g = grupos.find((x) => x.codigo === s.value);
          const usados = new Set(t.exercicios.map((x) => x.nome));
          t.exercicios.push({ grupo: g.codigo, nome: g.exercicios.find((n) => !usados.has(n)) ?? g.exercicios[0], series: base.series, repeticoes: base.repeticoes, descanso: base.descanso });
        }
        desenharNoLugar();
      }),
    );
    cartao.querySelector("#novoTreino").addEventListener("click", () => {
      const letra = LETRAS[ficha.length] ?? String(ficha.length + 1);
      ficha.push({ letra, nome: `Treino ${letra}`, diasDaSemana: [], minutos: 60, exercicios: [] });
      desenharNoLugar();
    });
    const salvar = cartao.querySelector("#salvarFicha");
    salvar.addEventListener("click", () =>
      enviando(cartao, salvar, async () => {
        // Linhas deixadas em branco não entram.
        for (const t of ficha) t.exercicios = t.exercicios.filter((x) => String(x.nome ?? "").trim());
        for (const t of ficha) {
          if (!t.exercicios.length) throw new Error(`Adicione exercícios no treino ${t.letra}.`);
        }
        await api("cadastro/treino/ficha", {
          body: { vezesPorSemana: vezes, treinos: ficha.map(({ diasDaSemana: _d, ...t }) => ({ ...t, minutos: numero(t.minutos), exercicios: t.exercicios.map((x) => ({ ...x, series: numero(x.series) })) })) },
        });
        await aoSalvar();
      }),
    );
  };
  const desenharNoLugar = () => {
    const y = window.scrollY;
    desenhar();
    window.scrollTo(0, y);
  };
  desenhar();
  window.scrollTo(0, 0);
}

/** Ficha salva: cada treino com os exercícios, o botão de registrar as cargas e as outras atividades. */
function fichaSalva(cartao, estado, avancar, ir) {
  const montados = estado.treinos.filter((t) => estado.fichas[t.id]);
  const outros = estado.treinos.filter((t) => !estado.fichas[t.id]);
  const nomeAtividade = (codigo) => estado.catalogo.grupos.flatMap((g) => g.atividades).find((a) => a.codigo === codigo)?.nome ?? codigo;
  cartao.innerHTML = html`
    <h1>Sua ficha de treino</h1>
    ${montados.length ? html`<p class="suave">${montados.reduce((n, t) => n + t.diasDaSemana.length, 0)}x por semana, revezando os treinos. No dia, marque qual fez na página Hoje.</p>` : ""}
    ${montados.map((t) => html`
      <section class="refeicao">
        <div class="refeicao-topo"><h2 class="com-icone">${icone("haltere")}${t.grupoMuscular}</h2><span class="suave">${t.minutos} min</span></div>
        <table class="tabela ficha">
          <thead><tr><th>Exercício</th><th>Séries</th><th>Repetições</th><th>Descanso</th></tr></thead>
          <tbody>${estado.fichas[t.id].map((x) => html`<tr><td>${x.nome}</td><td>${x.series}</td><td>${x.repeticoes}</td><td>${x.descanso}</td></tr>`)}</tbody>
        </table>
        <div class="acoes esquerda"><button type="button" class="botao pequeno" data-cargas="${t.id}">Registrar treino (cargas)</button></div>
        <div class="cargas" id="cargas-${t.id}"></div>
      </section>`)}
    <section class="outras-atividades">
      <h2>Cardio, luta ou esporte</h2>
      <p class="suave">Corrida, bicicleta, jiu-jitsu, futebol, natação… Tudo o que você faz além da musculação entra no
        gasto e muda as calorias da sua dieta.</p>
      ${outros.length ? html`<ul class="itens">${outros.map((t) => html`<li><div><strong>${t.aproximado && t.atividadeReal ? t.atividadeReal : nomeAtividade(t.codigo)}</strong>
        <div class="suave">${t.minutos} min · ${t.diasDaSemana.length}x por semana</div></div></li>`)}</ul>` : html`<p class="suave">Nenhuma por enquanto.</p>`}
      <button class="botao secundario" id="outra" type="button">${outros.length ? "Adicionar ou remover atividades" : "+ Adicionar cardio, luta ou esporte"}</button>
    </section>
    ${erroBox}
    <div class="acoes">
      <button class="botao secundario" id="editar" type="button">Editar a ficha</button>
      <button class="botao secundario" id="mudar" type="button">Montar outra do zero</button>
      ${estado.foraDoCadastro ? "" : html`<button class="botao" id="continuar" type="button">Continuar</button>`}
    </div>`;
  window.scrollTo(0, 0);
  cartao.querySelector("#editar").addEventListener("click", () => ir("editar"));
  cartao.querySelector("#mudar").addEventListener("click", () => ir("inicio-forcado"));
  cartao.querySelector("#outra").addEventListener("click", () => ir("manual"));
  cartao.querySelectorAll("[data-cargas]").forEach((b) => b.addEventListener("click", () => registroDeCargas(cartao.querySelector(`#cargas-${b.dataset.cargas}`), Number(b.dataset.cargas))));
  const botao = cartao.querySelector("#continuar");
  botao?.addEventListener("click", () =>
    enviando(cartao, botao, async () => {
      await api("cadastro/etapa", { body: { etapa: "treinos" } });
      avancar();
    }),
  );
}

const SETAS = { subiu: "↑ subiu", caiu: "↓ caiu", manteve: "= manteve", primeira: "primeira vez" };

/**
 * Registro de cargas de um treino (decisão 76): para cada exercício, as séries com repetições e peso, já
 * preenchidas com a última vez; ao lado, a última vez, a melhor carga e se subiu ou caiu.
 */
async function registroDeCargas(caixa, treinoId) {
  const r = await api(`cargas?treino=${treinoId}`);
  const linhas = r.exercicios.map((x) => {
    const base = x.doDia.length ? x.doDia : x.ultimaVez?.series ?? [];
    const n = Math.max(x.seriesPlanejadas, base.length, 1);
    return Array.from({ length: n }, (_, i) => ({ repeticoes: base[i]?.repeticoes ?? "", pesoKg: base[i]?.pesoKg ?? "" }));
  });
  const ultimaTexto = (u) => (u ? `${dataBr(u.data).slice(0, 5)}: ${u.series.map((s) => `${s.repeticoes}×${s.pesoKg ?? "—"}`).join(", ")} kg` : "nenhum registro ainda");
  caixa.innerHTML = html`
    <div class="registro-cargas">
      <p class="suave dica">Treino de ${dataBr(r.data)}. Já vem preenchido com a última vez; mude o que você fez hoje. Série em branco não conta.</p>
      ${r.exercicios.map((x, xi) => html`
        <div class="exercicio-cargas">
          <div class="exercicio-topo">
            <strong>${x.nome}</strong>
            <span class="suave">${x.seriesPlanejadas} × ${x.repeticoes}</span>
            <span class="tendencia ${x.tendencia}">${SETAS[x.tendencia]}</span>
          </div>
          <small class="suave">Última vez ${ultimaTexto(x.ultimaVez)}${x.melhorPesoKg !== null ? ` · melhor carga ${nf(x.melhorPesoKg, 1)} kg` : ""}</small>
          ${graficoCargas(x.sessoes)}
          <div class="series-cargas">
            ${linhas[xi].map((s, si) => html`
              <label class="serie-carga"><span>${si + 1}ª</span>
                <input type="number" min="0" step="1" inputmode="numeric" value="${s.repeticoes}" data-x="${xi}" data-s="${si}" data-c="repeticoes" aria-label="${x.nome}, série ${si + 1}, repetições"> rep
                <input type="number" min="0" step="0.5" inputmode="decimal" value="${s.pesoKg}" data-x="${xi}" data-s="${si}" data-c="pesoKg" aria-label="${x.nome}, série ${si + 1}, peso em kg"> kg
              </label>`)}
          </div>
        </div>`)}
      <p class="aviso erro" role="alert" hidden></p>
      <div class="acoes esquerda"><button type="button" class="botao" data-salvar-cargas>Salvar treino</button></div>
    </div>`;
  caixa.querySelectorAll("input[data-c]").forEach((inp) =>
    inp.addEventListener("input", () => (linhas[inp.dataset.x][inp.dataset.s][inp.dataset.c] = inp.value)),
  );
  const botao = caixa.querySelector("[data-salvar-cargas]");
  botao.addEventListener("click", async () => {
    botao.disabled = true;
    try {
      await api("cargas", {
        body: {
          data: r.data, treinoId,
          exercicios: r.exercicios.map((x, xi) => ({
            nome: x.nome,
            series: linhas[xi].map((s) => ({ repeticoes: numero(s.repeticoes), pesoKg: numero(s.pesoKg) })),
          })),
        },
      });
      await registroDeCargas(caixa, treinoId);
      caixa.querySelector(".registro-cargas").insertAdjacentHTML("afterbegin", `<p class="aviso info">Treino salvo.</p>`);
    } catch (e) {
      mostrarErro(caixa.querySelector(".aviso.erro"), e);
      botao.disabled = false;
    }
  });
}

/** Mini gráfico da maior carga de cada sessão (decisão 76). */
function graficoCargas(sessoes) {
  const pontos = sessoes.filter((s) => s.maiorPesoKg !== null);
  if (pontos.length < 2) return "";
  const min = Math.min(...pontos.map((s) => s.maiorPesoKg)) - 1;
  const max = Math.max(...pontos.map((s) => s.maiorPesoKg)) + 1;
  const xy = pontos.map((s, i) => `${((i / (pontos.length - 1)) * 200).toFixed(1)},${(36 - ((s.maiorPesoKg - min) / (max - min)) * 32).toFixed(1)}`).join(" ");
  return html`<svg class="mini-grafico cargas" viewBox="0 0 200 40" preserveAspectRatio="none" role="img"
    aria-label="Maior carga de ${nf(pontos[0].maiorPesoKg, 1)} a ${nf(pontos.at(-1).maiorPesoKg, 1)} kg"><polyline points="${xy}"></polyline></svg>`;
}

// ---------- Objetivo (SPEC 3.2, decisão 47) ----------

export const OBJETIVOS = {
  emagrecer: {
    titulo: "Emagrecer",
    texto: "Perder gordura até um peso-alvo, num ritmo seguro.",
  },
  recomposicao: {
    titulo: "Definir o corpo",
    texto: "Manter o peso, perder gordura e ganhar músculo, com mais proteína e musculação. O corpo muda mesmo com a balança parada.",
  },
  ganhar: {
    titulo: "Ganhar massa",
    texto: "Ganhar peso com músculo: comer um pouco acima do gasto, com proteína e musculação, num ritmo lento.",
  },
};
// "manter" (antes da decisão 49) é lido como definir o corpo.
export const objetivoDe = (m) =>
  m?.objetivo === "ganhar" ? "ganhar" : m?.modo === "manter" || m?.objetivo === "recomposicao" ? "recomposicao" : "emagrecer";

/** Textos dos dois ritmos de ganho (decisão 111). Os números vêm do servidor (Iraki 2019). */
export const RITMOS_GANHO = {
  devagar: { titulo: "Devagar", texto: "Menos gordura junto com o músculo. Indicado para quem já treina há mais de um ano." },
  rapido: { titulo: "Mais rápido", texto: "Para quem está começando na musculação, que ganha músculo mais depressa." },
};

/** Prévia do ganho de massa (decisão 111): ritmo, chegada, calorias a mais e o semáforo do peso de chegada. */
export function ganhoHtml(p, opcoes = {}) {
  const d = p.deficit;
  const g = d.ganho;
  if (d.metaAtingida) return html`<div class="semaforo verde"><strong>Você já está no peso de chegada.</strong> O plano fica em manter o peso.</div>`;
  const s = SEMAFORO_GANHO[p.cor];
  const motivos = p.motivos.filter((x) => MOTIVOS_SEMAFORO[x]).map((x) => MOTIVOS_SEMAFORO[x]);
  return html`
    <div class="semaforo ${p.cor}">
      <div class="semaforo-topo"><span class="luz" aria-hidden="true"></span><strong>${s.titulo}</strong>: ${s.texto}</div>
      ${motivos.length ? html`<p>Porque ${motivos.join("; ")}.</p>` : ""}
      <ul>
        <li>Ritmo: cerca de <strong>${nf(g.kgSemana, 2)} kg</strong> por semana (${nf(g.ritmoPctSemana, 2)}% do peso)</li>
        <li>Chegada estimada: <strong>${dataBr(d.dataAlvo)}</strong> (cerca de ${nf(Math.ceil(d.diasRestantes / 7))} semanas)</li>
        <li>Comer a mais: ${p.metaCalorica !== null && g.kcalAMais !== null
          ? html`cerca de <strong>${nf(g.kcalAMais)} kcal</strong> por dia (${nf(g.superavitFracao * 100)}% acima do que mantém o peso)`
          : html`${nf(g.superavitFracao * 100)}% acima do que mantém o peso; as calorias aparecem depois da rotina e dos treinos`}</li>
        ${p.metaCalorica !== null && !opcoes.completo ? html`<li>Meta de calorias: <strong>${nf(p.metaCalorica)} kcal</strong> por dia</li>` : ""}
      </ul>
      <p class="suave dica">A chegada é uma estimativa: cada corpo ganha num ritmo. O app confere com o seu peso real ao longo das semanas.</p>
    </div>`;
}

// ---------- Nível de definição (decisão 92) ----------

export const NIVEIS = {
  media: { titulo: "Saudável", texto: "Gordura na média saudável para adultos." },
  em_forma: { titulo: "Em forma", texto: "Corpo firme, com os músculos começando a aparecer." },
  definido: { titulo: "Bem definido", texto: "Nível de atleta: músculos bem marcados. Pede mais tempo e constância." },
};
const ORDEM_NIVEIS = ["media", "em_forma", "definido"];

/**
 * Bloco "até onde você quer definir?" do objetivo definir o corpo: a gordura de hoje (medida ou estimada pela cintura),
 * os níveis com a meta de % e a data sugerida pelo servidor. `ler()` devolve o que entra na definição da meta.
 */
export function blocoDefinicao(caixa, { hoje, atual, aoMudar, caixaCintura = null }) {
  let dados = null;
  let nivel = atual?.gordura?.nivel ?? "";
  let data = atual?.gordura && atual.modo === "data" ? atual.dataAlvo : "";
  // Decisão 116: "perder" (o peso desce até o de chegada) ou "manter" (mesmo peso, trocando gordura por músculo).
  let caminho = atual?.gordura && atual.modo === "manter" ? "manter" : "perder";
  let cintura = null;

  // Decisão 113: a cintura é opcional e fica numa caixa própria (acima das fotos), desenhada uma vez só para não perder
  // o cursor. Sem ela, o app estima a gordura pelo IMC e pela idade; com ela, a estimativa fica mais precisa.
  caixa.innerHTML = html`
    <h2>Até onde você quer definir?</h2>
    <p class="suave" id="defExplica">O app estima quanto de gordura você tem hoje e mostra quanto dá para perder por semana e por mês.</p>
    <div id="defNiveis"><p class="suave">Carregando…</p></div>`;
  const alvoCintura = caixaCintura ?? caixa;
  const blocoCintura = document.createElement("div");
  blocoCintura.className = "bloco-cintura";
  blocoCintura.innerHTML = html`
    <label class="campo curto" id="defCintura">Cintura hoje (cm) <small class="suave">(opcional)</small>
      <input type="number" name="cinturaDef" inputmode="decimal" min="1" step="0.5" placeholder="ex.: 88">
      <small class="suave">Deixa a estimativa da sua gordura mais precisa. Fita métrica no meio entre a última costela e o osso do
        quadril, sem apertar. <span id="defUltima"></span></small>
    </label>`;
  alvoCintura.append(blocoCintura);
  const area = caixa.querySelector("#defNiveis");

  const desenhar = () => {
    const d = dados;
    const medida = d?.metodo === "medida";
    blocoCintura.hidden = medida;
    if (medida) caixa.querySelector("#defExplica").textContent = "O app usa o percentual de gordura medido que você informou no cadastro.";
    const campo = blocoCintura.querySelector("[name=cinturaDef]");
    if (cintura === null && !campo.value && d?.ultimaCintura) campo.value = d.ultimaCintura.cm;
    blocoCintura.querySelector("#defUltima").textContent = d?.ultimaCintura ? `Última medida: ${dataBr(d.ultimaCintura.data)}.` : "";
    const origem = { medida: "medida informada no cadastro", cintura: "estimativa pela cintura, com margem de erro",
      imc: "estimativa pelo peso, pela altura e pela idade; com a cintura fica mais precisa" }[d?.metodo] ?? "";
    const ritmo = (r) => (r ? ` Cerca de ${nf(r.pctPorMes, 1)}% de gordura a menos por mês (${nf(r.pctPorSemana, 2)}% por semana).` : "");
    area.innerHTML = html`
      ${d?.gorduraPct ? html`
        <p class="gordura-hoje">Gordura hoje: <strong>cerca de ${nf(d.gorduraPct, 1)}%</strong>
          <span class="suave">(${origem})</span></p>
        <div class="escolhas niveis">
          <label class="escolha ${nivel === "" ? "marcada" : ""}">
            <input type="radio" name="nivel" value="" ${nivel === "" ? "checked" : ""}>
            <strong>Só manter o peso, sem data</strong>
            <span>Come o que gasta e troca gordura por músculo devagar. Sem barra de chegada.</span>
          </label>
          ${ORDEM_NIVEIS.map((k) => {
            const n = d.niveis.find((x) => x.nivel === k);
            const t = NIVEIS[k];
            return html`
              <label class="escolha ${nivel === k ? "marcada" : ""} ${n.disponivel ? "" : "desligada"}">
                <input type="radio" name="nivel" value="${k}" ${nivel === k ? "checked" : ""} ${n.disponivel ? "" : "disabled"}>
                <strong>${t.titulo} · ${nf(n.alvoPct)}% de gordura</strong>
                <span>${t.texto} ${n.disponivel
                  ? `Chegada perto de ${nf(n.pesoAlvoKg, 1)} kg${n.dataSugerida ? `, a partir de ${dataBr(n.dataSugerida)}` : ""}.${ritmo(n.ritmo)}`
                  : "Você já está neste nível."}</span>
              </label>`;
          })}
        </div>
        ${nivel ? (() => {
          const n = d.niveis.find((x) => x.nivel === nivel);
          const m = n?.mantendoOPeso;
          return html`
          <fieldset class="campo">
            <legend>Como você quer chegar a ${nf(n.alvoPct)}%?</legend>
            <div class="escolhas">
              <label class="escolha ${caminho === "perder" ? "marcada" : ""}">
                <input type="radio" name="caminho" value="perder" ${caminho === "perder" ? "checked" : ""}>
                <strong>Perdendo peso: chegar perto de ${nf(n.pesoAlvoKg, 1)} kg</strong>
                <span>Come um pouco menos que o gasto e a gordura sai. É o caminho mais rápido.${ritmo(n.ritmo)}</span>
              </label>
              ${m ? html`<label class="escolha ${caminho === "manter" ? "marcada" : ""}">
                <input type="radio" name="caminho" value="manter" ${caminho === "manter" ? "checked" : ""}>
                <strong>Mantendo o peso de ${nf(d.pesoKg, 1)} kg</strong>
                <span>Come o que gasta e a musculação troca cerca de ${nf(m.kgATrocar, 1)} kg de gordura por músculo. Leva mais tempo:
                  chegada por volta de ${dataBr(m.dataAlvo)}.${ritmo(m.ritmo)}</span>
              </label>` : ""}
            </div>
          </fieldset>
          ${caminho === "perder" ? html`
          <label class="campo curto">Chegar até
            <input type="date" name="dataDef" min="${hoje}" value="${data}">
            <small class="suave">A data sugerida é a primeira com ritmo tranquilo. Dá para escolher outra.</small>
          </label>
          <p class="suave dica">O peso de chegada supõe que os músculos ficam iguais e só a gordura sai. Se você ganhar músculo,
            chega ao mesmo % de gordura com um pouco mais de peso, e tudo bem.</p>` : html`
          <p class="suave dica">A data é uma estimativa, com o ganho de músculo de quem já treina (cerca de 0,1 kg por semana).
            Musculação e proteína todos os dias são o que faz a troca. Meça a cintura a cada duas semanas: é ela que mostra o
            avanço, já que a balança quase não muda.</p>`}`;
        })() : ""}`
      : d ? html`<p class="suave">Não deu para estimar a sua gordura. Informe a cintura.</p>` : html`<p class="suave">Carregando…</p>`}`;
  };

  const carregar = async () => {
    try {
      dados = await api("cadastro/objetivo/niveis", { body: { cinturaCm: cintura } });
    } catch (e) {
      area.innerHTML = html`<div class="aviso erro">${e.message}</div>`;
      return;
    }
    const n = dados.niveis.find((x) => x.nivel === nivel);
    if (nivel && !n?.disponivel) nivel = "";
    if (nivel && !data) data = n.dataSugerida ?? "";
    desenhar();
    aoMudar();
  };
  const recarregar = aoParar(carregar, 500);

  blocoCintura.addEventListener("input", (ev) => {
    if (ev.target.name === "cinturaDef") {
      const v = numero(ev.target.value);
      cintura = v > 0 ? v : null;
      recarregar();
    }
  });
  caixa.addEventListener("input", (ev) => {
    if (ev.target.name === "dataDef") {
      data = ev.target.value;
      aoMudar();
    }
  });
  caixa.addEventListener("change", (ev) => {
    if (ev.target.name === "caminho") {
      caminho = ev.target.value;
      desenhar();
      aoMudar();
      return;
    }
    if (ev.target.name !== "nivel") return;
    nivel = ev.target.value;
    const n = dados?.niveis.find((x) => x.nivel === nivel);
    data = n?.dataSugerida ?? "";
    desenhar();
    aoMudar();
  });
  carregar();

  return {
    /** Parte da definição da meta; null quando falta a data. */
    ler() {
      if (!nivel) return { cinturaCm: cintura };
      if (caminho === "manter") return { nivel, caminho, cinturaCm: cintura };
      return data ? { nivel, dataAlvo: data, cinturaCm: cintura } : null;
    },
    comNivel: () => nivel !== "",
  };
}

/** Faixa de peso saudável com a posição de hoje e da meta (OMS: IMC 18,5 a 25). */
export function faixaHtml(faixa, hojeKg, metaKg) {
  const valores = [faixa.minKg, faixa.maxKg, hojeKg, metaKg].filter((v) => v !== null && v !== undefined);
  const ini = Math.min(...valores) - 6;
  const fim = Math.max(...valores) + 6;
  const pos = (v) => `${(((v - ini) / (fim - ini)) * 100).toFixed(2)}%`;
  return html`
    <div class="faixa" role="img" aria-label="Faixa de peso saudável de ${nf(faixa.minKg, 0)} a ${nf(faixa.maxKg, 0)} kg; hoje ${nf(hojeKg, 1)} kg${metaKg ? `; meta ${nf(metaKg, 1)} kg` : ""}">
      <div class="faixa-trilho"><div class="faixa-saudavel" style="left:${pos(faixa.minKg)};width:calc(${pos(faixa.maxKg)} - ${pos(faixa.minKg)})"></div></div>
      <span class="faixa-marca hoje" style="left:${pos(hojeKg)}"><span>Hoje ${nf(hojeKg, 1)} kg</span></span>
      ${metaKg && Math.abs(metaKg - hojeKg) >= 0.5 ? html`<span class="faixa-marca meta" style="left:${pos(metaKg)}"><span>Meta ${nf(metaKg, 1)} kg</span></span>` : ""}
    </div>
    <p class="suave dica">Faixa verde: peso saudável para a sua altura, de ${nf(faixa.minKg, 0)} a ${nf(faixa.maxKg, 0)} kg (IMC da OMS).</p>`;
}

/** Primeira tela: o objetivo em português simples, com ajuda para quem não sabe. */
function escolherObjetivo(cartao, estado, ir) {
  const c = estado.corpoAtual;
  cartao.innerHTML = html`
    <h1>Qual é o seu objetivo?</h1>
    ${c ? html`<p class="suave">Hoje: <strong>${nf(c.pesoKg, 1)} kg</strong>, IMC ${nf(c.imc, 1)}.</p>${faixaHtml(c.faixaSaudavel, c.pesoKg, null)}` : ""}
    <div class="escolhas">
      ${Object.entries(OBJETIVOS).map(([k, o]) => html`
        <button type="button" class="escolha" data-objetivo="${k}"><strong>${o.titulo}</strong><span>${o.texto}</span></button>`)}
    </div>
    <div class="acoes"><button type="button" class="link" id="ajuda">Não sei qual escolher. Me ajude</button></div>`;
  window.scrollTo(0, 0);
  cartao.querySelectorAll("[data-objetivo]").forEach((b) => b.addEventListener("click", () => ir("detalhes", b.dataset.objetivo)));
  cartao.querySelector("#ajuda").addEventListener("click", () => ir("ajuda"));
}

const MOTIVOS_SUGESTAO = {
  imc_sobrepeso: (r) => `Seu IMC é ${nf(r.imc, 1)}, na faixa de sobrepeso da OMS (a partir de 25).`,
  cintura_risco: () => "Sua cintura está na faixa de risco aumentado da OMS.",
  peso_saudavel: (r) => `Seu IMC é ${nf(r.imc, 1)}, na faixa saudável da OMS: dá para mudar o corpo sem mudar o peso, trocando gordura por músculo.`,
};

/** "Não sei qual é o meu objetivo": duas perguntas e uma sugestão com o motivo. */
function ajudaObjetivo(cartao, estado, ir) {
  cartao.innerHTML = html`
    <button type="button" class="link" id="voltar">← Voltar</button>
    <h1>Vamos descobrir juntos</h1>
    <p class="suave">A sugestão usa o seu peso e a sua altura (IMC) e, se você souber, a medida da cintura, que mostra a gordura da barriga.</p>
    <form id="f" novalidate>
      <label class="campo curto">Medida da cintura em cm <small class="suave">(opcional)</small>
        <input type="number" name="cintura" inputmode="decimal" min="1" step="0.5" placeholder="ex.: 90">
        <small class="suave">Com uma fita métrica, no meio entre a última costela e o osso do quadril, sem apertar.</small>
      </label>
      ${erroBox}
      <div class="acoes"><button class="botao" type="submit">Ver sugestão</button></div>
    </form>
    <div id="resultado"></div>`;
  window.scrollTo(0, 0);
  cartao.querySelector("#voltar").addEventListener("click", () => ir("escolher"));
  const f = cartao.querySelector("#f");
  f.addEventListener("submit", (ev) => {
    ev.preventDefault();
    enviando(cartao, f.querySelector("[type=submit]"), async () => {
      const cintura = numero(f.cintura.value);
      if (Number.isNaN(cintura) || (cintura !== null && cintura <= 0)) throw new Error("Informe a cintura em cm ou deixe em branco.");
      const r = await api("cadastro/objetivo/sugerir", { body: { cinturaCm: cintura } });
      const o = OBJETIVOS[r.objetivo];
      const caixa = cartao.querySelector("#resultado");
      caixa.innerHTML = html`
        <div class="sugestao-objetivo">
          <p class="suave">Sugestão para você</p>
          <h2>${o.titulo}</h2>
          <p>${o.texto}</p>
          <ul>${r.motivos.map((m) => html`<li>${MOTIVOS_SUGESTAO[m](r)}</li>`)}</ul>
          <div class="acoes">
            <button class="botao" type="button" id="seguir">Seguir com esta</button>
            <button class="botao secundario" type="button" id="outra">Escolher outro objetivo</button>
          </div>
        </div>`;
      caixa.querySelector("#seguir").addEventListener("click", () => ir("detalhes", r.objetivo));
      caixa.querySelector("#outra").addEventListener("click", () => ir("escolher"));
      caixa.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });
}

/**
 * Linha do treino no destino (decisão 126): fala do treino que a pessoa cadastrou (vezes por semana), não de um
 * número padrão. O gasto desses treinos já entra nas calorias por dia.
 */
export function treinoDoDestino(d) {
  const n = d.musculacaoPorSemana ?? 0;
  const papel = d.objetivo === "recomposicao" ? "é ela que troca gordura por músculo"
    : d.objetivo === "ganhar" ? "é ela que transforma as calorias a mais em músculo"
    : "ela ajuda a manter os músculos enquanto a gordura vai embora";
  if (n > 0) return `musculação ${n} ${n === 1 ? "vez" : "vezes"} por semana, como você cadastrou: ${papel}. O gasto desses treinos já está nas calorias por dia.`;
  return `você ainda não tem musculação nos treinos. Ela faz parte do plano (${papel}); cadastre na página Treino e as calorias se ajustam.`;
}

/** Cartão "onde você quer chegar": hoje, destino, proteína e o que muda no plano. */
export function destinoHtml(p) {
  const d = p.destino;
  const emagrecer = d.objetivo === "emagrecer";
  const ganhar = d.objetivo === "ganhar";
  const g = d.gordura;
  const comData = emagrecer || ganhar || g;
  const semanas = comData && !p.deficit.metaAtingida && p.deficit.diasRestantes > 0 ? Math.ceil(p.deficit.diasRestantes / 7) : null;
  return html`
    <div class="destino">
      ${g ? html`
      <div class="destino-colunas">
        <div><span class="suave">Gordura hoje</span><strong>${nf(g.inicialPct, 1)}%</strong><small>${nf(d.pesoAtualKg, 1)} kg</small></div>
        <div class="destino-seta" aria-hidden="true">→</div>
        <div><span class="suave">Meta · ${NIVEIS[g.nivel].titulo}</span><strong>${nf(g.alvoPct)}%</strong><small>${d.mantendoOPeso ? "mantendo" : "perto de"} ${nf(d.pesoAlvoKg, 1)} kg</small></div>
      </div>` : html`
      <div class="destino-colunas">
        <div><span class="suave">Hoje</span><strong>${nf(d.pesoAtualKg, 1)} kg</strong><small>IMC ${nf(d.imcAtual, 1)}</small></div>
        <div class="destino-seta" aria-hidden="true">→</div>
        <div><span class="suave">${emagrecer ? "Destino" : ganhar ? "Chegada" : "Peso de referência"}</span><strong>${nf(d.pesoAlvoKg, 1)} kg</strong>
          <small>${emagrecer || ganhar ? `IMC ${nf(d.imcAlvo, 1)}` : "manter perto disso"}</small></div>
      </div>`}
      ${faixaHtml(d.faixaSaudavel, d.pesoAtualKg, comData ? d.pesoAlvoKg : null)}
      <ul class="destino-lista">
        ${g?.ritmo ? html`<li><strong>Ritmo:</strong> cerca de ${nf(g.ritmo.pctPorSemana, 2)}% de gordura a menos por semana
          (${nf(g.ritmo.pctPorMes, 1)}% por mês). Chega a ${nf(g.alvoPct)}% em ${dataBr(g.ritmo.dataAlvo)}${d.mantendoOPeso ? ", mantendo o peso" : ""}.</li>` : ""}
        ${semanas !== null && !ganhar ? html`<li><strong>Chegada:</strong> ${dataBr(p.deficit.dataAlvo)} (cerca de ${nf(semanas)} semanas)</li>` : ""}
        <li><strong>Proteína por dia:</strong> cerca de ${nf(d.proteina.gramas)} g (${nf(d.proteina.gPorKg, 1)} g por kg${d.proteina.musculacao ? ", mais alta porque você faz musculação" : ""})</li>
        <li><strong>Calorias por dia:</strong> ${p.metaCalorica !== null ? `${nf(p.metaCalorica)} kcal` : "aparecem depois que você preencher a rotina"}</li>
        <li><strong>Treino:</strong> ${treinoDoDestino(d)}</li>
        ${ganhar ? html`<li><strong>Como acompanhar:</strong> o peso deve subir devagar. Meça a cintura no Perfil a cada duas semanas:
          se ela subir depressa, o ganho está vindo mais em gordura.</li>` : ""}
        ${d.objetivo === "recomposicao" ? html`<li><strong>Como acompanhar:</strong> ${g
          ? (g.metodo === "cintura"
            ? "meça a cintura no Perfil a cada uma ou duas semanas: é ela que move a barra de progresso."
            : "o peso tendência move a barra de progresso; a cintura e as fotos ajudam a ver a mudança.")
          : "o peso deve ficar parecido; a mudança aparece na cintura e nas fotos."}</li>` : ""}
      </ul>
    </div>`;
}

/** Reduz a foto no próprio navegador (lado maior até 1080 px, JPEG) antes de guardar. */
export async function reduzirFoto(arquivo) {
  const imagem = await createImageBitmap(arquivo);
  for (const [lado, qualidade] of [[1080, 0.85], [900, 0.75], [720, 0.7]]) {
    const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(imagem.width * escala);
    canvas.height = Math.round(imagem.height * escala);
    canvas.getContext("2d").drawImage(imagem, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", qualidade);
    if (url.length * 0.75 < 580_000) return url;
  }
  throw new Error("Não foi possível reduzir esta foto. Tente outra.");
}

/** Fotos de referência: hoje e onde quer chegar. Ficam só neste computador. */
async function fotosHtml(caixa) {
  const fotos = await api("fotos").catch(() => null);
  if (!fotos) return (caixa.innerHTML = "");
  const ultima = (tipo) => fotos.filter((f) => f.tipo === tipo).at(-1);
  const slot = (tipo, titulo) => {
    const f = ultima(tipo);
    return html`
      <div class="foto-slot">
        <span class="suave">${titulo}</span>
        ${f ? html`<img src="api/fotos/${f.id}" alt="${titulo}">` : html`<div class="foto-vazia" aria-hidden="true"></div>`}
        <label class="botao secundario pequeno">${f ? "Trocar foto" : "Escolher foto"}<input type="file" accept="image/*" data-tipo="${tipo}" hidden></label>
        ${f ? html`<button type="button" class="link" data-remover-foto="${f.id}">Remover</button>` : ""}
      </div>`;
  };
  caixa.innerHTML = html`
    <h2>Fotos <small class="suave">(opcional)</small></h2>
    <p class="suave">Uma foto sua de hoje e uma do corpo que você quer alcançar ajudam a visualizar o caminho.
      Elas ficam guardadas só neste computador e não são enviadas para lugar nenhum. A foto do objetivo é uma
      referência: cada corpo responde de um jeito.</p>
    <div class="fotos">${slot("atual", "Hoje")}${slot("objetivo", "Onde quero chegar")}</div>
    <p class="aviso erro" role="alert" hidden id="erroFoto"></p>`;
  const erro = caixa.querySelector("#erroFoto");
  caixa.querySelectorAll("input[type=file]").forEach((inp) =>
    inp.addEventListener("change", async () => {
      const arquivo = inp.files?.[0];
      if (!arquivo) return;
      mostrarErro(erro, null);
      try {
        await api("fotos", { body: { tipo: inp.dataset.tipo, dataUrl: await reduzirFoto(arquivo) } });
        await fotosHtml(caixa);
      } catch (e) {
        mostrarErro(erro, e);
      }
    }),
  );
  caixa.querySelectorAll("[data-remover-foto]").forEach((b) =>
    b.addEventListener("click", async () => {
      await api("fotos/remover", { body: { id: Number(b.dataset.removerFoto) } });
      await fotosHtml(caixa);
    }),
  );
}

/**
 * Campos do ganho de massa (decisão 111): peso de chegada e os dois ritmos do app. Usado no cadastro e no Perfil.
 * `ganho` vem do servidor: as opções (ritmo e superávit) e o maior peso aceito (antes da obesidade pela OMS).
 */
export function camposGanho(estado, atual) {
  const ganho = estado.corpoAtual?.ganho;
  const c = estado.corpoAtual;
  const ritmoAtual = atual?.ritmo?.valor;
  const marcado = (o, i) => (ritmoAtual !== undefined ? Math.abs(o.ritmoPctSemana - ritmoAtual) < 1e-9 : i === 0);
  return html`
    <label class="campo curto">Peso de chegada (kg)
      <input type="number" name="alvo" inputmode="decimal" min="1" step="0.1" value="${atual?.pesoAlvoKg ?? ""}" required>
      ${c && ganho ? html`<small class="suave">Hoje: ${nf(c.pesoKg, 1)} kg. Faixa saudável para a sua altura até ${nf(c.faixaSaudavel.maxKg, 0)} kg;
        o app aceita até ${nf(Math.floor(ganho.pesoMaximoKg * 10) / 10, 1)} kg (antes da obesidade pela OMS).</small>` : ""}
    </label>
    <fieldset class="campo">
      <legend>Em que ritmo?</legend>
      <div class="escolhas">
        ${(ganho?.opcoes ?? []).map((o, i) => html`
          <label class="escolha${marcado(o, i) ? " marcada" : ""}">
            <input type="radio" name="ritmoGanho" value="${o.codigo}" ${marcado(o, i) ? "checked" : ""}>
            <strong>${RITMOS_GANHO[o.codigo].titulo}: ${c ? `cerca de ${nf((o.ritmoPctSemana / 100) * c.pesoKg, 2)} kg por semana` : `${nf(o.ritmoPctSemana, 2)}% do peso por semana`}</strong>
            <span>Comer ${nf(o.superavitFracao * 100)}% acima do que mantém o peso. ${RITMOS_GANHO[o.codigo].texto}</span>
          </label>`)}
      </div>
    </fieldset>
    <p class="suave dica">Os ritmos seguem a revisão de Iraki e colegas (2019): ganhar de 0,25% a 0,5% do peso por semana,
      comendo de 10% a 20% acima do que mantém o peso.</p>`;
}

/** Marca visualmente a escolha de rádio dentro de `label.escolha` (mesmo jeito do foco do treino). */
export function marcarEscolhas(raiz) {
  raiz.addEventListener("change", (ev) => {
    if (ev.target.type !== "radio" || !ev.target.closest("label.escolha")) return;
    raiz.querySelectorAll(`label.escolha input[name="${ev.target.name}"]`).forEach((i) => i.closest("label.escolha").classList.toggle("marcada", i.checked));
  });
}

/** Segunda tela: os detalhes do objetivo, o destino ao vivo e as fotos. */
function detalhesObjetivo(cartao, estado, avancar, objetivo, ir) {
  const o = OBJETIVOS[objetivo];
  const atual = estado.rascunhoMeta ?? estado.metaAtiva;
  const m = atual && objetivoDe(atual) === "emagrecer" ? atual : null;
  const emagrecer = objetivo === "emagrecer";
  const ganhar = objetivo === "ganhar";
  const metaGanhar = atual && objetivoDe(atual) === "ganhar" ? atual : null;
  const ganho = estado.corpoAtual?.ganho;
  const metaDefinir = atual && objetivoDe(atual) === "recomposicao" ? atual : null;
  const faixa = estado.corpoAtual?.faixaSaudavel;
  cartao.innerHTML = html`
    <button type="button" class="link" id="trocar">← Trocar objetivo</button>
    <h1>${o.titulo}</h1>
    <p class="suave">${o.texto}</p>
    <form id="f" novalidate>
      ${emagrecer ? html`
        <label class="campo curto">Peso-alvo (kg)
          <input type="number" name="alvo" inputmode="decimal" min="1" step="0.1" value="${m?.pesoAlvoKg ?? ""}" required>
          ${faixa ? html`<small class="suave">Faixa saudável para a sua altura: ${nf(faixa.minKg, 0)} a ${nf(faixa.maxKg, 0)} kg.</small>` : ""}
        </label>
        <fieldset class="campo">
          <legend>Como você quer definir a meta?</legend>
          <div class="opcoes">
            <label><input type="radio" name="modo" value="data" ${m?.modo !== "ritmo" ? "checked" : ""}> Chegar até uma data</label>
            <label><input type="radio" name="modo" value="ritmo" ${m?.modo === "ritmo" ? "checked" : ""}> Perder num ritmo por semana</label>
          </div>
        </fieldset>
        <label class="campo curto" id="campoData">Data-alvo
          <input type="date" name="data" min="${estado.hoje}" value="${m?.modo === "data" ? m.dataAlvo : ""}">
        </label>
        <div class="grade" id="campoRitmo">
          <label class="campo">Ritmo por semana
            <input type="number" name="ritmo" inputmode="decimal" min="0" step="0.05" value="${m?.modo === "ritmo" ? m.ritmo.valor : ""}">
          </label>
          <label class="campo">Unidade
            <select name="unidade">
              <option value="percentual" ${m?.modo === "ritmo" && m.ritmo.unidade === "percentual" ? "selected" : ""}>% do peso</option>
              <option value="kg" ${m?.modo === "ritmo" && m.ritmo.unidade === "kg" ? "selected" : ""}>kg</option>
            </select>
          </label>
        </div>` : ganhar ? camposGanho(estado, metaGanhar) : html`<div id="definicao" class="definicao"></div>`}
      <div id="previa" class="previa" aria-live="polite"></div>
      <div id="cinturaDef"></div>
      <div id="fotos" class="bloco-fotos"></div>
      ${erroBox}
      <div class="acoes"><button class="botao" type="submit">Continuar</button></div>
    </form>`;
  window.scrollTo(0, 0);
  cartao.querySelector("#trocar").addEventListener("click", () => ir("escolher"));
  const f = cartao.querySelector("#f");
  const caixa = cartao.querySelector("#previa");
  fotosHtml(cartao.querySelector("#fotos"));
  let definicao = null;

  const ler = () => {
    if (ganhar) {
      const alvo = numero(f.alvo.value);
      const ritmo = f.querySelector("input[name=ritmoGanho]:checked")?.value;
      return alvo && ritmo ? { objetivo, pesoAlvoKg: alvo, ritmoGanho: ritmo } : null;
    }
    if (!emagrecer) {
      const parte = definicao?.ler();
      return parte ? { objetivo, ...parte } : null;
    }
    const alvo = numero(f.alvo.value);
    if (!alvo) return null;
    if (f.modo.value === "data") return f.data.value ? { objetivo, pesoAlvoKg: alvo, modo: "data", dataAlvo: f.data.value } : null;
    const valor = numero(f.ritmo.value);
    return valor ? { objetivo, pesoAlvoKg: alvo, modo: "ritmo", ritmo: { unidade: f.unidade.value, valor } } : null;
  };

  const mostrarCampos = () => {
    if (!emagrecer) return;
    cartao.querySelector("#campoData").hidden = f.modo.value !== "data";
    cartao.querySelector("#campoRitmo").hidden = f.modo.value !== "ritmo";
  };

  const usarData = (data) => {
    f.modo.value = "data";
    f.data.value = data;
    mostrarCampos();
    atualizar();
  };

  const desenharPrevia = (p) => {
    caixa.innerHTML = html`${emagrecer || ganhar || (p.destino.gordura && !p.destino.mantendoOPeso) ? ritmoHtml(p) : ""}${destinoHtml(p)}`;
    caixa.querySelectorAll("[data-usar]").forEach((b) => b.addEventListener("click", () => usarData(b.dataset.usar)));
  };

  const atualizar = aoParar(async () => {
    const def = ler();
    if (!def) {
      caixa.innerHTML = emagrecer
        ? html`<p class="suave">Preencha o peso-alvo e a ${f.modo.value === "data" ? "data" : "velocidade"} para ver o seu destino.</p>`
        : ganhar ? html`<p class="suave">Preencha o peso de chegada para ver o seu plano.</p>`
        : html`<p class="suave">Escolha a data para ver o seu destino.</p>`;
      return;
    }
    try {
      desenharPrevia(await api("cadastro/meta/previa", { body: def }));
    } catch (e) {
      caixa.innerHTML = html`<div class="aviso erro">${mensagemMeta(e)}</div>`;
    }
  });

  const doBloco = (ev) => ev.target.closest?.("#definicao, .bloco-cintura");
  f.addEventListener("input", (ev) => ev.target.type !== "file" && !doBloco(ev) && atualizar());
  f.addEventListener("change", (ev) => {
    if (ev.target.type === "file" || doBloco(ev)) return;
    mostrarCampos();
    atualizar();
  });
  if (ganhar) marcarEscolhas(f);
  if (!emagrecer && !ganhar) {
    definicao = blocoDefinicao(cartao.querySelector("#definicao"), {
      hoje: estado.hoje, atual: metaDefinir, aoMudar: atualizar, caixaCintura: cartao.querySelector("#cinturaDef"),
    });
  }
  mostrarCampos();
  atualizar();

  f.addEventListener("submit", (ev) => {
    ev.preventDefault();
    enviando(cartao, f.querySelector("[type=submit]"), async () => {
      const def = ler();
      if (!def) throw new Error(emagrecer ? "Preencha o peso-alvo e a data ou o ritmo." : ganhar ? "Preencha o peso de chegada e o ritmo." : "Escolha a data para chegar.");
      try {
        await api("cadastro/meta", { body: def });
      } catch (e) {
        if (e.codigo === "META_INSEGURA" && e.detalhes?.sugestao) {
          desenharPrevia({ ...(await api("cadastro/meta/previa", { body: def })) });
        }
        throw new Error(mensagemMeta(e));
      }
      avancar();
    });
  });
}

/**
 * Ritmo da meta, sem veredito (decisão 54): se a meta é tranquila ou agressiva depende também do gasto com
 * a rotina e os treinos, que ainda não foram informados. O semáforo completo aparece na alimentação.
 */
export function ritmoHtml(p) {
  if (p.deficit.ganho) return ganhoHtml(p);
  const d = p.deficit;
  if (d.metaAtingida) return html`<div class="aviso info">Você já está no peso-alvo. Não há déficit a cumprir.</div>`;
  return html`
    <div class="ritmo-meta">
      <dl class="numeros compacto">
        <div><dt>Ritmo</dt><dd>${nf(d.ritmoKgSemana, 2)} kg</dd><small>por semana (${nf(d.ritmoPercentualSemana, 2)}% do peso)</small></div>
        <div><dt>Chegada</dt><dd>${dataBr(d.dataAlvo)}</dd><small>em ${nf(d.diasRestantes)} dias</small></div>
        <div><dt>Déficit</dt><dd>${nf(d.D)} kcal</dd><small>por dia</small></div>
      </dl>
      <p class="suave dica">Se essa meta é tranquila ou puxada depende também de quanto você gasta no dia a dia e nos treinos.
        O app avalia isso na etapa de alimentação, depois da rotina e dos treinos.</p>
    </div>`;
}

/**
 * Quadro do gasto e da meta na alimentação (decisões 54 e 55): de onde vem o gasto, quanto comer para o
 * objetivo e a data, o semáforo completo e a meta de proteína. Com semáforo vermelho, oferece as datas seguras.
 */
/** A mesma meta com outra data (decisão 126): definir o corpo leva o nível; emagrecer, o peso-alvo. */
function metaComData(meta, dataAlvo) {
  if (meta.gordura) return { objetivo: "recomposicao", nivel: meta.gordura.nivel, dataAlvo };
  return { objetivo: meta.objetivo, pesoAlvoKg: meta.pesoAlvoKg, modo: "data", dataAlvo };
}

let avisoBalanco = null;

function desenharBalanco(quadro, b, recarregar, podeAjustarMeta = true) {
  const p = b.previa;
  const aviso = avisoBalanco;
  avisoBalanco = null;
  const manter = b.meta.modo === "manter";
  const c = b.composicao;
  quadro.innerHTML = html`
    <h2 class="com-icone">${icone("moeda")}Seu gasto e a sua meta</h2>
    <dl class="numeros conta">
      <div><dt>Basal</dt><dd>${nf(c.basal)} <span class="unidade">kcal</span></dd><small>o corpo em repouso</small></div>
      <div><dt>Dia a dia</dt><dd>+${nf(c.rotina)} <span class="unidade">kcal</span></dd><small>trabalho, deslocamento e tarefas</small></div>
      <div><dt>Treinos</dt><dd>+${nf(c.treinos)} <span class="unidade">kcal</span></dd><small>média por dia na semana</small></div>
      <div class="total"><dt>Meta de calorias</dt><dd>${p.metaCalorica !== null ? html`${nf(p.metaCalorica)} <span class="unidade">kcal</span>` : "—"}</dd>
        <small>${manter ? "no gasto do dia, para manter o peso" : p.deficit.ganho ? `por dia · ${nf(p.deficit.ganho.kcalAMais ?? 0)} kcal acima do que mantém o peso` : `por dia · déficit de ${nf(p.deficit.D)} kcal`}</small></div>
    </dl>
    ${manter ? "" : previaHtml(p, null, { completo: true, avaliacao: true })}
    ${p.limite ? html`<p class="aviso atencao">${textoLimite(p.limite, p.metaCalorica)} Escolha uma data nova:</p>` : ""}
    ${p.cor === "vermelho" && p.sugestao ? html`
      <div class="sugestoes">
        ${p.sugestao.primeiraSegura ? html`<button type="button" class="botao secundario pequeno" data-usar="${p.sugestao.primeiraSegura}">Mudar a data para ${dataBr(p.sugestao.primeiraSegura)}</button>` : ""}
        ${p.sugestao.primeiraVerde && p.sugestao.primeiraVerde !== p.sugestao.primeiraSegura ? html`<button type="button" class="botao secundario pequeno" data-usar="${p.sugestao.primeiraVerde}">Mudar para ${dataBr(p.sugestao.primeiraVerde)} (verde)</button>` : ""}
        ${podeAjustarMeta ? html`<a class="botao secundario pequeno" href="#/cadastro/meta">Ajustar a meta</a>` : html`<a class="botao secundario pequeno" href="#/perfil">Mudar a meta no Perfil</a>`}
      </div>` : ""}
    ${aviso ? html`<p class="aviso atencao" role="status">${aviso}</p>` : ""}
    ${b.cardapio.some((x) => x.foraDaMeta) ? html`
      <div class="aviso atencao aviso-acao">
        <span>Seu cardápio salvo tem ${b.cardapio.map((x) => `${nf(x.total)} kcal`).join(" / ")}, longe da meta de ${nf(p.metaCalorica)} kcal.
          Ajustar mantém os mesmos alimentos e opções e muda só as porções.</span>
        <button type="button" class="botao pequeno" id="ajustarCardapio">Ajustar o cardápio à meta</button>
      </div>` : ""}
    <p class="proteina-meta"><strong class="com-icone">${icone("frango", 14)}Meta de proteína:</strong> ${nf(b.proteina.gramas)} g por dia
      <span class="suave">(${nf(b.proteina.gPorKg, 1)} g por kg${b.proteina.musculacao ? ", mais alta porque você faz musculação" : ""})</span></p>
    <p class="aviso erro" role="alert" hidden id="erroBalanco"></p>`;
  quadro.querySelector("#ajustarCardapio")?.addEventListener("click", async (ev) => {
    const botao = ev.currentTarget;
    botao.disabled = true;
    botao.textContent = "Ajustando…";
    try {
      const r = await api("dieta/ajustar-a-meta", { body: {} });
      // Decisão 126: se parte do cardápio não pôde mudar sozinha, a tela diz por que o aviso continua.
      avisoBalanco = r.aindaLonge ? AVISO_CARDAPIO_LONGE : null;
      recarregar();
    } catch (e) {
      mostrarErro(quadro.querySelector("#erroBalanco"), e);
      botao.disabled = false;
      botao.textContent = "Ajustar o cardápio à meta";
    }
  });
  quadro.querySelectorAll("[data-usar]").forEach((botao) =>
    botao.addEventListener("click", async () => {
      botao.disabled = true;
      try {
        await api(podeAjustarMeta ? "cadastro/meta" : "perfil/meta", { body: metaComData(b.meta, botao.dataset.usar) });
        recarregar();
      } catch (e) {
        mostrarErro(quadro.querySelector("#erroBalanco"), e);
        botao.disabled = false;
      }
    }),
  );
}

// ---------- Páginas de Dieta e Treino, depois do cadastro (decisão 61) ----------

/** Mostra a etapa de alimentação ou de treinos fora do cadastro, para ver e mudar o plano a qualquer momento. */
/** O que mudou ao salvar a rotina depois do cadastro (decisão 82). Os números vêm do servidor. */
function avisoRotina(r) {
  const a = r.antes;
  const d = r.depois;
  const mudou = (x, y) => (Math.round(x) === Math.round(y) ? `${nf(y)} kcal (igual)` : `${nf(x)} → ${nf(y)} kcal`);
  return html`<section class="cartao" role="status">
    <h2>Rotina salva</h2>
    <dl class="numeros compacto">
      <div><dt>Gasto médio por dia</dt><dd class="texto">${mudou(a.gastoMedio, d.gastoMedio)}</dd></div>
      <div><dt>Meta de calorias</dt><dd class="texto">${mudou(a.metaCalorica, d.metaCalorica)}</dd></div>
    </dl>
    ${d.cor === "vermelho"
      ? html`<p class="aviso erro">Com essa rotina, a meta atual ficou no vermelho (${d.motivos.map((m) => MOTIVOS_SEMAFORO[m] ?? m).join("; ")}).
          Mude a meta para uma data mais distante. <a href="#/perfil">Ir ao Perfil</a></p>`
      : d.cor === "amarelo" ? html`<p class="aviso atencao">A meta ficou no amarelo com essa rotina. Dá para seguir, ou pôr uma data mais distante no <a href="#/perfil">Perfil</a>.</p>` : ""}
    ${Math.round(a.metaCalorica) !== Math.round(d.metaCalorica)
      ? html`<p class="suave">Se o cardápio ficou longe da meta nova, o painel mostra o botão "Ajustar o cardápio à meta".</p>` : ""}
  </section>`;
}

export async function telaPlano(alvo, etapa, aviso = null) {
  const estado = await api("cadastro");
  estado.foraDoCadastro = true;
  alvo.innerHTML = html`${aviso ?? ""}<section class="cartao" id="etapa"></section>`;
  const cartao = alvo.querySelector("#etapa");
  // Rotina (decisão 82): depois de salvar, mostra o antes e o depois do gasto e da meta.
  const recarregar = (r) => telaPlano(alvo, etapa, etapa === "rotina" && r?.depois ? avisoRotina(r) : null);
  await ETAPAS[etapa](cartao, estado, recarregar);
}
