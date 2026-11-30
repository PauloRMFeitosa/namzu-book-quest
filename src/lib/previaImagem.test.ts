import { describe, expect, it } from "vitest";
import { ALTURA, LARGURA, desenhoDaPrevia, linhaDeInformacao, tamanhoDoNome, type Elemento } from "../../api/_previaImagem";

// Desenho da imagem de prévia do clube (api/_previaImagem.ts).

const textos = (e: Elemento | string | undefined): string[] => {
  if (!e) return [];
  if (typeof e === "string") return [e];
  const filhos = e.props.children;
  return (Array.isArray(filhos) ? filhos : [filhos]).flatMap((f) => textos(f as Elemento | string | undefined));
};

describe("linhaDeInformacao", () => {
  it("clube com menos de 10 membros mostra só o link", () => {
    expect(linhaDeInformacao({ endereco: "clube-do-paullo", membros: 7 })).toBe("clube-do-paullo.namzu.com.br");
    expect(linhaDeInformacao({ endereco: "clube-do-paullo", membros: null })).toBe("clube-do-paullo.namzu.com.br");
  });

  it("a partir de 10 membros mostra quantos são", () => {
    expect(linhaDeInformacao({ endereco: "leitoras", membros: 10 })).toBe("10 membros · leitoras.namzu.com.br");
  });
});

describe("desenhoDaPrevia", () => {
  it("tem o tamanho da prévia, a foto, o nome e a marca", () => {
    const desenho = desenhoDaPrevia({ nome: "Clube do Paullo", capa: "data:image/jpeg;base64,AAA", logo: "data:image/png;base64,BBB", endereco: "clube-do-paullo", membros: 7 });
    expect(desenho.props.style).toMatchObject({ width: LARGURA, height: ALTURA });
    expect((desenho.props.children as Elemento[])[0].props.src).toBe("data:image/jpeg;base64,AAA");
    expect(textos(desenho)).toEqual(expect.arrayContaining(["Clube do Paullo", "clube-do-paullo.namzu.com.br", "NAMZU", "Leia. Compartilhe. Evolua."]));
  });

  it("nome comprido diminui", () => {
    expect(tamanhoDoNome("Clube do Paullo")).toBe(50);
    expect(tamanhoDoNome("Confraria dos Leitores de Clássicos Brasileiros")).toBe(36);
  });
});
