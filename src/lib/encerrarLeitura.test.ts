import { describe, expect, it } from "vitest";
import {
  acaoDeEncerrar,
  registrosDaLeitura,
  statusDoLivro,
  temRegistro,
  textoDosRegistros,
  type SessaoParaEncerrar,
} from "./encerrarLeitura";

const sessao = (parte: Partial<SessaoParaEncerrar> = {}): SessaoParaEncerrar => ({
  tipo: "leitura",
  paginas_lidas: null,
  percentual_lido: null,
  leitura_pre: null,
  leitura_conteudo: [],
  leitura_citacoes: [],
  leitura_aplicacoes: [],
  leitura_links: [],
  leitura_tags: [],
  ...parte,
});

describe("registrosDaLeitura", () => {
  it("sessão aberta sem nada marcado não conta", () => {
    const r = registrosDaLeitura([sessao(), sessao({ registros_progresso: 0 })]);
    expect(temRegistro(r)).toBe(false);
  });

  it("conta progresso, citações, anotações e o resto", () => {
    const r = registrosDaLeitura(
      [
        sessao({ registros_progresso: 3 }),
        sessao({ tipo: "pre_leitura", leitura_pre: { intencao: "x" } }),
        sessao({ leitura_citacoes: [1, 2], leitura_conteudo: [1], leitura_aplicacoes: [1], leitura_tags: [1], leitura_links: [1] }),
      ],
      true,
    );
    expect(r).toEqual({ progresso: 3, citacoes: 2, anotacoes: 2, outros: 4 });
  });

  it("sem a contagem, usa a página ou o percentual da sessão", () => {
    expect(registrosDaLeitura([sessao({ paginas_lidas: 12 })]).progresso).toBe(1);
    expect(registrosDaLeitura([sessao({ percentual_lido: 5 })]).progresso).toBe(1);
    expect(registrosDaLeitura([sessao({ paginas_lidas: 0, percentual_lido: 0 })]).progresso).toBe(0);
  });
});

describe("acaoDeEncerrar", () => {
  const vazio = { progresso: 0, citacoes: 0, anotacoes: 0, outros: 0 };

  it("remover sem registro e abandonar com registro", () => {
    expect(acaoDeEncerrar("lendo", vazio)).toBe("remover");
    expect(acaoDeEncerrar("lendo", { ...vazio, progresso: 1 })).toBe("abandonar");
    expect(acaoDeEncerrar("lendo", { ...vazio, outros: 1 })).toBe("abandonar");
  });

  it("só para leitura em andamento", () => {
    expect(acaoDeEncerrar("concluido", vazio)).toBeNull();
    expect(acaoDeEncerrar("abandonado", { ...vazio, progresso: 2 })).toBeNull();
  });
});

describe("textoDosRegistros", () => {
  it("escreve o que fica guardado", () => {
    expect(textoDosRegistros({ progresso: 1, citacoes: 0, anotacoes: 0, outros: 0 })).toBe("1 registro de progresso");
    expect(textoDosRegistros({ progresso: 3, citacoes: 2, anotacoes: 0, outros: 0 })).toBe("3 registros de progresso e 2 citações");
    expect(textoDosRegistros({ progresso: 3, citacoes: 1, anotacoes: 2, outros: 5 })).toBe("3 registros de progresso, 1 citação e 2 anotações");
    expect(textoDosRegistros({ progresso: 0, citacoes: 0, anotacoes: 0, outros: 2 })).toBe("suas anotações");
  });
});

describe("statusDoLivro", () => {
  it("segue a leitura que sobra", () => {
    expect(statusDoLivro([])).toBe("quero_ler");
    expect(statusDoLivro(["abandonado"])).toBe("abandonado");
    expect(statusDoLivro(["abandonado", "concluido"])).toBe("lido");
    expect(statusDoLivro(["concluido", "lendo"])).toBe("lendo");
  });
});
