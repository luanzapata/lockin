// Gera as páginas HTML das capturas da Agensi a partir das saídas reais da skill. Uso: node gerar-capturas.mjs <pasta com plano.json, cardapio.json, vermelho.json e treino.json> <url do logo>
import { readFileSync, writeFileSync } from "node:fs";

const D = process.argv[2];
const logo = process.argv[3];
const ler = (n) => JSON.parse(readFileSync(`${D}/${n}.json`, "utf8"));
const plano = ler("plano");
const card = ler("cardapio");
const verm = ler("vermelho");
const treino = ler("treino").ficha;

const EN = {
  "Iogurte natural": "plain yogurt", "Aveia em flocos": "rolled oats", "Banana prata": "banana",
  "Arroz branco cozido": "white rice", "Feijão carioca cozido": "pinto beans", "Feijão preto cozido": "black beans",
  "Peito de frango grelhado": "grilled chicken breast", "Peito de frango cozido": "shredded chicken", "Alface": "lettuce",
  "Tomate": "tomato", "Azeite de oliva": "olive oil", "Pão de forma integral": "whole-wheat bread",
  "Patinho grelhado": "grilled lean beef", "Filé de merluza assado": "baked hake", "Batata inglesa cozida": "boiled potato",
  "Brócolis cozido": "broccoli",
};
const REF = { "Café da manhã": "Breakfast", "Almoço": "Lunch", "Lanche da tarde": "Afternoon snack", "Jantar": "Dinner" };
const EX = {
  "Agachamento livre": "Barbell squat", "Supino reto com barra": "Barbell bench press", "Puxada frontal no pulley": "Lat pulldown",
  "Stiff com barra": "Stiff-leg deadlift", "Desenvolvimento com halteres": "Dumbbell shoulder press", "Abdominal no solo": "Floor crunch",
  "Rosca direta com barra": "Barbell curl", "Tríceps na polia (corda)": "Rope triceps pushdown",
};
const n = (x) => Math.round(x).toLocaleString("en-US");
const data = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&family=Inter:wght@400;600;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{width:1600px;height:1000px;background:#0a0e27;color:#f5f7ff;font-family:Inter,system-ui,sans-serif;padding:56px 72px;
  background-image:radial-gradient(circle at 85% 10%,rgba(61,76,158,.35),transparent 45%)}
.px{font-family:'Press Start 2P',monospace}
.topo{display:flex;align-items:center;gap:18px;margin-bottom:34px}
.topo img{width:56px;height:56px;image-rendering:pixelated}
.topo .nome{font-size:26px}
.topo .tag{color:#b3bde9;font-size:20px;margin-left:8px}
.janela{background:linear-gradient(180deg,#2a3ca3 0%,#16206a 100%);border:3px solid #eef1ff;border-radius:10px;
  box-shadow:inset 0 0 0 4px #16206a,inset 0 0 0 6px #8d9be0;padding:28px 32px}
.pergunta{display:flex;gap:14px;align-items:flex-start;margin-bottom:26px}
.pergunta .quem{background:#ffd34d;color:#1b1300;font-weight:700;border-radius:6px;padding:6px 10px;font-size:15px;white-space:nowrap}
.pergunta .txt{font-size:24px;line-height:1.4;color:#f5f7ff}
.rodape{position:absolute;left:72px;right:72px;bottom:34px;display:flex;justify-content:space-between;color:#8d9be0;font-size:16px}
.seta{color:#ffd34d}
.verde{color:#4cc38a}.vermelho{color:#ff6b6b}.amarelo{color:#ffd34d}
`;
const pagina = (corpo) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}${corpo.css ?? ""}</style></head><body>
<div class="topo"><img src="${logo}"><span class="px nome">lockin</span><span class="tag">${corpo.tag}</span></div>
${corpo.html}
<div class="rodape"><span>All numbers are real output of the lockin skill, from a deterministic engine, never guessed by the AI</span><span>Not medical advice</span></div>
</body></html>`;

// 1. Capa
writeFileSync(`${D}/1-capa.html`, pagina({
  tag: "for your AI agent",
  css: `.capa{display:grid;grid-template-columns:1.15fr 1fr;gap:56px;align-items:center;margin-top:30px}
  h1{font-size:64px;line-height:1.08;font-weight:700;letter-spacing:-1px}
  h1 em{font-style:normal;color:#ffd34d}
  .sub{font-size:25px;color:#b3bde9;margin:26px 0 34px;line-height:1.45}
  ul{list-style:none;display:grid;gap:16px}
  li{font-size:23px;display:flex;gap:14px}
  .num{font-size:20px;color:#b3bde9}.big{font-size:56px;margin:10px 0 4px}
  .linha{display:flex;justify-content:space-between;border-top:1px solid #3d4c9e;padding:16px 0;font-size:22px}
  .linha:first-of-type{border-top:0}`,
  html: `<div class="capa"><div>
    <h1>Brazilian diet &amp; workout plans, <em>calculated</em>, not guessed.</h1>
    <p class="sub">Calorie target, macros, a full day menu of Brazilian food in household measures, and a gym plan. Metric or imperial.</p>
    <ul>
      <li><span class="seta">▶</span>Health screening first, unsafe goals refused</li>
      <li><span class="seta">▶</span>Brazilian food tables (TACO, IBGE) with spoons and ladles</li>
      <li><span class="seta">▶</span>Workout plans by ACSM rules</li>
      <li><span class="seta">▶</span>Runs locally: no API keys, no data leaves your machine</li>
    </ul></div>
    <div class="janela">
      <div class="num">Daily target</div>
      <div class="px big">${n(plano.metaDiariaKcal)}</div>
      <div class="num" style="margin-bottom:18px">kcal per day · <span class="verde">● green, safe pace</span></div>
      <div class="linha"><span>Goal</span><span>${plano.plano.kgAPerder} kg by ${data(plano.plano.dataPrevista)}</span></div>
      <div class="linha"><span>Protein · Fat · Carbs</span><span>${plano.macros.proteinaG} g · ${plano.macros.gorduraG} g · ${plano.macros.carboidratoG} g</span></div>
      <div class="linha"><span>Water</span><span>${(plano.aguaMl / 1000).toFixed(1)} L</span></div>
    </div></div>`,
}));

// 2. Plano de calorias
const kv = (k, v, extra = "") => `<div class="kv"><div class="k">${k}</div><div class="v px">${v}</div><div class="e">${extra}</div></div>`;
writeFileSync(`${D}/2-plano.html`, pagina({
  tag: "calorie plan",
  css: `.grade{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin-bottom:22px}
  .kv .k{color:#b3bde9;font-size:19px;margin-bottom:12px}.kv .v{font-size:30px}.kv .e{color:#b3bde9;font-size:17px;margin-top:10px}
  .faixa{display:flex;gap:20px}.faixa .janela{flex:1}`,
  html: `<div class="pergunta"><span class="quem">You</span><span class="txt">I'm 30, 85 kg, 1.78 m, office job, gym 4× a week. I want to reach 78 kg by June 1.</span></div>
  <div class="janela" style="margin-bottom:22px"><div class="grade">
    ${kv("Basal metabolism", n(plano.basal.kcal), "kcal · Mifflin-St Jeor")}
    ${kv("Daily burn", n(plano.gastoDoDiaKcal), "kcal · routine + gym, before digestion")}
    ${kv("Daily target", n(plano.metaDiariaKcal), `kcal to eat · ${n(plano.deficitDiarioKcal)} kcal/day deficit, digestion included`)}
    ${kv("Pace", `${plano.plano.kgPorSemana} kg`, `per week · <span class="verde">● green</span>`)}
  </div></div>
  <div class="faixa">
    <div class="janela">${kv("Protein", `${plano.macros.proteinaG} g`, "2.2 g/kg with strength training (ISSN)")}</div>
    <div class="janela">${kv("Fat", `${plano.macros.gorduraG} g`, "30% of energy (WHO)")}</div>
    <div class="janela">${kv("Carbs", `${plano.macros.carboidratoG} g`, "the rest of the target")}</div>
    <div class="janela">${kv("Water", `${(plano.aguaMl / 1000).toFixed(1)} L`, "per day (EFSA minimum)")}</div>
  </div>`,
}));

// 3. Cardápio
const refeicoes = card.cardapio.refeicoes;
const escolha = [0, 0, 0, 1];
const blocoRef = (r, i) => {
  const o = r.opcoes[escolha[i]];
  const itens = o.itens.map((x) => {
    const q = x.medida ? `${x.medida.quantidade} ${x.medida.quantidade > 1 ? x.medida.plural : x.medida.singular} <i>· ${Math.round(x.gramas)} g</i>` : `${Math.round(x.gramas)} g`;
    return `<li><span>${x.nome} <i>(${EN[x.nome] ?? ""})</i></span><b>${q}</b></li>`;
  }).join("");
  return `<div class="janela ref"><div class="cab"><span class="px">${REF[r.nome] ?? r.nome}</span><span>${n(o.kcal)} kcal</span></div><ul>${itens}</ul></div>`;
};
writeFileSync(`${D}/3-cardapio.html`, pagina({
  tag: "day menu",
  css: `.refs{display:grid;grid-template-columns:1fr 1fr;gap:20px}
  .ref{padding:22px 26px}.cab{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;font-size:20px}
  .cab .px{font-size:16px;color:#ffd34d}
  ul{list-style:none;display:grid;gap:9px}li{display:flex;justify-content:space-between;gap:16px;font-size:19px}
  li i{color:#b3bde9;font-style:normal}li b{font-weight:600;white-space:nowrap}`,
  html: `<div class="pergunta"><span class="quem">You</span><span class="txt">Build my day menu, 4 meals. I eat everything.</span></div>
  <div class="refs">${refeicoes.map(blocoRef).join("")}</div>`,
}));

// 4. Segurança
writeFileSync(`${D}/4-seguranca.html`, pagina({
  tag: "safety first",
  css: `.duas{display:grid;grid-template-columns:1fr 1fr;gap:24px}
  h2{font-size:28px;margin-bottom:16px}.t{font-size:21px;line-height:1.5;color:#dfe4ff}
  .alt{margin-top:22px;display:grid;gap:12px}.alt div{display:flex;justify-content:space-between;font-size:21px;border-top:1px solid #3d4c9e;padding-top:12px}
  .alt b{font-family:'Press Start 2P',monospace;font-size:18px;color:#ffd34d}`,
  html: `<div class="pergunta"><span class="quem">You</span><span class="txt">Same plan, but I want to lose 15 kg by January 15.</span></div>
  <div class="duas">
    <div class="janela"><h2><span class="vermelho">● Red:</span> goal refused</h2>
      <p class="t">Too fast and below the safe calorie floor. lockin never proposes a red goal and offers the safe version instead:</p>
      <div class="alt"><div><span>Safe daily target</span><b>${n(verm.metaComLimiteSeguroKcal)} kcal</b></div>
      <div><span>Earliest safe date</span><b>${data(verm.dataPossivelMaisCedo)}</b></div></div></div>
    <div class="janela"><h2>Screening comes first</h2>
      <p class="t">Before any number, the agent asks about age, pregnancy or breastfeeding, eating disorders and health conditions.</p>
      <p class="t" style="margin-top:16px">Under 18 or any “yes”: <b>no calorie plan at all</b>, only a kind pointer to a health professional.</p>
      <p class="t" style="margin-top:16px">Target weight below BMI 18.5 is also refused.</p></div>
  </div>`,
}));

// 5. Treino
const tr = treino.treinos[0];
const dias = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
writeFileSync(`${D}/5-treino.html`, pagina({
  tag: "workout plan",
  css: `table{width:100%;border-collapse:collapse;font-size:21px}th{text-align:left;color:#b3bde9;font-weight:600;padding:0 0 12px}
  td{padding:11px 0;border-top:1px solid #3d4c9e}td i{color:#b3bde9;font-style:normal;font-size:17px}
  .cab{display:flex;justify-content:space-between;margin-bottom:18px;font-size:21px}.cab .px{color:#ffd34d;font-size:17px}`,
  html: `<div class="pergunta"><span class="quem">You</span><span class="txt">Beginner, gym 3× a week, 60 minutes.</span></div>
  <div class="janela"><div class="cab"><span class="px">${treino.divisao.nome === "Corpo inteiro" ? "Full body" : treino.divisao.nome}</span>
  <span>${tr.diasDaSemana.map((d) => dias[d]).join(" · ")} · 48 h between sessions (ACSM)</span></div>
  <table><tr><th>Exercise</th><th>Sets × reps</th><th>Rest</th></tr>
  ${tr.exercicios.map((e) => `<tr><td>${EX[e.nome] ?? e.nome} <i>· ${e.nome}</i></td><td>${e.series} × ${e.repeticoes.replace(" a ", "–")}</td><td>${e.descanso.replace(" a ", "–")}</td></tr>`).join("")}
  </table></div>`,
}));
console.log("ok");
