import { describe, expect, it } from "vitest";
import { CARGA_VAZIA, descricaoDaCarga, mesmosFiltros, situacaoDaCarga, validarFiltros } from "./cargaAcervo";

describe("cargas do acervo", () => {
  it("exige ao menos um filtro", () => {
    expect(validarFiltros(CARGA_VAZIA)).not.toBeNull();
    expect(validarFiltros({ ...CARGA_VAZIA, genero: "Maçonaria" })).toBeNull();
  });

  it("descreve a carga só com os filtros usados", () => {
    expect(descricaoDaCarga({ editora: "Madras", autor: null, genero: "Maçonaria" })).toBe("Editora Madras · Gênero Maçonaria");
    expect(descricaoDaCarga({ autor: " Rizzardo da Camino " })).toBe("Autor Rizzardo da Camino");
    expect(descricaoDaCarga({})).toBe("Sem filtro");
  });

  it("compara filtros sem contar espaços nas pontas", () => {
    expect(mesmosFiltros({ editora: "Madras ", autor: "", genero: "" }, { editora: "Madras", autor: "", genero: "" })).toBe(true);
    expect(mesmosFiltros(null, CARGA_VAZIA)).toBe(false);
  });

  it("calcula a situação", () => {
    const base = { enfileirados: 10, pendentes: 10, importados: 0, ja_existentes: 0, recusados: 0, erros: 0 };
    expect(situacaoDaCarga(base)).toBe("na_fila");
    expect(situacaoDaCarga({ ...base, pendentes: 6, importados: 3, recusados: 1 })).toBe("em_andamento");
    expect(situacaoDaCarga({ ...base, pendentes: 0, importados: 7, recusados: 3 })).toBe("concluida");
    expect(situacaoDaCarga({ ...base, enfileirados: 0, pendentes: 0 })).toBe("vazia");
  });
});
