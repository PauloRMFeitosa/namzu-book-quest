import { describe, expect, it } from "vitest";
import {
  TAMANHO_PADRAO,
  calcularPagina,
  chaveDePreferencias,
  contemBusca,
  emLotes,
  intervaloDaPagina,
  lerPreferencias,
  ordenarLinhas,
  proximaOrdem,
  termoParaIlike,
  textoDaContagem,
} from "./gradeAdmin";

describe("preferências da grade", () => {
  it("usa o padrão quando não há nada salvo ou o salvo é inválido", () => {
    expect(lerPreferencias(null)).toEqual({ tamanho: TAMANHO_PADRAO, ordem: null });
    expect(lerPreferencias("{quebrado")).toEqual({ tamanho: TAMANHO_PADRAO, ordem: null });
    expect(lerPreferencias(JSON.stringify({ tamanho: 7 }))).toEqual({ tamanho: TAMANHO_PADRAO, ordem: null });
  });

  it("recupera tamanho e ordem salvos", () => {
    const salvo = JSON.stringify({ tamanho: 100, ordem: { coluna: "titulo", direcao: "desc" } });
    expect(lerPreferencias(salvo)).toEqual({ tamanho: 100, ordem: { coluna: "titulo", direcao: "desc" } });
  });

  it("respeita a ordem padrão da tela, mas não quando a pessoa tirou a ordem", () => {
    const padrao = { coluna: "nome", direcao: "asc" as const };
    expect(lerPreferencias(null, padrao).ordem).toEqual(padrao);
    expect(lerPreferencias(JSON.stringify({ tamanho: 10 }), padrao).ordem).toEqual(padrao);
    expect(lerPreferencias(JSON.stringify({ tamanho: 10, ordem: null }), padrao).ordem).toBeNull();
  });

  it("guarda cada tabela em uma chave própria", () => {
    expect(chaveDePreferencias("livros")).toBe("admin-grade-livros");
  });
});

describe("ordenação", () => {
  it("alterna crescente, decrescente e sem ordem", () => {
    const a = proximaOrdem(null, "nome");
    expect(a).toEqual({ coluna: "nome", direcao: "asc" });
    const b = proximaOrdem(a, "nome");
    expect(b).toEqual({ coluna: "nome", direcao: "desc" });
    expect(proximaOrdem(b, "nome")).toBeNull();
    expect(proximaOrdem(b, "ano")).toEqual({ coluna: "ano", direcao: "asc" });
  });

  const linhas = [
    { nome: "Érico", ano: 2001 },
    { nome: "ana", ano: null },
    { nome: "Bruno", ano: 1999 },
    { nome: "", ano: 2010 },
  ];
  const valor = (l: (typeof linhas)[number], c: string) => (c === "ano" ? l.ano : l.nome);

  it("compara texto sem acento e sem diferença de maiúsculas", () => {
    expect(ordenarLinhas(linhas, { coluna: "nome", direcao: "asc" }, valor).map((l) => l.nome)).toEqual(["ana", "Bruno", "Érico", ""]);
  });

  it("deixa os vazios no fim nos dois sentidos", () => {
    expect(ordenarLinhas(linhas, { coluna: "ano", direcao: "desc" }, valor).map((l) => l.ano)).toEqual([2010, 2001, 1999, null]);
    expect(ordenarLinhas(linhas, { coluna: "ano", direcao: "asc" }, valor).map((l) => l.ano)).toEqual([1999, 2001, 2010, null]);
  });

  it("não mexe na lista original e devolve a mesma ordem sem ordenação", () => {
    expect(ordenarLinhas(linhas, null, valor)).toBe(linhas);
    ordenarLinhas(linhas, { coluna: "nome", direcao: "asc" }, valor);
    expect(linhas[0].nome).toBe("Érico");
  });
});

describe("paginação e contagem", () => {
  it("calcula o intervalo da página", () => {
    expect(calcularPagina(1028, 2, 25)).toEqual({ pagina: 2, totalDePaginas: 42, inicio: 25, fim: 50 });
    expect(calcularPagina(1028, 42, 25)).toEqual({ pagina: 42, totalDePaginas: 42, inicio: 1025, fim: 1028 });
  });

  it("ajusta página fora do intervalo", () => {
    expect(calcularPagina(30, 9, 25).pagina).toBe(2);
    expect(calcularPagina(0, 3, 25)).toEqual({ pagina: 1, totalDePaginas: 1, inicio: 0, fim: 0 });
    expect(calcularPagina(10, 0, 25).pagina).toBe(1);
  });

  it("escreve a contagem", () => {
    expect(textoDaContagem(calcularPagina(1028, 2, 25), 1028, "livro", "livros")).toBe("Mostrando 26–50 de 1.028 livros");
    expect(textoDaContagem(calcularPagina(12, 1, 25), 12, "livro", "livros")).toBe("12 livros");
    expect(textoDaContagem(calcularPagina(1, 1, 25), 1, "livro", "livros")).toBe("1 livro");
    expect(textoDaContagem(calcularPagina(0, 1, 25), 0, "livro", "livros")).toBe("Nenhum livro");
  });
});

describe("busca", () => {
  it("encontra sem acento e em qualquer campo", () => {
    expect(contemBusca("erico", "Érico Veríssimo")).toBe(true);
    expect(contemBusca("ORWELL", null, "George Orwell")).toBe(true);
    expect(contemBusca("tolkien", "Machado")).toBe(false);
    expect(contemBusca("  ", "qualquer")).toBe(true);
  });

  it("limpa o termo para o filtro do banco", () => {
    expect(termoParaIlike(" 100% (bom), _x ")).toBe("100 bom x");
  });
});

describe("intervaloDaPagina", () => {
  it("converte a página no intervalo do banco", () => {
    expect(intervaloDaPagina(1, 25)).toEqual({ de: 0, ate: 24 });
    expect(intervaloDaPagina(3, 10)).toEqual({ de: 20, ate: 29 });
    expect(intervaloDaPagina(0, 10)).toEqual({ de: 0, ate: 9 });
  });
});

describe("emLotes", () => {
  it("divide em partes do tamanho pedido", () => {
    expect(emLotes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(emLotes([], 2)).toEqual([]);
  });
});
