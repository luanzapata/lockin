/**
 * O lockin dentro do celular (decisão 106). Abre o banco guardado no próprio aparelho, carrega as tabelas de
 * alimentos e executa as mesmas operações do servidor do PC (servidor/rotas.ts), sem servidor nenhum.
 * Depois de cada operação que muda algo, o banco é salvo no aparelho (IndexedDB). Nada sai do celular.
 */
import initSqlJs from "sql.js";
import { abrirBanco, agoraIso } from "../db/conexao";
import { MIGRACOES } from "../db/migracoes";
import { usuarioPrincipal } from "../db/usuarios";
import { validarData } from "../engine/datas";
import { ErroMotor } from "../engine/erros";
import { LIMITE_BYTES, listarFotos, PREFIXO, type Foto } from "../servicos/fotos";
import { juntarBases, selecionarPof } from "../servicos/pof";
import { type BaseTaco, comNomesClaros } from "../servicos/taco";
import { type ArmazemFotos, executarRota, type OpcoesApp } from "../servidor/rotas";
import { DatabaseSync, definirSqlJs } from "./sqlite";

// ---------- Guardar no aparelho (IndexedDB) ----------

const NOME_IDB = "lockin";
const DADOS = "dados";
const FOTOS = "fotos";

function abrirIdb(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(NOME_IDB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(DADOS);
      r.result.createObjectStore(FOTOS);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}

function idb<T>(loja: string, modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return abrirIdb().then((banco) => new Promise<T>((ok, erro) => {
    const t = banco.transaction(loja, modo);
    const pedido = fn(t.objectStore(loja));
    t.oncomplete = () => {
      ok(pedido.result as T);
      banco.close();
    };
    // `onabort` também vem depois de um erro e quando falta espaço no aparelho.
    t.onabort = () => {
      erro(t.error ?? new Error("Gravação interrompida."));
      banco.close();
    };
  }));
}

// ---------- Fotos no aparelho ----------

function fotosNoAparelho(db: DatabaseSync, usuarioId: number): ArmazemFotos {
  const invalido = (m: string): never => {
    throw new ErroMotor("ENTRADA_INVALIDA", m);
  };
  const remover = (id: unknown) => {
    if (typeof id !== "number" || !Number.isInteger(id)) invalido("Foto inválida.");
    db.prepare("DELETE FROM foto WHERE id = ? AND usuario_id = ?").run(id as number, usuarioId);
    void idb(FOTOS, "readwrite", (s) => s.delete(id as number));
  };
  return {
    // As mesmas conferências do PC (servicos/fotos.ts): só JPEG e dentro do limite.
    salvar(tipo, dataUrl, hoje): Foto {
      if (tipo !== "atual" && tipo !== "objetivo") invalido("Tipo de foto inválido.");
      validarData(hoje);
      if (typeof dataUrl !== "string" || !dataUrl.startsWith(PREFIXO)) invalido("Envie a foto em JPEG.");
      const bin = atob((dataUrl as string).slice(PREFIXO.length));
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) invalido("O arquivo não é uma foto JPEG.");
      if (bytes.length > LIMITE_BYTES) invalido("A foto ficou grande demais. Tente outra foto.");
      if (tipo === "objetivo") for (const f of listarFotos(db as never, usuarioId).filter((x) => x.tipo === "objetivo")) remover(f.id);
      const id = db
        .prepare("INSERT INTO foto (usuario_id, tipo, data, arquivo, criado_em) VALUES (?, ?, ?, ?, ?)")
        .run(usuarioId, tipo as string, hoje, `celular:${String(tipo)}-${hoje}-${Date.now()}`, agoraIso()).lastInsertRowid;
      void idb(FOTOS, "readwrite", (s) => s.put(new Blob([bytes], { type: "image/jpeg" }), id));
      return { id, tipo: tipo as Foto["tipo"], data: hoje };
    },
    remover,
  };
}

// ---------- Tabelas de alimentos (TACO e IBGE), que vão junto com o app ----------

async function carregarJson(caminho: string): Promise<BaseTaco | null> {
  try {
    const r = await fetch(caminho);
    return r.ok ? ((await r.json()) as BaseTaco) : null;
  } catch {
    return null;
  }
}

async function carregarAlimentos(): Promise<BaseTaco | null> {
  const [taco, pof] = await Promise.all([carregarJson("dados/taco.json"), carregarJson("dados/pof.json")]);
  // As mesmas preparações do PC (carregarBaseTaco e carregarBasePof), sem ler arquivos.
  return juntarBases(
    taco ? { ...taco, alimentos: comNomesClaros(taco.alimentos) } : null,
    pof ? { ...pof, alimentos: selecionarPof(pof.alimentos) } : null,
  );
}

// ---------- O motor do celular ----------

export interface MotorCelular {
  celular: true;
  chamar(caminho: string, opcoes?: { body?: unknown }): Promise<unknown>;
  /** Bytes do banco, para "Exportar meus dados". */
  exportar(): Promise<Uint8Array>;
  /** Troca os dados pelos de um arquivo exportado (confere antes). Depois, a tela recarrega a página. */
  importar(bytes: Uint8Array): Promise<void>;
}

/**
 * Decisão 130: só uma cópia do app (aba ou ícone instalado) mexe no banco por vez. Sem Web Locks (navegador antigo),
 * as operações desta cópia ainda seguem uma de cada vez.
 */
let vez: Promise<unknown> = Promise.resolve();
function naVez<T>(fn: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request("lockin-banco", fn) as Promise<T>;
  const r = vez.then(fn);
  vez = r.catch(() => {});
  return r;
}

async function iniciar(): Promise<MotorCelular> {
  const [SQL, taco] = await Promise.all([initSqlJs({ locateFile: (arquivo: string) => arquivo }), carregarAlimentos()]);
  // Pede ao navegador para não apagar os dados do app sozinho (quando ele permite).
  void navigator.storage?.persist?.();

  let db!: DatabaseSync;
  let o!: OpcoesApp;
  /** Marca da última gravação que esta cópia conhece: muda a cada gravação, de qualquer cópia do app. */
  let revisao: string | undefined;
  /** Há mudanças na memória que ainda não foram gravadas (uma gravação falhou). */
  let porGravar = false;
  let importado = false;

  const gravar = async (bytes: Uint8Array) => {
    const nova = crypto.randomUUID();
    // As duas chaves na mesma transação: ou as duas são gravadas, ou nenhuma.
    await idb(DADOS, "readwrite", (s) => {
      s.put(bytes, "banco");
      return s.put(nova, "revisao");
    });
    revisao = nova;
  };
  const salvar = async () => {
    porGravar = true;
    try {
      await gravar(db.exportar());
      porGravar = false;
    } catch (e) {
      console.error(e);
      throw new Error("Não deu para salvar no aparelho. Libere espaço sem fechar o app: o que você marcou é salvo na próxima ação.");
    }
  };
  const carregar = async () => {
    revisao = await idb<string | undefined>(DADOS, "readonly", (s) => s.get("revisao"));
    const salvo = await idb<Uint8Array | undefined>(DADOS, "readonly", (s) => s.get("banco"));
    db?.close();
    definirSqlJs(SQL, salvo ?? null);
    // O caminho ":memory:" só evita criar pastas: o conteúdo vem dos bytes salvos no aparelho.
    db = abrirBanco(":memory:") as unknown as DatabaseSync;
    const usuarioId = usuarioPrincipal(db as never);
    o = {
      db: db as never,
      usuarioId,
      taco,
      fotos: fotosNoAparelho(db, usuarioId),
      pastaCopias: null,
      aposZerar: () => void idb(FOTOS, "readwrite", (s) => s.clear()),
    };
    porGravar = false;
    if (!salvo) await salvar();
  };
  /** Outra cópia do app gravou: abre os dados dela antes de continuar, para não gravar por cima. */
  const atualizar = async () => {
    if ((await idb<string | undefined>(DADOS, "readonly", (s) => s.get("revisao"))) !== revisao) await carregar();
  };
  const mudancas = () => Number(db.prepare("SELECT total_changes() AS n").get()!.n);
  await naVez(carregar);

  return {
    celular: true,
    chamar: (caminho, opcoes = {}) => naVez(async () => {
      // Depois de importar, esta página só espera recarregar: não pode gravar os dados antigos por cima.
      if (importado) throw new Error("Os dados foram importados. Abra o app de novo.");
      await atualizar();
      const metodo = opcoes.body === undefined ? "GET" : "POST";
      const url = new URL(`/api/${caminho}`, "https://lockin.app");
      // Ida e volta em JSON, como no servidor: as telas recebem exatamente o mesmo formato.
      const corpo = opcoes.body === undefined ? {} : (JSON.parse(JSON.stringify(opcoes.body)) as Record<string, unknown>);
      const antes = mudancas();
      let r: { status: number; corpo: unknown };
      try {
        r = executarRota(o, metodo, url, corpo);
      } catch (e) {
        console.error(e);
        throw new Error("Algo deu errado no app.");
      }
      // Até um GET pode gravar (o painel fecha os dias que passaram): salva sempre que algo mudou, e tenta de novo o
      // que uma gravação anterior não conseguiu guardar.
      if (porGravar || mudancas() !== antes) await salvar();
      const resposta = JSON.parse(JSON.stringify(r.corpo ?? {})) as { erro?: string; codigo?: string; detalhes?: unknown };
      if (r.status !== 200) {
        const e = new Error(resposta.erro ?? "Algo deu errado.") as Error & { codigo?: string; detalhes?: unknown };
        e.codigo = resposta.codigo;
        e.detalhes = resposta.detalhes ?? {};
        throw e;
      }
      return resposta;
    }),
    exportar: () => naVez(async () => {
      await atualizar();
      return db.exportar();
    }),
    importar: (bytes) => naVez(async () => {
      // Confere se é um banco do lockin antes de trocar: abre à parte e olha a versão e a tabela de pessoas.
      let ok = false;
      try {
        const teste = new SQL.Database(bytes);
        const versao = Number(teste.exec("PRAGMA user_version")[0]?.values[0]?.[0] ?? 0);
        const temUsuario = teste.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'usuario'").length > 0;
        teste.close();
        ok = temUsuario && versao >= 1 && versao <= MIGRACOES.length;
      } catch {
        ok = false;
      }
      if (!ok) throw new Error("Este arquivo não é um backup do lockin (ou é de uma versão mais nova do app).");
      await gravar(bytes);
      importado = true;
    }),
  };
}

// As telas (web/ui.js) esperam por isto antes da primeira operação.
(globalThis as unknown as { lockinPronto: Promise<MotorCelular> }).lockinPronto = iniciar();
