// Cadastro em etapas (SPEC 3): corpo → triagem → meta → rotina → treinos → alimentação → preferências → revisão.
// Cada etapa salva no servidor, que valida tudo com o motor. A tela só mostra e envia.
import {
  api, aoParar, cap, dataBr, DIAS_CURTOS, DIAS_SEMANA, html, MOTIVOS_SEMAFORO, mostrarErro, nf, NOME_TIPO, numero, SEMAFORO,
} from "./ui.js";
import { kcalDaPorcao, ligarBuscaTaco, tacoInstalada } from "./alimentos.js";

const ROTULOS = {
  corpo: "Corpo", triagem: "Saúde", meta: "Meta", rotina: "Rotina", treinos: "Treinos",
  alimentacao: "Alimentação", preferencias: "Preferências", revisao: "Revisão",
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
          <strong>O Lock IN não vai gerar um plano de perda de peso neste caso.</strong>
          <p>Motivo: ${r.motivos.map((m) => motivos[m] ?? m).join("; ")}.</p>
          <p>Nessa situação, perder peso precisa de acompanhamento de um médico ou nutricionista.
          Se alguma resposta estiver errada, é só corrigir e continuar.</p>`;
      });
    });
  },

  // ---------- 3. Meta (SPEC 3.2; prévia pelas decisões 25 e 32) ----------
  meta(cartao, estado, avancar) {
    const m = estado.rascunhoMeta ?? estado.metaAtiva;
    const pesoAtual = estado.pesoTendencia?.kg;
    cartao.innerHTML = html`
      <h1>Sua meta</h1>
      <p class="suave">Peso atual considerado: <strong>${nf(pesoAtual, 1)} kg</strong>.
      O semáforo mostra se a meta é segura enquanto você ajusta.</p>
      <form id="f" novalidate>
        <label class="campo curto">Peso-alvo (kg)
          <input type="number" name="alvo" inputmode="decimal" min="1" step="0.1" value="${m?.pesoAlvoKg ?? ""}" required>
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
        </div>
        <div id="previa" class="previa" aria-live="polite"></div>
        ${erroBox}
        <div class="acoes"><button class="botao" type="submit">Continuar</button></div>
      </form>`;
    const f = cartao.querySelector("#f");
    const caixa = cartao.querySelector("#previa");

    const ler = () => {
      const alvo = numero(f.alvo.value);
      if (!alvo) return null;
      if (f.modo.value === "data") return f.data.value ? { pesoAlvoKg: alvo, modo: "data", dataAlvo: f.data.value } : null;
      const valor = numero(f.ritmo.value);
      return valor ? { pesoAlvoKg: alvo, modo: "ritmo", ritmo: { unidade: f.unidade.value, valor } } : null;
    };

    const mostrarCampos = () => {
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
      caixa.innerHTML = previaHtml(p, estado.hoje);
      caixa.querySelectorAll("[data-usar]").forEach((b) => b.addEventListener("click", () => usarData(b.dataset.usar)));
    };

    const atualizar = aoParar(async () => {
      const def = ler();
      if (!def) {
        caixa.innerHTML = html`<p class="suave">Preencha o peso-alvo e a ${f.modo.value === "data" ? "data" : "velocidade"} para ver o semáforo.</p>`;
        return;
      }
      try {
        desenharPrevia(await api("cadastro/meta/previa", { body: def }));
      } catch (e) {
        caixa.innerHTML = html`<div class="aviso erro">${mensagemMeta(e)}</div>`;
      }
    });

    f.addEventListener("input", atualizar);
    f.addEventListener("change", () => {
      mostrarCampos();
      atualizar();
    });
    mostrarCampos();
    atualizar();

    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      enviando(cartao, f.querySelector("[type=submit]"), async () => {
        const def = ler();
        if (!def) throw new Error("Preencha o peso-alvo e a data ou o ritmo.");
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
  },

  // ---------- 4. Rotina de 24 h (SPEC 3.3) ----------
  rotina(cartao, estado, avancar) {
    const catalogo = estado.catalogo.rotina;
    const total = estado.limites.minutosDoDia;
    const tipos = estado.rotina.dias.every((t) => t) ? [...estado.rotina.dias] : ["util", "util", "util", "util", "util", "folga", "folga"];
    const blocos = {};
    for (const t of ["util", "folga"]) {
      blocos[t] = Object.fromEntries(catalogo.map((c) => [c.codigo, 0]));
      for (const b of estado.rotina[t]) blocos[t][b.codigo] = b.minutos;
    }
    let aba = "util";
    const usados = () => ["util", "folga"].filter((t) => tipos.includes(t));

    const desenhar = () => {
      if (!usados().includes(aba)) aba = usados()[0];
      const soma = Object.values(blocos[aba]).reduce((s, m) => s + m, 0);
      cartao.innerHTML = html`
        <h1>Sua rotina de 24 horas</h1>
        <p class="suave">Diga como você passa um dia típico. Isso define quanto você gasta fora do treino.</p>

        <h2>Quais dias são de trabalho e quais são de folga?</h2>
        <div class="dias" role="group" aria-label="Tipo de cada dia">
          ${DIAS_SEMANA.map((d, i) => html`
            <button type="button" class="dia ${tipos[i]}" data-dia="${i}" aria-label="${d}: ${NOME_TIPO[tipos[i]]}">
              <span>${DIAS_CURTOS[i]}</span><small>${tipos[i] === "util" ? "Útil" : "Folga"}</small>
            </button>`)}
        </div>
        <p class="suave dica">Clique num dia para trocar entre útil e folga.</p>

        <div class="abas" role="tablist">
          ${usados().map((t) => html`<button type="button" role="tab" class="aba" data-aba="${t}" aria-selected="${t === aba}">${cap(NOME_TIPO[t])}</button>`)}
        </div>
        <p class="suave dica">O tempo dos treinos é descontado de <strong>"Sentado, descanso ou TV"</strong>.
        Deixe ali pelo menos o tempo dos seus treinos desse tipo de dia.</p>
        ${aba === "folga" && usados().includes("util") ? html`<button type="button" class="botao secundario pequeno" id="copiar">Copiar do dia útil</button>` : ""}
        <table class="tabela rotina">
          <thead><tr><th>Atividade</th><th>Horas</th><th>Minutos</th></tr></thead>
          <tbody>
            ${catalogo.map((c) => html`
              <tr>
                <td>${c.nome}</td>
                <td><input type="number" min="0" max="24" step="1" inputmode="numeric" data-cod="${c.codigo}" data-parte="h" value="${Math.floor(blocos[aba][c.codigo] / 60) || ""}" aria-label="${c.nome}, horas"></td>
                <td><input type="number" min="0" max="59" step="5" inputmode="numeric" data-cod="${c.codigo}" data-parte="m" value="${blocos[aba][c.codigo] % 60 || ""}" aria-label="${c.nome}, minutos"></td>
              </tr>`)}
          </tbody>
        </table>
        <p id="soma" class="soma"></p>
        ${erroBox}
        <div class="acoes"><button class="botao" id="continuar" type="button">Continuar</button></div>`;
      mostrarSoma(soma);

      cartao.querySelectorAll("[data-dia]").forEach((b) =>
        b.addEventListener("click", () => {
          const i = Number(b.dataset.dia);
          tipos[i] = tipos[i] === "util" ? "folga" : "util";
          desenhar();
        }),
      );
      cartao.querySelectorAll("[data-aba]").forEach((b) => b.addEventListener("click", () => ((aba = b.dataset.aba), desenhar())));
      cartao.querySelector("#copiar")?.addEventListener("click", () => ((blocos.folga = { ...blocos.util }), desenhar()));
      cartao.querySelectorAll("input[data-cod]").forEach((inp) =>
        inp.addEventListener("input", () => {
          const linha = cartao.querySelectorAll(`input[data-cod="${inp.dataset.cod}"]`);
          const h = numero(linha[0].value) || 0;
          const m = numero(linha[1].value) || 0;
          blocos[aba][inp.dataset.cod] = Math.max(0, Math.round(h * 60 + m));
          mostrarSoma(Object.values(blocos[aba]).reduce((s, x) => s + x, 0));
        }),
      );
      const botao = cartao.querySelector("#continuar");
      botao.addEventListener("click", () =>
        enviando(cartao, botao, async () => {
          for (const t of usados()) {
            const lista = Object.entries(blocos[t]).filter(([, m]) => m > 0).map(([codigo, minutos]) => ({ codigo, minutos }));
            try {
              await api("cadastro/rotina", { body: { tipo: t, blocos: lista } });
            } catch (e) {
              aba = t;
              desenhar();
              throw new Error(`${cap(NOME_TIPO[t])}: ${e.message}`);
            }
          }
          await api("cadastro/dias", { body: { tipos } });
          await api("cadastro/etapa", { body: { etapa: "rotina" } });
          avancar();
        }),
      );
    };

    const mostrarSoma = (soma) => {
      const el = cartao.querySelector("#soma");
      const hm = (min) => `${Math.floor(Math.abs(min) / 60)} h ${Math.abs(min) % 60} min`;
      const falta = total - soma;
      el.className = "soma " + (falta === 0 ? "ok" : "pendente");
      el.textContent =
        falta === 0 ? `Total: 24 h. Fechou!` : falta > 0 ? `Total: ${hm(soma)}. Faltam ${hm(falta)}.` : `Total: ${hm(soma)}. Passou ${hm(falta)} das 24 h.`;
    };

    desenhar();
  },

  // ---------- 5. Treinos (SPEC 3.4) ----------
  treinos(cartao, estado, avancar) {
    const grupos = estado.catalogo.grupos;
    const porCodigo = Object.fromEntries(grupos.flatMap((g) => g.atividades.map((a) => [a.codigo, a])));
    let codigoEscolhido = null;

    cartao.innerHTML = html`
      <h1>Seus treinos</h1>
      <p class="suave">Cadastre os treinos que você já faz na semana. Se não treina, é só continuar.</p>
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
            <legend>Dias da semana</legend>
            <div class="opcoes">
              ${DIAS_CURTOS.map((d, i) => html`<label><input type="checkbox" name="dia" value="${i}"> ${d}</label>`)}
            </div>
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

    const f = cartao.querySelector("#f");
    const desenharLista = (treinos) => {
      const lista = cartao.querySelector("#lista");
      lista.innerHTML = treinos.length
        ? html`<ul class="itens">${treinos.map((t) => html`
            <li>
              <div>
                <strong>${porCodigo[t.codigo]?.nome ?? t.codigo}</strong>
                ${t.aproximado ? html`<span class="etiqueta">estimativa menos precisa: ${t.atividadeReal}</span>` : ""}
                <div class="suave">${t.minutos} min · esforço ${t.esforco} · ${t.diasDaSemana.map((d) => DIAS_CURTOS[d]).join(", ")}${t.grupoMuscular ? ` · ${t.grupoMuscular}` : ""}</div>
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
        } else {
          const explicacao =
            r.motivo === "sem_variante_para_esforco"
              ? "Esta atividade não tem uma versão para esse esforço. Escolha a que mais se parece com o seu treino:"
              : "Escolha a opção que descreve seu treino:";
          variante.innerHTML = html`
            <fieldset class="campo"><legend>${explicacao}</legend>
              <div class="opcoes coluna">
                ${r.opcoes.map((a) => html`<label><input type="radio" name="variante" value="${a.codigo}"> ${a.nome}</label>`)}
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
        const dias = [...f.querySelectorAll("[name=dia]:checked")].map((x) => Number(x.value));
        await api("cadastro/treinos", {
          body: {
            codigo: codigoEscolhido,
            esforco: Number(f.esforco.value),
            minutos: numero(f.minutos.value),
            diasDaSemana: dias,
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
  },

  // ---------- 6. Alimentação: montar comigo (SPEC 3.8) ou informar a dieta (SPEC 3.5) ----------
  async alimentacao(cartao, estado, avancar) {
    const comTaco = await tacoInstalada();
    const usados = ["util", "folga"].filter((t) => estado.rotina.dias.includes(t));
    const plano = estado.alimentacao[usados[0]] ?? [];
    const montado = plano.some((r) => r.opcoes.length > 1);
    const ir = (modo) => {
      if (modo === "manual") return planoManual(cartao, estado, avancar, comTaco, () => ir("inicio"));
      if (modo === "perguntas") return perguntasDieta(cartao, estado, (proposta) => cardapio(cartao, estado, avancar, proposta, ir), () => ir("inicio"));
      if (modo === "montado") return cardapio(cartao, estado, avancar, cardapioDoPlano(plano), ir);
      escolherComoMontar(cartao, comTaco, ir);
    };
    ir(plano.length === 0 ? "inicio" : montado && comTaco ? "montado" : "manual");
  },

  // ---------- 7. Preferências (SPEC 3.7) ----------
  preferencias(cartao, estado, avancar) {
    const detectado = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const fusos = [
      ["America/Sao_Paulo", "Horário de Brasília"],
      ["America/Manaus", "Amazonas, Mato Grosso, Rondônia e Roraima (−1 h)"],
      ["America/Rio_Branco", "Acre (−2 h)"],
      ["America/Noronha", "Fernando de Noronha (+1 h)"],
    ];
    if (!fusos.some(([f]) => f === detectado)) fusos.push([detectado, `${detectado} (deste computador)`]);
    const atual = estado.perfil.fuso;
    if (!fusos.some(([f]) => f === atual)) fusos.push([atual, atual]);
    cartao.innerHTML = html`
      <h1>Preferências</h1>
      <form id="f" novalidate>
        <label class="campo">Fuso horário <small class="suave">(define quando o seu dia termina)</small>
          <select name="fuso">${fusos.map(([v, t]) => html`<option value="${v}" ${v === atual ? "selected" : ""}>${t}</option>`)}</select>
        </label>
        <fieldset class="campo">
          <legend>Unidade de peso</legend>
          <div class="opcoes">
            <label><input type="radio" name="unidade" value="kg" checked> Quilos (kg)</label>
            <label class="suave"><input type="radio" name="unidade" value="lb" disabled> Libras (lb), em breve</label>
          </div>
        </fieldset>
        <p class="suave">Idioma: português do Brasil.</p>
        ${erroBox}
        <div class="acoes"><button class="botao" type="submit">Continuar</button></div>
      </form>`;
    const f = cartao.querySelector("#f");
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      enviando(cartao, f.querySelector("[type=submit]"), async () => {
        await api("cadastro/preferencias", { body: { fuso: f.fuso.value } });
        avancar();
      });
    });
  },

  // ---------- 8. Revisão (decisão 32) ----------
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
    const vermelho = p.cor === "vermelho";
    const metodo = r.tmb.formula === "katch-mcardle" ? "fórmula Katch-McArdle (com seu % de gordura)" : "fórmula Mifflin-St Jeor";
    cartao.innerHTML = html`
      <h1>Revisão do seu plano</h1>
      <p class="suave">Confira os números. Se algo estiver errado, volte na etapa pelo menu acima.</p>

      <dl class="numeros">
        <div><dt>Peso atual</dt><dd>${nf(r.pesoTendencia.kg, 1)} kg</dd></div>
        <div><dt>Peso-alvo</dt><dd>${nf(m.pesoAlvoKg, 1)} kg</dd></div>
        <div><dt>Metabolismo basal</dt><dd>${nf(r.tmb.tmb)} kcal/dia</dd><small>${metodo}</small></div>
        <div><dt>Gasto médio previsto</dt><dd>${nf(r.gastoMedio)} kcal/dia</dd><small>rotina e treinos, sem a digestão</small></div>
        <div><dt>Déficit necessário</dt><dd>${nf(p.deficit.D)} kcal/dia</dd></div>
        <div><dt>Meta de calorias</dt><dd>${p.metaCalorica !== null ? `${nf(p.metaCalorica)} kcal/dia` : "—"}</dd><small>fixa de segunda a domingo</small></div>
      </dl>

      ${previaHtml(p, estado.hoje, { completo: true })}

      ${p.metaCalorica !== null ? html`
        <h2>Seu plano alimentar comparado à meta</h2>
        <ul class="itens">
          ${r.planos.map((pl) => html`
            <li>
              <div><strong>${cap(NOME_TIPO[pl.tipo])}</strong>: ${nf(pl.total)} kcal
                <div class="suave">${pl.diferenca >= 0 ? `${nf(pl.diferenca)} kcal acima` : `${nf(-pl.diferenca)} kcal abaixo`} da meta (${nf(Math.abs(pl.fracao) * 100, 0)}%)</div>
              </div>
              ${pl.aviso ? html`<span class="etiqueta atencao">diferença grande</span>` : html`<span class="etiqueta ok">ok</span>`}
            </li>`)}
        </ul>
        ${r.planos.some((pl) => pl.aviso) ? html`<p class="aviso atencao">Seu plano alimentar difere mais de 10% da meta de calorias.
          Seguindo o plano assim, a chegada na data escolhida fica comprometida. Você pode ajustar o plano agora ou depois.</p>` : ""}
      ` : ""}

      ${erroBox}
      <div class="acoes">
        ${vermelho
          ? html`<a class="botao" href="#/cadastro/meta">Ajustar a meta</a>`
          : html`<button class="botao" id="concluir" type="button">Salvar meta e começar</button>`}
      </div>
      <p class="suave dica">O Lock IN faz estimativas e não substitui a orientação de um nutricionista, médico ou educador físico.</p>`;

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
function previaHtml(p, hoje, opcoes = {}) {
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
function mensagemMeta(e) {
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

/** Cardápio já salvo no plano, no mesmo formato da proposta do servidor. */
function cardapioDoPlano(plano) {
  return {
    metaKcal: null,
    refeicoes: plano.map((r) => ({
      nome: r.nome,
      alvoKcal: null,
      opcoes: r.opcoes.map((o) => ({
        nome: o.nome ?? `Opção ${o.numero}`,
        itens: o.itens.map((i) => ({ tacoId: i.tacoId, nome: i.alimento, gramas: i.quantidade, kcal: i.kcal })),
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

  const desenhar = () => {
    cartao.innerHTML = html`
      <h1>Seu cardápio</h1>
      <p class="suave">Cada refeição tem opções com praticamente as mesmas calorias. No dia a dia, coma <strong>qualquer uma</strong>
        delas: o "Segui o plano" vale para todas. Você pode mudar as gramas ou trocar as opções.</p>
      ${metaKcal ? html`<p><strong>Sua meta:</strong> ${nf(metaKcal)} kcal por dia.</p>` : ""}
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
                      <span>${i.nome}</span>
                      <span class="porcao">
                        <input type="number" min="1" step="5" inputmode="numeric" value="${i.gramas}" aria-label="Gramas de ${i.nome}"
                          data-r="${ri}" data-o="${oi}" data-i="${ii}"> g
                        <small class="suave" id="k-${ri}-${oi}-${ii}">${nf(i.kcal)} kcal</small>
                      </span>
                    </li>`)}
                </ul>
                <p class="total-opcao" id="t-${ri}-${oi}">${nf(kcalOpcao(o))} kcal</p>
                ${r.opcoes.length > 1 ? html`<button type="button" class="link" data-tirar="${ri}:${oi}">Tirar esta opção</button>` : ""}
              </article>`)}
          </div>
          ${estado.montadorDieta.respostas ? html`<button type="button" class="botao secundario pequeno" data-outras="${ri}">Ver outras opções</button>` : ""}
        </section>`)}
      <p class="soma" id="total"></p>
      ${erroBox}
      <div class="acoes">
        <button class="botao" id="usar" type="button">Usar este cardápio</button>
        <button class="botao secundario" id="refazer" type="button">Refazer as perguntas</button>
        <button class="link" id="manual" type="button">Prefiro informar minha dieta</button>
      </div>`;
    mostrarTotal();

    cartao.querySelectorAll("input[data-r]").forEach((inp) => inp.addEventListener("input", () => recalcular(inp)));
    cartao.querySelectorAll("[data-tirar]").forEach((b) =>
      b.addEventListener("click", () => {
        const [ri, oi] = b.dataset.tirar.split(":").map(Number);
        refeicoes[ri].opcoes.splice(oi, 1);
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
          desenhar();
        }),
      ),
    );
    cartao.querySelector("#refazer").addEventListener("click", () => ir("perguntas"));
    cartao.querySelector("#manual").addEventListener("click", () => ir("manual"));
    const usar = cartao.querySelector("#usar");
    usar.addEventListener("click", () =>
      enviando(cartao, usar, async () => {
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
      }),
    );
  };

  const mostrarTotal = () => {
    const total = totalDia();
    cartao.querySelector("#total").textContent = metaKcal
      ? `Total do dia: ${nf(total)} kcal (meta: ${nf(metaKcal)} kcal). Conta a opção mais calórica de cada refeição.`
      : `Total do dia: ${nf(total)} kcal. Conta a opção mais calórica de cada refeição.`;
  };

  /** Mudou as gramas: o servidor recalcula as calorias do alimento. */
  const recalcular = aoParar(async (inp) => {
    const { r, o, i } = inp.dataset;
    const item = refeicoes[r].opcoes[o].itens[i];
    item.gramas = inp.value;
    item.kcal = await kcalDaPorcao(item.tacoId, numero(inp.value));
    cartao.querySelector(`#k-${r}-${o}-${i}`).textContent = item.kcal === "" ? "—" : `${nf(item.kcal)} kcal`;
    cartao.querySelector(`#t-${r}-${o}`).textContent = `${nf(kcalOpcao(refeicoes[r].opcoes[o]))} kcal`;
    mostrarTotal();
  }, 250);

  desenhar();
  window.scrollTo(0, 0);
}
