import { describe, expect, it } from "vitest";
import { caminhoDaCapa, tamanhoDaCapa } from "./capaDoClube";

describe("tamanhoDaCapa", () => {
  it("reduz foto grande para 1200x750", () => {
    expect(tamanhoDaCapa(4000, 2500)).toEqual({ largura: 1200, altura: 750 });
  });

  it("não amplia recorte pequeno", () => {
    expect(tamanhoDaCapa(640, 400)).toEqual({ largura: 640, altura: 400 });
    expect(tamanhoDaCapa(225, 141)).toEqual({ largura: 225, altura: 141 });
  });
});

describe("caminhoDaCapa", () => {
  it("fica na pasta do usuário", () => {
    expect(caminhoDaCapa("u1", "abc")).toBe("capas/u1/abc.jpg");
  });
});
