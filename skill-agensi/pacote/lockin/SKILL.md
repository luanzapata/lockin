---
name: lockin
description: Calorie and workout planner with a deterministic engine (no AI math). Computes basal metabolic rate (Mifflin-St Jeor or Katch-McArdle), daily energy expenditure from a 24-hour routine (Compendium of Physical Activities 2024), a daily calorie target to lose, maintain or gain weight, a safety traffic light, protein/fat/carb targets and water, and builds a gym or home workout plan by ACSM rules. Use when the user asks how many calories to eat, wants a diet target to lose or gain weight by a date or pace, asks for their TDEE or BMR, or wants a beginner-to-advanced workout split. A mandatory health screening runs first and unsafe goals are refused.
license: Proprietary, use only. See LICENSE.md.
---

# lockin: calorie target and workout plan

All numbers come from `scripts/lockin.mjs`. **Never compute, estimate or adjust calories, macros, dates or workouts yourself**: run the script and report what it returns. If the script returns an error, fix the input and run it again; do not fill the gap with your own numbers.

Requires Node.js 20 or newer. No network access, no API keys, no data leaves the machine.

## Commands

```
node scripts/lockin.mjs opcoes            # valid codes for routine, activities and workouts
node scripts/lockin.mjs plano '<json>'    # calorie plan (JSON can also come on stdin)
node scripts/lockin.mjs treino '<json>'   # workout plan
```

Paths are relative to this skill's folder. Field names and messages are in Portuguese (the app is Brazilian); translate them for the user in your answer.

## Step 1: always ask the screening questions first

Before any plan, ask the user these, plainly and without judgment:

1. Age.
2. Are you pregnant or breastfeeding?
3. Do you have, or have you had, an eating disorder?
4. Do you have a health condition that needs medical follow-up for diet or exercise (for example diabetes on medication, heart or kidney disease)?

Pass the answers in `triagem` (booleans) and `idade`. **Never assume or fill these answers for the user.** If the script returns `"liberado": false`, do not give any calorie number, estimate or diet advice: explain kindly that the tool does not make plans in this case and that a health professional is the right path.

## Step 2: collect the rest

Run `opcoes` to see the valid codes, then ask:

- `sexo`: `"masculino"` or `"feminino"` (exactly these words; translate from the user's answer).
- `pesoKg`, `alturaCm`.
- Optional `gordura`: `{ "percentual": 22, "metodo": "<one of metodosGorduraConfiaveis>" }` only if measured by one of those methods.
- `rotina`: `sonoHoras`, `trabalho` (code from `rotina.trabalhos`, or `null`), `trabalhoHoras`, `deslocamento` (code from `rotina.deslocamentos`, or `null`), `deslocamentoMinutos` (round trip), `tarefasMinutos` (housework).
- `treinos` (optional): `[{ "codigo": "<activity code>", "minutos": 60, "vezesPorSemana": 4 }]`. Gym strength training is `02054`.
- `objetivo`: `"emagrecer"` (lose), `"manter"` (maintain / recomposition) or `"ganhar"` (gain).
  - lose: `pesoAlvoKg` and either `dataAlvo` (`"AAAA-MM-DD"`) or `ritmo` (`{ "unidade": "kg" | "percentual", "valor": 0.5 }` per week).
  - gain: `pesoAlvoKg` and `ritmoGanho` (`"devagar"` or `"rapido"`).

Example:

```json
{
  "sexo": "masculino", "idade": 30, "pesoKg": 85, "alturaCm": 178,
  "triagem": { "gravidezOuAmamentacao": false, "historicoTranstornoAlimentar": false, "condicaoQueExigeAcompanhamento": false },
  "rotina": { "sonoHoras": 8, "trabalho": "11582", "trabalhoHoras": 8, "deslocamento": "16015", "deslocamentoMinutos": 60, "tarefasMinutos": 30 },
  "treinos": [{ "codigo": "02054", "minutos": 60, "vezesPorSemana": 4 }],
  "objetivo": "emagrecer", "pesoAlvoKg": 78, "dataAlvo": "2027-06-01"
}
```

## Step 3: report the result

- `metaDiariaKcal` is the daily calorie target; `gastoDoDiaKcal` the estimated daily expenditure; `basal.kcal` the BMR.
- `plano.semaforo`: `verde` (safe pace), `amarelo` (aggressive but allowed). Mention yellow plainly.
- `"bloqueado": true`: the goal is unsafe (too fast, below the calorie floor, target BMI under 18.5, or gain target in obesity range). **Do not offer the original goal or a workaround.** Present what the script returned instead, such as `dataPossivelMaisCedo` and `metaComLimiteSeguroKcal`, or `pesoMinimoKg`.
- `macros` (grams per day) and `aguaMl` (ml per day).
- Always end with the `aviso` text, translated.

## Workout plan

```json
{ "diasDisponiveis": [0, 1, 2, 3, 4], "diasPorSemana": 3, "minutos": 60, "local": "academia", "nivel": "iniciante", "divisao": "auto" }
```

Days are 0 = Monday … 6 = Sunday. `local`, `nivel`, `divisao` and the optional `foco` come from `opcoes`. Show each workout with its days, exercises, sets, reps and rest, and the `alternativas` for swapping an exercise.

## Tone

Neutral. No scolding, no exaggerated praise, never suggest exercising more in order to eat more, and no medical advice.
