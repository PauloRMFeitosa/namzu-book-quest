import { describe, expect, it } from "vitest";
import { camposVazios, isbnCompleto, mesmoPedido, pedidoAutomatico } from "./buscaLivros";

const vazio = { titulo: "", autor: "", isbn: "" };

describe("pedidoAutomatico", () => {
  it("não busca com menos de 3 letras", () => {
    expect(pedidoAutomatico({ ...vazio, titulo: "do" })).toBeNull();
    expect(pedidoAutomatico({ ...vazio, autor: " ma " })).toBeNull();
    expect(pedidoAutomatico(vazio)).toBeNull();
  });

  it("busca a partir da 3ª letra do título ou do autor", () => {
    expect(pedidoAutomatico({ ...vazio, titulo: "dom" })).toEqual({ titulo: "dom", autor: "", isbn: "" });
    expect(pedidoAutomatico({ ...vazio, autor: "Machado " })).toEqual({ titulo: "", autor: "Machado", isbn: "" });
  });

  it("deixa de fora o campo curto demais", () => {
    expect(pedidoAutomatico({ titulo: "Dom Casmurro", autor: "ma", isbn: "978" })).toEqual({ titulo: "Dom Casmurro", autor: "", isbn: "" });
  });

  it("busca pelo ISBN só quando completo", () => {
    expect(pedidoAutomatico({ ...vazio, isbn: "978-85-508" })).toBeNull();
    expect(pedidoAutomatico({ ...vazio, isbn: "978-85-5080-756-0" })).toEqual({ titulo: "", autor: "", isbn: "9788550807560" });
    expect(isbnCompleto("8550807567")).toBe(true);
  });
});

describe("apoio", () => {
  it("reconhece campos vazios e pedidos iguais", () => {
    expect(camposVazios({ titulo: " ", autor: "", isbn: "-" })).toBe(true);
    expect(camposVazios({ ...vazio, autor: "a" })).toBe(false);
    expect(mesmoPedido({ ...vazio, titulo: "x" }, { ...vazio, titulo: "x" })).toBe(true);
    expect(mesmoPedido(null, { ...vazio })).toBe(false);
  });
});
