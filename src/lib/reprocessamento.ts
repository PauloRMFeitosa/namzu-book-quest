// Reprocessamento do catálogo no Admin (docs/reprocessamento-catalogo.md).
// As regras das fontes são as mesmas da Edge Function reprocessar-catalogo.
import {
  CAMPO_DA_LACUNA,
  CAMPOS,
  CAMPOS_DA_FONTE,
  FAIXAS,
  FONTES,
  LACUNAS,
  lerFaixas,
  lerLacunas,
  ordenarFontes,
  validarPedido,
  type Campo,
  type Faixa,
  type Fonte,
  type Lacuna,
  type PedidoDeReprocessamento,
} from "../../supabase/functions/_shared/reprocessamentoCatalogo";

export { CAMPO_DA_LACUNA, CAMPOS, CAMPOS_DA_FONTE, FAIXAS, FONTES, LACUNAS, lerFaixas, lerLacunas, ordenarFontes, validarPedido };
export type { Campo, Faixa, Fonte, Lacuna, PedidoDeReprocessamento };

export const PEDIDO_VAZIO: PedidoDeReprocessamento = {
  lacunas: [],
  faixas: [],
  fontes: [...FONTES],
  pularRecentes: true,
};

export const ROTULO_DA_LACUNA: Record<Lacuna, string> = {
  sem_genero: "Sem gênero",
  sem_sinopse: "Sem sinopse",
  sem_capa: "Sem capa",
  sem_ano: "Sem ano de publicação",
  sem_paginas: "Sem número de páginas",
  sem_autor: "Sem autor",
  sem_isbn: "Sem ISBN",
  idioma_nao_conferido: "Idioma original não conferido",
};

/** O que explicar ao lado da falta, na página de criação. */
export const DETALHE_DA_LACUNA: Partial<Record<Lacuna, string>> = {
  sem_paginas: "Só para obras com ISBN: o número de páginas é da edição.",
  sem_autor: "Só para obras com ISBN: o autor vem da ficha daquela edição.",
  sem_isbn: "Só para obras com autor: busca no Google Books uma edição em português com o mesmo título e autor.",
  idioma_nao_conferido: "A Wikipedia confere se a obra é mesmo em português. Obra traduzida passa a mostrar o idioma original.",
};

export const ROTULO_DO_CAMPO: Record<Campo, string> = {
  generos: "Gênero",
  sinopse: "Sinopse",
  capa: "Capa",
  ano: "Ano",
  paginas: "Páginas",
  autores: "Autor",
  isbn: "ISBN",
  idioma: "Idioma original",
};

/** O nome do campo no meio de uma frase: "gênero", "ISBN". */
export const nomeDoCampo = (campo: Campo) => (campo === "isbn" ? "ISBN" : ROTULO_DO_CAMPO[campo].toLowerCase());

export const ROTULO_DA_FONTE: Record<Fonte, string> = {
  google_books: "Google Books",
  open_library: "Open Library",
  wikipedia: "Wikipedia",
};

export const ROTULO_DA_FAIXA: Record<Faixa, string> = {
  ruim: "Ruim (menos de 50)",
  regular: "Regular (50 a 69)",
  bom: "Bom (70 a 89)",
  excelente: "Excelente (90 ou mais)",
};

/** "Gênero, sinopse e capa": o que a fonte pode trazer, para explicar a escolha. */
export function oQueAFonteTraz(fonte: Fonte): string {
  const nomes = CAMPOS_DA_FONTE[fonte].map(nomeDoCampo);
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0];
}

/** Liga ou desliga um valor da lista, mantendo a ordem padrão. */
export function alternar<T extends string>(lista: string[], valor: T, ordem: T[]): T[] {
  const nova = lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
  return ordem.filter((v) => nova.includes(v));
}

export const mesmoPedido = (a: PedidoDeReprocessamento | null, b: PedidoDeReprocessamento) =>
  !!a &&
  a.pularRecentes === b.pularRecentes &&
  lerLacunas(a.lacunas).join() === lerLacunas(b.lacunas).join() &&
  lerFaixas(a.faixas).join() === lerFaixas(b.faixas).join() &&
  ordenarFontes(a.fontes).join() === ordenarFontes(b.fontes).join();

export interface AndamentoDaExecucao {
  status: "em_andamento" | "pausada" | "concluida" | "cancelada";
  motivo_pausa: "manual" | "cota_google" | null;
  total: number;
  pendentes: number;
  melhoraram: number;
  sem_mudanca: number;
  erros: number;
}

export const estaAberta = (e: Pick<AndamentoDaExecucao, "status">) => e.status === "em_andamento" || e.status === "pausada";

/** Quantas obras já passaram e o percentual, para a barra de andamento. */
export function progresso(e: AndamentoDaExecucao): { feitas: number; percentual: number } {
  const feitas = e.melhoraram + e.sem_mudanca + e.erros;
  const percentual = e.total > 0 ? Math.min(100, Math.round((feitas / e.total) * 100)) : 0;
  return { feitas, percentual };
}

export type Situacao = "na_fila" | "em_andamento" | "pausada" | "aguardando_cota" | "concluida" | "cancelada";

export function situacaoDaExecucao(e: AndamentoDaExecucao): Situacao {
  if (e.status === "pausada") return e.motivo_pausa === "cota_google" ? "aguardando_cota" : "pausada";
  if (e.status === "em_andamento") return progresso(e).feitas === 0 ? "na_fila" : "em_andamento";
  return e.status;
}

export const ROTULO_DA_SITUACAO: Record<Situacao, string> = {
  na_fila: "Na fila",
  em_andamento: "Em andamento",
  pausada: "Pausada",
  aguardando_cota: "Esperando a cota do Google",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

/** "Sem gênero e sem capa", para o título da execução. */
export function descricaoDasLacunas(lacunas: string[]): string {
  const lidas = lerLacunas(lacunas);
  if (lidas.length === LACUNAS.length) return "Tudo o que falta";
  const nomes = lidas.map((l, i) => (i === 0 ? ROTULO_DA_LACUNA[l] : ROTULO_DA_LACUNA[l].replace(/^(Sem|Idioma)/, (p) => p.toLowerCase())));
  if (!nomes.length) return "Reprocessamento";
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0];
}

/** "Google Books → Open Library → Wikipedia" */
export const descricaoDasFontes = (fontes: string[]) => ordenarFontes(fontes).map((f) => ROTULO_DA_FONTE[f]).join(" → ");

/** Tempo estimado para o que falta, pelo ritmo desde o começo. Null sem base para estimar. */
export function estimativaEmMinutos(e: AndamentoDaExecucao, iniciadoEm: string, agora = Date.now()): number | null {
  const { feitas } = progresso(e);
  const decorrido = agora - new Date(iniciadoEm).getTime();
  if (feitas < 5 || e.pendentes === 0 || decorrido <= 0) return null;
  return Math.max(1, Math.round(((decorrido / feitas) * e.pendentes) / 60_000));
}

export const ROTULO_DA_ORIGEM: Record<string, string> = { manual: "Manual", automatica: "Automático", obra: "Uma obra" };

/** O que foi preenchido até agora, só com o que tem número: "12 gêneros, 3 capas e 1 ISBN". */
export function resumoDosPreenchidos(e: Record<string, unknown>): string {
  const partes = (
    [
      ["generos_preenchidos", "gênero", "gêneros"],
      ["sinopses_preenchidas", "sinopse", "sinopses"],
      ["capas_preenchidas", "capa", "capas"],
      ["anos_preenchidos", "ano", "anos"],
      ["paginas_preenchidas", "número de páginas", "números de páginas"],
      ["autores_preenchidos", "autor", "autores"],
      ["isbns_preenchidos", "ISBN", "ISBNs"],
      ["idiomas_corrigidos", "idioma corrigido", "idiomas corrigidos"],
    ] as const
  )
    .filter(([chave]) => Number(e[chave]) > 0)
    .map(([chave, um, varios]) => `${Number(e[chave]).toLocaleString("pt-BR")} ${Number(e[chave]) === 1 ? um : varios}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : (partes[0] ?? "");
}

/** O que a obra ganhou, em texto: "Gênero (Google Books), Sinopse (Wikipedia)". */
export function resumoDoQuePreencheu(preencheu: Record<string, string> | null | undefined): string {
  return CAMPOS.filter((c) => preencheu?.[c])
    .map((c) => `${ROTULO_DO_CAMPO[c]} (${ROTULO_DA_FONTE[preencheu![c] as Fonte] ?? preencheu![c]})`)
    .join(", ");
}
