// Módulo virtual que o montar.mjs cria a partir de dados/taco.json e dados/pof.json (as tabelas ficam fora do git).
declare module "lockin:alimentos" {
  export const taco: import("../../servicos/taco").BaseTaco;
  export const pof: import("../../servicos/taco").BaseTaco | null;
}
