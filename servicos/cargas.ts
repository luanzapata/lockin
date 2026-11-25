/**
 * Registro de cargas do treino (decisão 76): em cada treino, quantas repetições e com quanto peso em cada série
 * de cada exercício da ficha. Serve só para acompanhar a força; não muda as calorias (o gasto vem do MET).
 */
import { validarData } from "../engine/datas";
import { ErroMotor } from "../engine/erros";
import { progressaoDoExercicio, type SerieRegistrada } from "../engine/progressao";
import { type Banco, transacao } from "../db/conexao";
import { fichasDosTreinos, listarTreinosPlanejados } from "../db/rotina";

function invalido(mensagem: string, detalhes: Record<string, unknown> = {}): never {
  throw new ErroMotor("ENTRADA_INVALIDA", mensagem, detalhes);
}

/** Salva o treino de um dia (substitui o que já havia sido registrado para esse treino nesse dia). */
export function registrarCargas(db: Banco, usuarioId: number, e: Record<string, unknown>, hoje: string) {
  const data = typeof e.data === "string" ? validarData(e.data) : hoje;
  if (data > hoje) invalido("Não dá para registrar um treino de um dia que ainda não chegou.");
  const treinoId = e.treinoId;
  if (typeof treinoId !== "number" || !listarTreinosPlanejados(db, usuarioId).some((t) => t.id === treinoId)) invalido("Treino inválido.", { treinoId });
  if (!Array.isArray(e.exercicios)) invalido("Exercícios inválidos.");
  const linhas: { exercicio: string; serie: number; repeticoes: number; pesoKg: number | null }[] = [];
  for (const x of e.exercicios as Record<string, unknown>[]) {
    const nome = typeof x?.nome === "string" ? x.nome.trim().slice(0, 80) : "";
    if (!nome) invalido("Exercício sem nome.");
    if (!Array.isArray(x.series)) invalido(`Séries inválidas em "${nome}".`);
    (x.series as Record<string, unknown>[]).forEach((s, i) => {
      const reps = s?.repeticoes;
      const peso = s?.pesoKg;
      if (reps === null || reps === undefined || reps === "") return; // série não feita
      if (typeof reps !== "number" || !Number.isInteger(reps) || reps < 0 || reps > 200) invalido(`Repetições inválidas em "${nome}".`);
      if (peso !== null && peso !== undefined && (typeof peso !== "number" || !Number.isFinite(peso) || peso < 0 || peso > 1000)) invalido(`Peso inválido em "${nome}".`);
      linhas.push({ exercicio: nome, serie: i + 1, repeticoes: reps as number, pesoKg: (peso as number | null | undefined) ?? null });
    });
  }
  transacao(db, () => {
    db.prepare("DELETE FROM serie_registrada WHERE usuario_id = ? AND data = ? AND treino_id = ?").run(usuarioId, data, treinoId);
    const ins = db.prepare("INSERT INTO serie_registrada (usuario_id, data, treino_id, exercicio, serie, repeticoes, peso_kg) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const l of linhas) ins.run(usuarioId, data, treinoId, l.exercicio, l.serie, l.repeticoes, l.pesoKg);
  });
  return cargasDoTreino(db, usuarioId, treinoId as number, data);
}

function seriesDoExercicio(db: Banco, usuarioId: number, exercicio: string): SerieRegistrada[] {
  return (
    db.prepare("SELECT data, serie, repeticoes, peso_kg FROM serie_registrada WHERE usuario_id = ? AND exercicio = ? ORDER BY data, serie")
      .all(usuarioId, exercicio) as { data: string; serie: number; repeticoes: number; peso_kg: number | null }[]
  ).map((l) => ({ data: l.data, serie: l.serie, repeticoes: l.repeticoes, pesoKg: l.peso_kg }));
}

/**
 * O que a tela de registro precisa para um treino: os exercícios da ficha, as séries já registradas no dia,
 * a última sessão (para preencher) e a progressão de cada exercício.
 */
export function cargasDoTreino(db: Banco, usuarioId: number, treinoId: number, data: string) {
  const ficha = fichasDosTreinos(db, usuarioId)[treinoId];
  if (!ficha) invalido("Esse treino não tem ficha de exercícios.", { treinoId });
  return {
    treinoId,
    data,
    exercicios: ficha!.map((x) => {
      const todas = seriesDoExercicio(db, usuarioId, x.nome);
      const doDia = todas.filter((s) => s.data === data);
      const antes = todas.filter((s) => s.data < data);
      const ultimaData = antes.at(-1)?.data ?? null;
      const p = progressaoDoExercicio(todas);
      return {
        nome: x.nome,
        seriesPlanejadas: x.series,
        repeticoes: x.repeticoes,
        doDia: doDia.map((s) => ({ serie: s.serie, repeticoes: s.repeticoes, pesoKg: s.pesoKg })),
        ultimaVez: ultimaData ? { data: ultimaData, series: antes.filter((s) => s.data === ultimaData).map((s) => ({ repeticoes: s.repeticoes, pesoKg: s.pesoKg })) } : null,
        melhorPesoKg: p.melhorPesoKg,
        tendencia: p.tendencia,
        sessoes: p.sessoes.slice(-12),
      };
    }),
  };
}
