/** Usuário, perfil, preferências e triagem (SPEC 3.1, 3.6, 3.7). */
import type { Sexo } from "../engine/config";
import { validarData } from "../engine/datas";
import { type Banco, agoraIso, deBool, paraBool } from "./conexao";

export type EtapaCadastro = "corpo" | "triagem" | "meta" | "rotina" | "treinos" | "alimentacao" | "preferencias" | "revisao" | "concluido";

/** Ordem das etapas do cadastro (SPEC 3 e decisão 32). */
export const ETAPAS_CADASTRO: readonly EtapaCadastro[] = ["corpo", "triagem", "meta", "rotina", "treinos", "alimentacao", "preferencias", "revisao", "concluido"];

export interface Triagem {
  gravidezOuAmamentacao: boolean;
  historicoTranstornoAlimentar: boolean;
  condicaoQueExigeAcompanhamento: boolean;
  respondidaEm: string;
}

export interface Perfil {
  sexo: Sexo | null;
  nascimento: string | null;
  alturaCm: number | null;
  gordura: { percentual: number; metodo: string } | null;
  unidade: "kg" | "lb";
  fuso: string;
  idioma: string;
  triagem: Triagem | null;
  etapaCadastro: EtapaCadastro;
}

export function criarUsuario(db: Banco): number {
  const agora = agoraIso();
  const r = db.prepare("INSERT INTO usuario (criado_em) VALUES (?)").run(agora);
  const id = Number(r.lastInsertRowid);
  db.prepare("INSERT INTO perfil (usuario_id, atualizado_em) VALUES (?, ?)").run(id, agora);
  return id;
}

/** v1 é de uso pessoal: devolve o único usuário, criando-o na primeira vez. */
export function usuarioPrincipal(db: Banco): number {
  const r = db.prepare("SELECT id FROM usuario ORDER BY id LIMIT 1").get() as { id: number } | undefined;
  return r ? r.id : criarUsuario(db);
}

interface LinhaPerfil {
  sexo: Sexo | null;
  nascimento: string | null;
  altura_cm: number | null;
  gordura_percentual: number | null;
  gordura_metodo: string | null;
  unidade: "kg" | "lb";
  fuso: string;
  idioma: string;
  triagem_gravidez_amamentacao: number | null;
  triagem_transtorno_alimentar: number | null;
  triagem_condicao_saude: number | null;
  triagem_respondida_em: string | null;
  etapa_cadastro: EtapaCadastro;
}

export function obterPerfil(db: Banco, usuarioId: number): Perfil {
  const l = db.prepare("SELECT * FROM perfil WHERE usuario_id = ?").get(usuarioId) as LinhaPerfil | undefined;
  if (!l) throw new Error(`Usuário ${usuarioId} não existe.`);
  return {
    sexo: l.sexo,
    nascimento: l.nascimento,
    alturaCm: l.altura_cm,
    gordura: l.gordura_percentual !== null && l.gordura_metodo !== null ? { percentual: l.gordura_percentual, metodo: l.gordura_metodo } : null,
    unidade: l.unidade,
    fuso: l.fuso,
    idioma: l.idioma,
    triagem: l.triagem_respondida_em
      ? {
          gravidezOuAmamentacao: paraBool(l.triagem_gravidez_amamentacao),
          historicoTranstornoAlimentar: paraBool(l.triagem_transtorno_alimentar),
          condicaoQueExigeAcompanhamento: paraBool(l.triagem_condicao_saude),
          respondidaEm: l.triagem_respondida_em,
        }
      : null,
    etapaCadastro: l.etapa_cadastro,
  };
}

export function salvarDadosCorpo(
  db: Banco,
  usuarioId: number,
  d: { sexo: Sexo; nascimento: string; alturaCm: number; gordura?: { percentual: number; metodo: string } | null },
): void {
  validarData(d.nascimento);
  db.prepare(
    `UPDATE perfil SET sexo = ?, nascimento = ?, altura_cm = ?, gordura_percentual = ?, gordura_metodo = ?, atualizado_em = ?
     WHERE usuario_id = ?`,
  ).run(d.sexo, d.nascimento, d.alturaCm, d.gordura?.percentual ?? null, d.gordura?.metodo ?? null, agoraIso(), usuarioId);
}

export function salvarPreferencias(db: Banco, usuarioId: number, p: { unidade: "kg" | "lb"; fuso: string; idioma: string }): void {
  db.prepare("UPDATE perfil SET unidade = ?, fuso = ?, idioma = ?, atualizado_em = ? WHERE usuario_id = ?").run(
    p.unidade, p.fuso, p.idioma, agoraIso(), usuarioId,
  );
}

export function salvarTriagem(db: Banco, usuarioId: number, t: Omit<Triagem, "respondidaEm">): void {
  const agora = agoraIso();
  db.prepare(
    `UPDATE perfil SET triagem_gravidez_amamentacao = ?, triagem_transtorno_alimentar = ?, triagem_condicao_saude = ?,
     triagem_respondida_em = ?, atualizado_em = ? WHERE usuario_id = ?`,
  ).run(deBool(t.gravidezOuAmamentacao), deBool(t.historicoTranstornoAlimentar), deBool(t.condicaoQueExigeAcompanhamento), agora, agora, usuarioId);
}

/** SPEC 3: cadastro em etapas com progresso salvo. */
export function salvarEtapaCadastro(db: Banco, usuarioId: number, etapa: EtapaCadastro): void {
  db.prepare("UPDATE perfil SET etapa_cadastro = ?, atualizado_em = ? WHERE usuario_id = ?").run(etapa, agoraIso(), usuarioId);
}
