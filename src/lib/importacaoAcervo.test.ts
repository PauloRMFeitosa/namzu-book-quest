import { describe, expect, it } from "vitest";
import {
  CONFIG_PADRAO,
  anoDaObra,
  assuntosDoGenero,
  avaliarVolume,
  candidatosDoOpenLibrary,
  capaDoGoogle,
  capaDoOpenLibrary,
  chaveDoTitulo,
  diaDaCota,
  isbn13Valido,
  isbnBrasileiro,
  lerConfig,
  limparSinopse,
  orcamentoDaExecucao,
  reservaDaEdicaoOpenLibrary,
  slugDaObra,
  urlDaCarga,
  validarFiltros,
} from "../../supabase/functions/_shared/importacaoAcervo";

const SINOPSE = "Um livro sobre hábitos. ".repeat(10);

const volume = (sobrescrever: Record<string, unknown> = {}) => ({
  id: "abc123",
  volumeInfo: {
    title: "Hábitos Atômicos",
    subtitle: "Um método fácil e comprovado",
    authors: ["James Clear"],
    publisher: "Alta Books",
    publishedDate: "2019-10-01",
    description: SINOPSE,
    industryIdentifiers: [
      { type: "ISBN_10", identifier: "8550807567" },
      { type: "ISBN_13", identifier: "9788550807560" },
    ],
    pageCount: 320,
    categories: ["Self-Help"],
    language: "pt-BR",
    imageLinks: { thumbnail: "http://books.google.com/books/content?id=abc&zoom=1&edge=curl" },
    ...sobrescrever,
  },
});

describe("configuração e orçamento", () => {
  it("usa o padrão para campos ausentes ou inválidos", () => {
    expect(lerConfig(null)).toEqual(CONFIG_PADRAO);
    expect(lerConfig({ limite_diario: "x", reserva: -5, por_execucao: 0, ativa: "sim" })).toEqual(CONFIG_PADRAO);
    expect(lerConfig({ ativa: false, limite_diario: 2000 })).toMatchObject({ ativa: false, limite_diario: 2000 });
  });

  it("gasta só o que sobra depois da reserva, até o máximo da execução", () => {
    const config = { ...CONFIG_PADRAO, limite_diario: 1000, reserva: 150, por_execucao: 60 };
    expect(orcamentoDaExecucao(config, 0)).toBe(60);
    expect(orcamentoDaExecucao(config, 820)).toBe(30);
    expect(orcamentoDaExecucao(config, 850)).toBe(0);
    expect(orcamentoDaExecucao(config, 990)).toBe(0);
  });

  it("conta o dia no horário do Pacífico, como a cota do Google", () => {
    // 05:00 UTC de 2 de dezembro ainda é 1º de dezembro na Califórnia.
    expect(diaDaCota(new Date("2026-12-02T05:00:00Z"))).toBe("2026-12-01");
    expect(diaDaCota(new Date("2026-12-02T09:00:00Z"))).toBe("2026-12-02");
  });
});

describe("ISBN", () => {
  it("confere o dígito verificador", () => {
    expect(isbn13Valido("9788550807560")).toBe(true);
    expect(isbn13Valido("9788550807561")).toBe(false);
    expect(isbn13Valido("8550807567")).toBe(false);
  });

  it("escolhe a primeira edição brasileira válida", () => {
    expect(isbnBrasileiro(["9780735211292", "ISBN 22", "9788550807561", "9788550807560"])).toBe("9788550807560");
    expect(isbnBrasileiro(["978-65-5564-001-4"])).toBe("9786555640014");
    expect(isbnBrasileiro(["9780735211292"])).toBeNull();
    expect(isbnBrasileiro(undefined)).toBeNull();
  });
});

describe("candidatosDoOpenLibrary", () => {
  it("mantém só os livros com edição brasileira e sem repetir ISBN", () => {
    const docs = [
      { key: "/works/OL1W", title: "Atomic Habits", author_name: ["James Clear"], first_publish_year: 2016, readinglog_count: 67279, isbn: ["9780735211292", "9788550807560"] },
      { key: "/works/OL2W", title: "Sem edição brasileira", isbn: ["9780140280197"], readinglog_count: 500 },
      { key: "/works/OL3W", title: "Repetido", isbn: ["9788550807560"], readinglog_count: 10 },
      { title: "", isbn: ["9788550807560"] },
    ];
    expect(candidatosDoOpenLibrary(docs)).toEqual([
      { isbn13: "9788550807560", ol_work: "/works/OL1W", titulo: "Atomic Habits", autor: "James Clear", ano_original: 2016, leituras: 67279 },
    ]);
  });

  it("aceita resposta vazia ou estranha", () => {
    expect(candidatosDoOpenLibrary(undefined)).toEqual([]);
    expect(candidatosDoOpenLibrary({})).toEqual([]);
  });
});

describe("avaliarVolume", () => {
  it("aceita o volume com todos os dados e monta o livro", () => {
    const r = avaliarVolume(volume(), "9788550807560");
    expect(r.completo).toBe(true);
    if (!r.completo) return;
    expect(r.livro).toMatchObject({
      titulo: "Hábitos Atômicos: Um método fácil e comprovado",
      autores: ["James Clear"],
      num_paginas: 320,
      editora: "Alta Books",
      ano_edicao: 2019,
      idioma: "pt-BR",
      isbn13: "9788550807560",
      google_id: "abc123",
    });
    expect(r.livro.capa_url).toBe("https://books.google.com/books/content?id=abc&zoom=1");
  });

  it("usa a capa reserva quando o Google não tem capa", () => {
    const capa = "https://covers.openlibrary.org/b/isbn/9788550807560-L.jpg";
    const r = avaliarVolume(volume({ imageLinks: undefined }), "9788550807560", { capa });
    expect(r.completo && r.livro.capa_url).toBe(capa);
    expect(capaDoOpenLibrary("9788550807560")).toBe("https://covers.openlibrary.org/b/isbn/9788550807560-L.jpg?default=false");
  });

  it("completa editora e páginas com a ficha do Open Library", () => {
    const reserva = reservaDaEdicaoOpenLibrary({ publishers: ["Alta Books"], number_of_pages: 320 });
    expect(reserva).toEqual({ editora: "Alta Books", paginas: 320 });
    const r = avaliarVolume(volume({ publisher: undefined, pageCount: undefined }), "9788550807560", reserva);
    expect(r.completo && [r.livro.editora, r.livro.num_paginas]).toEqual(["Alta Books", 320]);
    expect(reservaDaEdicaoOpenLibrary(null)).toEqual({ editora: null, paginas: null });
  });

  it.each([
    [{ authors: [] }, "sem autor"],
    [{ language: "en" }, "idioma en"],
    [{ description: "Curta." }, "sinopse curta ou ausente"],
    [{ imageLinks: undefined }, "sem capa"],
    [{ pageCount: 0 }, "sem número de páginas"],
    [{ publisher: "" }, "sem editora"],
    [{ publishedDate: undefined }, "sem ano"],
    [{ categories: [] }, "sem gênero"],
    [{ industryIdentifiers: [{ type: "ISBN_13", identifier: "9780735211292" }] }, "ISBN não confere"],
  ])("recusa volume incompleto: %o", (campo, motivo) => {
    expect(avaliarVolume(volume(campo), "9788550807560")).toEqual({ completo: false, motivo });
  });
});

describe("textos e chaves", () => {
  it("limpa HTML da sinopse", () => {
    expect(limparSinopse("<p>Um <b>livro</b>&nbsp;bom.</p><p>Outro &amp; mais.</p>")).toBe("Um livro bom.\nOutro & mais.");
  });

  it("monta a capa em https sem a página dobrada", () => {
    expect(capaDoGoogle({ smallThumbnail: "http://x.com/a?id=1&edge=curl" })).toBe("https://x.com/a?id=1");
    expect(capaDoGoogle(undefined)).toBeNull();
  });

  it("compara título sem subtítulo, acento e pontuação", () => {
    expect(chaveDoTitulo("Grande Sertão: Veredas")).toBe("grande sertao");
    expect(chaveDoTitulo("Hábitos atômicos (Edição especial)")).toBe("habitos atomicos");
    expect(chaveDoTitulo("Ikigai - Nova edição")).toBe("ikigai");
  });

  it("usa o ano original e nunca o ano da edição", () => {
    expect(anoDaObra(2016, 2019)).toBe(2016);
    expect(anoDaObra(null, 2019)).toBeNull();
    expect(anoDaObra(2021, 2019)).toBeNull();
  });

  it("gera slug único por ISBN", () => {
    expect(slugDaObra("Hábitos Atômicos: Um método", "9788550807560")).toBe("habitos-atomicos-um-metodo-9788550807560");
  });
});

describe("cargas do Admin", () => {
  it("usa a edição que bateu com a busca, com ISBN e título dela", () => {
    const docs = [
      {
        key: "/works/OL1W",
        title: "The Book of the Dead",
        author_name: ["E. A. Wallis Budge"],
        first_publish_year: 1894,
        readinglog_count: 182,
        isbn: ["9788550807560", "9780140455502"],
        editions: { docs: [{ isbn: ["9788537012307", "8537012300"], title: "O livro dos mortos do antigo Egito", publisher: ["Madras"] }] },
      },
    ];
    expect(candidatosDoOpenLibrary(docs)[0]).toMatchObject({ isbn13: "9788537012307", titulo: "O livro dos mortos do antigo Egito" });
  });

  it("cai para os ISBNs da obra quando a edição não é brasileira", () => {
    const docs = [{ title: "Obra", isbn: ["9788550807560"], editions: { docs: [{ isbn: ["9789722345678"], title: "Edição de Portugal" }] } }];
    expect(candidatosDoOpenLibrary(docs)[0]).toMatchObject({ isbn13: "9788550807560", titulo: "Obra" });
  });

  it("valida os filtros", () => {
    expect(validarFiltros({ editora: "", autor: " ", genero: "" })).toBe("Informe a editora, o autor ou o gênero.");
    expect(validarFiltros({ editora: "M", autor: "", genero: "" })).toMatch(/pelo menos 2 letras/);
    expect(validarFiltros({ editora: "Madras", autor: "", genero: "" })).toBeNull();
  });

  it("traduz o gênero para os assuntos em inglês do Open Library", () => {
    expect(assuntosDoGenero("Maçonaria")).toEqual(["Maçonaria", "freemasonry", "freemasons"]);
    expect(assuntosDoGenero("Culinária baiana")).toEqual(["Culinária baiana"]);
    expect(assuntosDoGenero(" ")).toEqual([]);
  });

  it("monta a busca só com os filtros preenchidos", () => {
    const url = new URL(urlDaCarga({ editora: "Madras", autor: "", genero: "maçonaria" }, 2));
    expect(url.searchParams.get("q")).toBe('language:por publisher:"Madras" subject:("maçonaria" OR "freemasonry" OR "freemasons")');
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("sort")).toBe("readinglog");
    expect(url.searchParams.get("fields")).toContain("editions.isbn");
    const soAutor = new URL(urlDaCarga({ editora: "", autor: 'Rizzardo "da" Camino', genero: "" }, 1));
    expect(soAutor.searchParams.get("q")).toBe('language:por author:"Rizzardo da Camino"');
  });
});
