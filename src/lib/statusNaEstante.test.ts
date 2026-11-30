import { describe, expect, it } from "vitest";
import { statusDasLeiturasDo, statusNaEstante } from "./statusNaEstante";

describe("statusNaEstante", () => {
  it("leitura em andamento manda, inclusive na releitura", () => {
    expect(statusNaEstante("lido", ["lendo", "concluido"])).toBe("lendo");
    expect(statusNaEstante("quero_ler", ["lendo"])).toBe("lendo");
  });

  it("livro marcado como lendo, mas só com leitura concluída, está lido", () => {
    expect(statusNaEstante("lendo", ["concluido"])).toBe("lido");
  });

  it("concluído vem antes de abandonado", () => {
    expect(statusNaEstante("lido", ["abandonado"])).toBe("lido");
    expect(statusNaEstante("quero_ler", ["concluido"])).toBe("lido");
    expect(statusNaEstante("abandonado", ["abandonado"])).toBe("abandonado");
  });

  it("livro marcado como lendo com leitura abandonada está abandonado", () => {
    expect(statusNaEstante("lendo", ["abandonado"])).toBe("abandonado");
  });

  it("sem leituras, vale o livro", () => {
    expect(statusNaEstante("quero_ler")).toBe("quero_ler");
    expect(statusNaEstante("lendo", [])).toBe("lendo");
    expect(statusNaEstante("lido", [])).toBe("lido");
    expect(statusNaEstante(null)).toBe("quero_ler");
  });

  it("lê as leituras que vêm junto do livro", () => {
    expect(statusDasLeiturasDo({ usuario_leituras: [{ status: "lendo" }, { status: "concluido" }] })).toEqual(["lendo", "concluido"]);
    expect(statusDasLeiturasDo({})).toEqual([]);
  });
});
