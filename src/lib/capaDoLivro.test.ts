import { describe, expect, it } from "vitest";
import { base64DoRecorte, problemaDoArquivoEscolhido, situacaoDaCapa, tamanhoDaCapaDoLivro } from "./capaDoLivro";

describe("tamanhoDaCapaDoLivro", () => {
  it("reduz recorte grande para 600x900", () => {
    expect(tamanhoDaCapaDoLivro(2000, 3000)).toEqual({ largura: 600, altura: 900 });
  });
  it("não amplia foto pequena", () => {
    expect(tamanhoDaCapaDoLivro(300, 450)).toEqual({ largura: 300, altura: 450 });
  });
  it("mantém 2:3 quando o recorte vem com arredondamento", () => {
    expect(tamanhoDaCapaDoLivro(400, 599)).toEqual({ largura: 399, altura: 599 });
  });
});

describe("situacaoDaCapa", () => {
  const semCapa = { capa_padrao_url: null, edicoes: [{ capa_url: null }] };
  const comCapa = { capa_padrao_url: "https://x/capa.jpg" };
  const fotoDaAna = { capa_padrao_url: "https://x/foto.jpg", capa_origem: "leitor", capa_enviada_por: "ana" };

  it("livro sem capa: qualquer leitor logado envia", () => {
    expect(situacaoDaCapa(semCapa, "ana", false)).toBe("enviar");
    expect(situacaoDaCapa({ capa_padrao_url: "  " }, "ana", false)).toBe("enviar");
  });
  it("sem login não oferece nada", () => {
    expect(situacaoDaCapa(semCapa, null, false)).toBe("nenhuma");
  });
  it("capa só na edição conta como capa", () => {
    expect(situacaoDaCapa({ capa_padrao_url: null, edicoes: [{ capa_url: "https://x/e.jpg" }] }, "ana", false)).toBe("nenhuma");
  });
  it("livro com capa: só o admin troca", () => {
    expect(situacaoDaCapa(comCapa, "ana", false)).toBe("nenhuma");
    expect(situacaoDaCapa(comCapa, "adm", true)).toBe("trocar");
  });
  it("quem enviou a foto pode trocar a própria foto; outro leitor não", () => {
    expect(situacaoDaCapa(fotoDaAna, "ana", false)).toBe("trocar");
    expect(situacaoDaCapa(fotoDaAna, "bia", false)).toBe("nenhuma");
  });
});

describe("problemaDoArquivoEscolhido", () => {
  it("aceita foto comum e foto do iPhone sem tipo", () => {
    expect(problemaDoArquivoEscolhido({ type: "image/jpeg", name: "a.jpg", size: 1000 })).toBeNull();
    expect(problemaDoArquivoEscolhido({ type: "", name: "IMG_1.HEIC", size: 1000 })).toBeNull();
  });
  it("recusa PDF e arquivo acima de 10 MB", () => {
    expect(problemaDoArquivoEscolhido({ type: "application/pdf", name: "a.pdf", size: 1000 })).toMatch(/Formato/);
    expect(problemaDoArquivoEscolhido({ type: "image/png", name: "a.png", size: 11 * 1024 * 1024 })).toMatch(/grande/);
  });
});

describe("base64DoRecorte", () => {
  it("tira o prefixo do data URL", () => {
    expect(base64DoRecorte("data:image/jpeg;base64,QUJD")).toBe("QUJD");
    expect(base64DoRecorte("QUJD")).toBe("QUJD");
  });
});
