/**
 * Apoio aos testes: um usuário com cadastro completo, começando numa segunda-feira.
 * Homem, 178 cm, 90 kg, meta 80 kg em 01/06/2027; dias úteis todos os dias; musculação 60 min seg/qua/sex;
 * plano alimentar de 2.000 kcal (café 500 + almoço 1.500).
 */
import type { Data } from "../engine/datas";
import { obterPlanoAlimentar } from "../db/alimentacao";
import type { Banco } from "../db/conexao";
import { listarTreinosPlanejados } from "../db/rotina";
import { usuarioPrincipal } from "../db/usuarios";
import {
  adicionarTreinoDoCadastro, concluirCadastro, concluirEtapa, guardarRascunhoMeta, responderTriagem, salvarCorpo,
  salvarDiasDoCadastro, salvarPlanoDoDia, salvarPreferenciasDoCadastro, salvarRotinaDoCadastro,
} from "./fluxoCadastro";

export function cadastroCompleto(db: Banco, inicio: Data) {
  const u = usuarioPrincipal(db);
  salvarCorpo(db, u, { sexo: "masculino", nascimento: "1995-05-10", alturaCm: 178, pesoKg: 90 }, inicio);
  responderTriagem(db, u, { gravidezOuAmamentacao: false, historicoTranstornoAlimentar: false, condicaoQueExigeAcompanhamento: false }, inicio);
  guardarRascunhoMeta(db, u, { objetivo: "emagrecer" as const, pesoAlvoKg: 80, modo: "data", dataAlvo: "2027-06-01" }, inicio);
  salvarRotinaDoCadastro(db, u, "util", [
    { codigo: "07030", minutos: 480 }, { codigo: "11582", minutos: 480 }, { codigo: "07020", minutos: 300 },
    { codigo: "16015", minutos: 60 }, { codigo: "07040", minutos: 120 },
  ]);
  salvarDiasDoCadastro(db, u, Array(7).fill("util"));
  concluirEtapa(db, u, "rotina", inicio);
  adicionarTreinoDoCadastro(db, u, { codigo: "02054", minutos: 60, esforco: 6, diasDaSemana: [0, 2, 4] });
  concluirEtapa(db, u, "treinos", inicio);
  salvarPlanoDoDia(db, u, "util", [
    { nome: "Café da manhã", itens: [{ alimento: "Pão com ovo", quantidade: 1, unidade: "porção", kcal: 500 }] },
    { nome: "Almoço", itens: [{ alimento: "Prato feito", quantidade: 1, unidade: "prato", kcal: 1500 }] },
  ]);
  concluirEtapa(db, u, "alimentacao", inicio);
  salvarPreferenciasDoCadastro(db, u, { fuso: "America/Sao_Paulo" }, inicio);
  concluirCadastro(db, u, inicio);
  // A meta guarda a hora real em que foi salva; fixa no dia de início.
  db.prepare("UPDATE meta SET criada_em = ?").run(`${inicio}T15:00:00.000Z`);
  const [cafeId, almocoId] = obterPlanoAlimentar(db, u, "util").map((r) => r.id) as [number, number];
  return { u, cafeId, almocoId, treinoId: listarTreinosPlanejados(db, u)[0]!.id };
}
