/**
 * No celular não há disco nem pastas (decisão 106). Alguns módulos do app importam node:fs, node:path e node:url
 * para funções que o celular nunca usa (ler a TACO de arquivo, gravar fotos na pasta, criar a pasta do banco).
 * Na hora de empacotar, esses imports apontam para cá: o que é só texto funciona; o que mexeria em disco avisa.
 */
const semDisco = (): never => {
  throw new Error("No celular não há arquivos em disco.");
};

export const sep = "/";
export const join = (...partes: string[]): string => partes.filter(Boolean).join("/").replace(/\/+/g, "/");
export const resolve = join;
export const dirname = (p: string): string => p.replace(/\/[^/]*$/, "") || "/";
export const extname = (p: string): string => /\.[^./]*$/.exec(p)?.[0] ?? "";
export const fileURLToPath = (u: string | URL): string => String(u);
export const existsSync = (): boolean => false;
export const mkdirSync = (): void => {};
export const readFileSync = semDisco;
export const writeFileSync = semDisco;
export const rmSync = semDisco;
export const readFile = semDisco;
export default { sep, join, resolve, dirname, extname, fileURLToPath, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, readFile };
