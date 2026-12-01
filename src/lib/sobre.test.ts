import { describe, expect, it } from "vitest";
import { CITACOES, PARTES_DO_NOME, SIGNIFICADO, citacaoDaVisita, LINK_INSTAGRAM } from "./sobre";

describe("página Sobre", () => {
  it("o nome é NAM + ZU = sabedoria, e NAM não é tábua de argila", () => {
    expect(PARTES_DO_NOME.map((p) => p.sumerio).join("")).toBe("NAMZU");
    expect(SIGNIFICADO).toBe("sabedoria");
    for (const p of PARTES_DO_NOME) expect(`${p.sentido} ${p.detalhe}`.toLowerCase()).not.toMatch(/argila|tabua|tábua/);
    expect(PARTES_DO_NOME[1].sentido).toContain("saber");
  });

  it("sorteia uma citação válida em qualquer ponta", () => {
    expect(citacaoDaVisita(0)).toBe(CITACOES[0]);
    expect(citacaoDaVisita(0.9999)).toBe(CITACOES[CITACOES.length - 1]);
    expect(citacaoDaVisita(1)).toBe(CITACOES[CITACOES.length - 1]);
  });

  it("aponta para o Instagram certo", () => {
    expect(LINK_INSTAGRAM).toBe("https://www.instagram.com/getnamzu/");
  });
});
