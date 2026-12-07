import { describe, expect, it } from "vitest";
import {
  caminhoDaCapaDoLivro,
  caminhoNoBucket,
  CAPA_LIVRO_BYTES_MAXIMOS,
  pedidoDaConferencia,
  podeEnviarCapa,
  problemaDoArquivo,
  tamanhoDoJpeg,
  vereditoDaConferencia,
} from "../../supabase/functions/_shared/capaDoLivro";
import { situacaoDaCapa } from "./capaDoLivro";
import { configuracaoIA, montarCorpo } from "../../supabase/functions/_shared/ia";

// Testa a regra da Edge Function `enviar-capa-livro`
// (supabase/functions/_shared/capaDoLivro.ts), que não depende do Deno.

/** JPEG mínimo: SOI, um segmento APP0 e o SOF0 com as dimensões. */
function jpeg(largura: number, altura: number, tamanhoTotal = 64): Uint8Array {
  const b = new Uint8Array(tamanhoTotal);
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, altura >> 8, altura & 255, largura >> 8, largura & 255, 0x03]);
  return b;
}

describe("tamanhoDoJpeg", () => {
  it("lê largura e altura do segmento SOF", () => {
    expect(tamanhoDoJpeg(jpeg(600, 900))).toEqual({ largura: 600, altura: 900 });
  });
  it("devolve nulo para o que não é JPEG", () => {
    expect(tamanhoDoJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(tamanhoDoJpeg(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});

describe("problemaDoArquivo", () => {
  it("aceita capa em pé de 600x900", () => {
    expect(problemaDoArquivo(jpeg(600, 900))).toBeNull();
  });
  it("recusa arquivo grande, pequeno, deitado e ilegível", () => {
    expect(problemaDoArquivo(jpeg(600, 900, CAPA_LIVRO_BYTES_MAXIMOS + 1))).toMatch(/grande/);
    expect(problemaDoArquivo(jpeg(100, 150))).toMatch(/pequena/);
    expect(problemaDoArquivo(jpeg(900, 600))).toMatch(/em pé/);
    expect(problemaDoArquivo(new Uint8Array(40))).toMatch(/ler a imagem/);
  });
});

describe("podeEnviarCapa", () => {
  const base = { capa_padrao_url: null, capa_origem: null, capa_enviada_por: null, capas_das_edicoes: [] as (string | null)[] };
  const casos = [
    { nome: "sem capa", obra: base },
    { nome: "com capa de fonte", obra: { ...base, capa_padrao_url: "https://x/c.jpg" } },
    { nome: "capa só na edição", obra: { ...base, capas_das_edicoes: [null, "https://x/e.jpg"] } },
    { nome: "foto da ana", obra: { ...base, capa_padrao_url: "https://x/f.jpg", capa_origem: "leitor", capa_enviada_por: "ana" } },
  ];

  it("leitor envia só quando falta capa ou a foto é dele", () => {
    expect(casos.map((c) => podeEnviarCapa(c.obra, "ana", false))).toEqual([true, false, false, true]);
    expect(casos.map((c) => podeEnviarCapa(c.obra, "bia", false))).toEqual([true, false, false, false]);
  });
  it("admin sempre pode", () => {
    expect(casos.every((c) => podeEnviarCapa(c.obra, "adm", true))).toBe(true);
  });
  it("a tela oferece o botão exatamente quando o servidor aceita", () => {
    for (const c of casos) {
      for (const [quem, admin] of [["ana", false], ["bia", false], ["adm", true]] as const) {
        const naTela = situacaoDaCapa({ ...c.obra, edicoes: c.obra.capas_das_edicoes.map((capa_url) => ({ capa_url })) }, quem, admin);
        expect(naTela !== "nenhuma", `${c.nome} / ${quem}`).toBe(podeEnviarCapa(c.obra, quem, admin));
      }
    }
  });
});

describe("vereditoDaConferencia", () => {
  const certo = { capa_frontal: true, mesmo_livro: true, legivel: true, improprio: false, motivo: "" };

  it("aceita quando tudo confere", () => {
    expect(vereditoDaConferencia(certo)).toEqual({ aceita: true });
  });
  it("recusa com o motivo que a IA deu", () => {
    expect(vereditoDaConferencia({ ...certo, capa_frontal: false, motivo: "A foto mostra a lombada." })).toEqual({ aceita: false, motivo: "A foto mostra a lombada." });
  });
  it("recusa com motivo padrão quando a IA não explicou", () => {
    expect(vereditoDaConferencia({ ...certo, mesmo_livro: false })).toEqual({ aceita: false, motivo: "O título na capa não parece ser o deste livro." });
    expect(vereditoDaConferencia({ ...certo, legivel: false })).toMatchObject({ aceita: false });
  });
  it("imagem imprópria não repete o que a IA descreveu", () => {
    expect(vereditoDaConferencia({ ...certo, improprio: true, motivo: "descrição" })).toEqual({ aceita: false, motivo: "A imagem não pode ser usada como capa." });
  });
  it("resposta fora do formato recusa em vez de aceitar", () => {
    expect(vereditoDaConferencia({ raw: "não sei" })).toMatchObject({ aceita: false });
    expect(vereditoDaConferencia({ ...certo, legivel: "sim" })).toMatchObject({ aceita: false });
  });
});

describe("pedido para a IA", () => {
  it("leva o título e os autores do livro", () => {
    expect(pedidoDaConferencia("Dom Casmurro", ["Machado de Assis"])).toContain("Título: Dom Casmurro\nAutor: Machado de Assis");
    expect(pedidoDaConferencia("Bíblia", [])).toContain("Autor: não informado");
  });
  it("a imagem vai junto do texto no formato de chat", () => {
    const corpo = montarCorpo(configuracaoIA({ GEMINI_API_KEY: "k" }), { nivel: "rapido", system: "s", user: "u", imagem: { mime: "image/jpeg", base64: "QUJD" } });
    expect((corpo.messages as { content: unknown }[])[1].content).toEqual([
      { type: "text", text: "u" },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } },
    ]);
  });
});

describe("caminhos no bucket", () => {
  it("monta e reconhece o caminho de uma capa nossa", () => {
    expect(caminhoDaCapaDoLivro("obra-1", "abc")).toBe("capas/obra-1/abc.jpg");
    expect(caminhoNoBucket("https://p.supabase.co/storage/v1/object/public/Livros/capas/obra-1/abc.jpg")).toBe("capas/obra-1/abc.jpg");
  });
  it("capa de fora não é apagada", () => {
    expect(caminhoNoBucket("https://books.google.com/x.jpg")).toBeNull();
    expect(caminhoNoBucket(null)).toBeNull();
  });
});
