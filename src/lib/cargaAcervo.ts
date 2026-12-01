// Cargas do acervo pelo Admin: editora, autor e gênero, todos opcionais.
// A regra dos filtros é a mesma da Edge Function importar-acervo.
import { validarFiltros, type FiltrosDeCarga } from "../../supabase/functions/_shared/importacaoAcervo";

export { validarFiltros, type FiltrosDeCarga };

export const CARGA_VAZIA: FiltrosDeCarga = { editora: "", autor: "", genero: "" };

/** "Editora Madras · Gênero Maçonaria", para a lista e o resumo da carga. */
export function descricaoDaCarga(f: Partial<Record<keyof FiltrosDeCarga, string | null>>): string {
  const partes = [
    f.editora?.trim() && `Editora ${f.editora.trim()}`,
    f.autor?.trim() && `Autor ${f.autor.trim()}`,
    f.genero?.trim() && `Gênero ${f.genero.trim()}`,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Sem filtro";
}

export const mesmosFiltros = (a: FiltrosDeCarga | null, b: FiltrosDeCarga) =>
  !!a && a.editora.trim() === b.editora.trim() && a.autor.trim() === b.autor.trim() && a.genero.trim() === b.genero.trim();

export interface AndamentoDaCarga {
  enfileirados: number;
  pendentes: number;
  importados: number;
  ja_existentes: number;
  recusados: number;
  erros: number;
}

/** Situação da carga: na fila, em andamento ou concluída. */
export function situacaoDaCarga(c: AndamentoDaCarga): "vazia" | "na_fila" | "em_andamento" | "concluida" {
  if (c.enfileirados === 0) return "vazia";
  if (c.pendentes === 0) return "concluida";
  const consultados = c.importados + c.ja_existentes + c.recusados + c.erros;
  return consultados === 0 ? "na_fila" : "em_andamento";
}
