/**
 * Abre o lockin: liga o servidor local e abre o navegador.
 * Uso: `npm start` (ou o atalho "Lock IN" na área de trabalho).
 * Opções: `--sem-navegador` não abre o navegador; LOCKIN_PORTA troca a porta (padrão 4321);
 * LOCKIN_BANCO usa outro arquivo de banco (útil para testar sem mexer nos dados reais).
 * LOCKIN_DATA (AAAA-MM-DD) fixa o dia de hoje, só junto com LOCKIN_BANCO: serve para testar a virada da semana.
 */
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { abrirBanco, CAMINHO_PADRAO } from "../db/conexao";
import { usuarioPrincipal } from "../db/usuarios";
import { carregarBasePof, juntarBases } from "../servicos/pof";
import { carregarBaseTaco } from "../servicos/taco";
import { criarServidor } from "./app";

const PORTA = Number(process.env.LOCKIN_PORTA ?? 4321);
const ENDERECO = `http://localhost:${PORTA}`;
const abrirNavegador = !process.argv.includes("--sem-navegador");

function abrirNoNavegador(url: string): void {
  if (!abrirNavegador) return;
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args as string[], { detached: true, stdio: "ignore" }).unref();
}

/** Se a porta já está ocupada, confere se é o próprio lockin já aberto. */
async function jaEstaAberto(): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${PORTA}/api/estado`);
    const corpo = (await r.json()) as { etapaCadastro?: unknown };
    return r.ok && typeof corpo.etapaCadastro === "string";
  } catch {
    return false;
  }
}

const CAMINHO_BANCO = process.env.LOCKIN_BANCO ?? CAMINHO_PADRAO;
const db = abrirBanco(CAMINHO_BANCO);
const usuarioId = usuarioPrincipal(db);
// TACO + pratos prontos do IBGE numa só lista (decisão 80).
const taco = juntarBases(carregarBaseTaco(), carregarBasePof());
// Fotos ao lado do banco (dados/fotos). No banco de teste em memória, numa pasta temporária.
const pastaFotos = CAMINHO_BANCO === ":memory:" ? mkdtempSync(join(tmpdir(), "lockin-fotos-")) : join(dirname(CAMINHO_BANCO), "fotos");
// Data fixa só para testes (nunca no banco real): meio-dia em Brasília do dia informado.
const dataFixa = process.env.LOCKIN_BANCO && /^\d{4}-\d{2}-\d{2}$/.test(process.env.LOCKIN_DATA ?? "") ? process.env.LOCKIN_DATA : null;
const pastaCopias = CAMINHO_BANCO === ":memory:" ? null : dirname(CAMINHO_BANCO);
const servidor = criarServidor({ db, usuarioId, taco, pastaFotos, pastaCopias, ...(dataFixa ? { agora: () => new Date(`${dataFixa}T15:00:00Z`) } : {}) });

servidor.on("error", async (e: NodeJS.ErrnoException) => {
  if (e.code === "EADDRINUSE" && (await jaEstaAberto())) {
    console.log("O lockin já estava aberto. Abrindo o navegador nele.");
    abrirNoNavegador(ENDERECO);
    db.close();
    process.exit(0);
  }
  console.error(e.code === "EADDRINUSE" ? `A porta ${PORTA} está sendo usada por outro programa.` : e);
  db.close();
  process.exit(1);
});

servidor.listen(PORTA, "127.0.0.1", () => {
  console.log("");
  console.log("  lockin está aberto em " + ENDERECO);
  console.log("  Dados salvos em " + CAMINHO_BANCO);
  console.log(taco ? `  Tabela TACO: ${taco.alimentos.length} alimentos` : "  Tabela TACO não instalada (rode: npm run taco)");
  console.log("");
  console.log("  Deixe esta janela aberta (pode minimizar).");
  console.log("  Para sair do app, feche esta janela.");
  console.log("");
  abrirNoNavegador(ENDERECO);
});

function encerrar(): void {
  servidor.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);
