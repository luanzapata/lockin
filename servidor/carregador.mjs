/**
 * Permite ao Node.js rodar o código TypeScript do projeto sem pacotes extras.
 * O Node 26 já entende TypeScript sozinho; este arquivo só cobre duas diferenças de estilo:
 * - imports sem extensão ("../engine/datas") passam a achar o arquivo ".ts";
 * - imports de JSON sem atributo ("../config/parametros.json") passam a funcionar.
 */
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(especificador, contexto, proximo) {
    const relativo = especificador.startsWith("./") || especificador.startsWith("../");
    const temExtensao = /\.[cm]?[jt]s$|\.json$/.test(especificador);
    if (relativo && !temExtensao && contexto.parentURL) {
      const comTs = new URL(especificador + ".ts", contexto.parentURL);
      if (existsSync(fileURLToPath(comTs))) return { url: comTs.href, shortCircuit: true };
    }
    return proximo(especificador, contexto);
  },
  load(url, contexto, proximo) {
    if (url.startsWith("file:") && url.endsWith(".json")) {
      const texto = readFileSync(fileURLToPath(url), "utf8");
      return { format: "module", source: `export default ${texto};`, shortCircuit: true };
    }
    return proximo(url, contexto);
  },
});
