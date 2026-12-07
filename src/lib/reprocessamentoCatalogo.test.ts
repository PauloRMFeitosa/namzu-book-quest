import { describe, expect, it } from "vitest";
import {
  achadoDoGoogle,
  achadoDoOpenLibrary,
  aproveitar,
  camposQueAFonteTraz,
  candidatoDaEntidade,
  escolherCandidato,
  faixaDaNota,
  fonteAjuda,
  generosConhecidos,
  isbn13Valido,
  mesmoAutor,
  nomesDeAutor,
  NOMES_DOS_GENEROS,
  planoDeLimpezaDeGeneros,
  notaDaObra,
  ordenarFontes,
  pareceEmPortugues,
  pontuarCandidato,
  rotulosDasEntidades,
  semelhancaDeTitulo,
  sinopseDaWikipedia,
  sinopseDoOpenLibrary,
  slugDoGenero,
  urlDoGoogle,
  urlDoOpenLibrary,
  validarPedido,
  type ObraAlvo,
} from "../../supabase/functions/_shared/reprocessamentoCatalogo";

const SINOPSE_PT =
  "Bentinho conta a história de sua vida, do amor por Capitu e do ciúme que o consome, em um dos romances mais lidos da literatura brasileira.";
const SINOPSE_EN =
  "The story of a man who looks back on his life and on the love he lost, in one of the most widely read novels of the last century in the world.";

const comIsbn: ObraAlvo = { titulo: "Dom Casmurro", autores: ["Machado de Assis"], isbn: "9788535914849", ano: null };
const semIsbn: ObraAlvo = { ...comIsbn, isbn: null };

describe("pedido", () => {
  it("põe as fontes sempre na ordem de consulta e descarta o que não conhece", () => {
    expect(ordenarFontes(["wikipedia", "google_books", "amazon"])).toEqual(["google_books", "wikipedia"]);
    expect(ordenarFontes(null)).toEqual([]);
  });

  it("exige uma falta, uma fonte e que a fonte traga o que foi pedido", () => {
    expect(validarPedido({ lacunas: [], fontes: ["google_books"] })).toMatch(/melhorar/);
    expect(validarPedido({ lacunas: ["sem_capa"], fontes: [] })).toMatch(/fonte/);
    expect(validarPedido({ lacunas: ["sem_capa"], fontes: ["wikipedia"] })).toMatch(/não trazem/);
    expect(validarPedido({ lacunas: ["sem_capa", "sem_ano"], fontes: ["wikipedia"] })).toBeNull();
    expect(validarPedido({ lacunas: ["sem_genero"], fontes: ["google_books", "open_library", "wikipedia"] })).toBeNull();
  });
});

describe("cascata das fontes", () => {
  it("só consulta a fonte que pode trazer algo que ainda falta", () => {
    expect(fonteAjuda("google_books", ["ano"], comIsbn)).toBe(false);
    expect(fonteAjuda("open_library", ["ano"], comIsbn)).toBe(true);
    expect(fonteAjuda("wikipedia", ["capa"], comIsbn)).toBe(false);
    expect(fonteAjuda("wikipedia", [], comIsbn)).toBe(false);
  });

  it("não busca número de páginas de obra sem ISBN", () => {
    expect(camposQueAFonteTraz("google_books", semIsbn)).not.toContain("paginas");
    expect(fonteAjuda("google_books", ["paginas"], semIsbn)).toBe(false);
    expect(fonteAjuda("google_books", ["paginas"], comIsbn)).toBe(true);
  });

  it("aproveita só o que falta e descarta valor ruim", () => {
    const achado = { generos: ["Romance"], sinopse: "Curta.", capa: "http://sem-https.jpg", ano: 1899, paginas: 3 };
    expect(aproveitar(["generos", "sinopse", "capa", "paginas"], achado)).toEqual({ generos: ["Romance"] });
    expect(aproveitar(["ano"], achado)).toEqual({ ano: 1899 });
    expect(aproveitar(["ano"], { ano: 2999 }, 2026)).toEqual({});
    expect(aproveitar(["capa"], { capa: "https://capa.jpg" })).toEqual({ capa: "https://capa.jpg" });
    expect(aproveitar(["capa"], null)).toEqual({});
  });
});

describe("autor, ISBN e idioma", () => {
  it("só busca o autor pelo ISBN, e o ISBN só de obra com autor", () => {
    expect(camposQueAFonteTraz("google_books", { isbn: "9788535914849", autores: [] })).toContain("autores");
    expect(camposQueAFonteTraz("google_books", { isbn: null, autores: [] })).not.toContain("autores");
    expect(camposQueAFonteTraz("google_books", { isbn: null, autores: ["Machado de Assis"] })).toContain("isbn");
    expect(camposQueAFonteTraz("google_books", { isbn: null, autores: [] })).not.toContain("isbn");
    expect(camposQueAFonteTraz("google_books", { isbn: "9788535914849", autores: ["Machado de Assis"] })).not.toContain("isbn");
    expect(fonteAjuda("open_library", ["isbn"], { isbn: null, autores: ["Machado de Assis"] })).toBe(false);
    expect(fonteAjuda("wikipedia", ["idioma"], { isbn: null })).toBe(true);
    expect(fonteAjuda("google_books", ["idioma"], { isbn: "9788535914849" })).toBe(false);
  });

  it("confere o dígito do ISBN-13 e limpa os nomes de autor", () => {
    expect(isbn13Valido("9788535914849")).toBe(true);
    expect(isbn13Valido("9788535914840")).toBe(false);
    expect(isbn13Valido("1234567890123")).toBe(false);
    expect(isbn13Valido(null)).toBe(false);
    expect(nomesDeAutor(["  Machado   de Assis ", "machado de assis", "", "?", 7, "A", "B", "Dispenza", "Clarice Lispector", "José de Alencar", "Lima Barreto"])).toEqual([
      "Machado de Assis",
      "Clarice Lispector",
      "José de Alencar",
    ]);
    expect(nomesDeAutor(["J. K. Rowling"])).toEqual(["J. K. Rowling"]);
  });

  it("aproveita autor, ISBN e idioma só quando faltam e valem", () => {
    const achado = { autores: ["Machado de Assis"], isbn: "9788535914849", idioma: "en" };
    expect(aproveitar(["autores", "isbn", "idioma"], achado)).toEqual(achado);
    expect(aproveitar(["generos"], achado)).toEqual({});
    expect(aproveitar(["autores", "isbn", "idioma"], { autores: ["?"], isbn: "9788535914840", idioma: "English" })).toEqual({});
  });
});

describe("limpeza de gêneros", () => {
  it("troca o que tem equivalente, apaga o resto e preserva o que é da lista ou interesse de leitor", () => {
    const plano = planoDeLimpezaDeGeneros(
      [
        { id: "1", nome: "Ficção" },
        { id: "2", nome: "Body" },
        { id: "3", nome: "Mind & Spirit" },
        { id: "4", nome: "Family & Relationships" },
        { id: "5", nome: "Reading Level-grade 12" },
        { id: "6", nome: "Collectionid:bannedbooks" },
        { id: "7", nome: "Horror Tales" },
        { id: "8", nome: "Pantanal" },
        { id: "9", nome: "Negócios" },
      ],
      ["8"],
    );
    expect(plano.trocar).toEqual([
      { id: "3", nome: "Mind & Spirit", para: "Espiritualidade" },
      { id: "4", nome: "Family & Relationships", para: "Família e Relacionamentos" },
      { id: "7", nome: "Horror Tales", para: "Terror" },
    ]);
    expect(plano.remover.map((g) => g.nome)).toEqual(["Body", "Reading Level-grade 12", "Collectionid:bannedbooks"]);
  });

  it("todo gênero da lista sobrevive à limpeza", () => {
    const plano = planoDeLimpezaDeGeneros(NOMES_DOS_GENEROS.map((nome, i) => ({ id: String(i), nome })));
    expect(plano).toEqual({ trocar: [], remover: [] });
  });
});

describe("nota de qualidade", () => {
  it("soma os mesmos pesos da view admin_obras_qualidade", () => {
    const tudo = { titulo: true, sinopse: true, capa: true, idioma: true, ano: true, generos: true };
    expect(notaDaObra(tudo)).toBe(100);
    expect(notaDaObra({ ...tudo, generos: false, sinopse: false })).toBe(50);
    expect(faixaDaNota(100)).toBe("excelente");
    expect(faixaDaNota(75)).toBe("bom");
    expect(faixaDaNota(50)).toBe("regular");
    expect(faixaDaNota(45)).toBe("ruim");
  });
});

describe("títulos e autores", () => {
  it("ignora acento, pontuação e artigo inicial", () => {
    expect(semelhancaDeTitulo("O Alienista", "Alienista")).toBe(1);
    expect(semelhancaDeTitulo("Memórias Póstumas de Brás Cubas", "memorias postumas de bras cubas")).toBe(1);
  });

  it("aceita subtítulo só de um lado, mas separa volumes de uma série", () => {
    expect(semelhancaDeTitulo("Sapiens", "Sapiens: Uma breve história da humanidade")).toBe(0.9);
    expect(semelhancaDeTitulo("O Senhor dos Anéis: A Sociedade do Anel", "O Senhor dos Anéis: As Duas Torres")).toBeLessThan(0.8);
    expect(semelhancaDeTitulo("Dom Casmurro", "Quincas Borba")).toBe(0);
  });

  it("reconhece o mesmo autor com iniciais ou nomes a mais", () => {
    expect(mesmoAutor(["Machado de Assis"], ["Joaquim Maria Machado de Assis"])).toBe(true);
    expect(mesmoAutor(["J. R. R. Tolkien"], ["John Ronald Reuel Tolkien"])).toBe(true);
    expect(mesmoAutor(["Machado de Assis"], ["José de Alencar"])).toBe(false);
    expect(mesmoAutor([], ["Machado de Assis"])).toBe(false);
  });

  it("separa texto em português de texto em inglês", () => {
    expect(pareceEmPortugues(SINOPSE_PT)).toBe(true);
    expect(pareceEmPortugues(SINOPSE_EN)).toBe(false);
  });
});

describe("gêneros", () => {
  it("traduz as categorias conhecidas e põe os genéricos por último", () => {
    expect(generosConhecidos(["Fiction / Fantasy / Epic"])).toEqual(["Fantasia", "Épico", "Ficção"]);
    expect(generosConhecidos(["Body, Mind & Spirit"])).toEqual(["Espiritualidade"]);
    expect(generosConhecidos(["Biography & Autobiography", "Self-Help"])).toEqual(["Biografia", "Autoajuda"]);
    expect(generosConhecidos(["ficção científica", "romance"])).toEqual(["Ficção Científica", "Romance"]);
  });

  it("descarta marcações e assuntos soltos do Open Library", () => {
    expect(
      generosConhecidos(["Reading Level-Grade 7", "collectionID:bannedbooks", "New York Times bestseller", "Friendship", "Fiction, fantasy, general"]),
    ).toEqual(["Fantasia", "Ficção"]);
    expect(generosConhecidos(null)).toEqual([]);
  });

  it("limita a quantidade e não repete", () => {
    expect(generosConhecidos(["Fantasy", "fantasy fiction", "Horror", "Humor", "Poetry"])).toEqual(["Fantasia", "Terror", "Humor"]);
  });

  it("gera o mesmo slug dos gêneros que já existem", () => {
    expect(slugDoGenero("Ficção Científica")).toBe("ficcao-cientifica");
    expect(slugDoGenero("Família e Relacionamentos")).toBe("familia-e-relacionamentos");
  });
});

describe("Google Books", () => {
  const volume = (info: Record<string, unknown>) => ({
    id: "g1",
    volumeInfo: {
      title: "Dom Casmurro",
      authors: ["Machado de Assis"],
      language: "pt-BR",
      description: `<p>${SINOPSE_PT}</p>`,
      categories: ["Fiction"],
      pageCount: 256,
      publisher: "Penguin-Companhia",
      imageLinks: { thumbnail: "http://books.google.com/capa?id=g1&edge=curl" },
      industryIdentifiers: [{ type: "ISBN_13", identifier: "9788535914849" }],
      ...info,
    },
  });

  it("consulta pelo ISBN ou, sem ele, pelo título e pelo autor em português", () => {
    expect(urlDoGoogle(comIsbn, "CHAVE")).toContain("q=isbn%3A9788535914849");
    expect(urlDoGoogle(comIsbn, "CHAVE")).toContain("key=CHAVE");
    const porTitulo = decodeURIComponent(urlDoGoogle(semIsbn).replace(/\+/g, " "));
    expect(porTitulo).toContain('intitle:"Dom Casmurro" inauthor:"Machado de Assis"');
    expect(porTitulo).toContain("langRestrict=pt");
  });

  it("pelo ISBN, traz gênero, sinopse, capa em https e páginas", () => {
    expect(achadoDoGoogle({ items: [volume({})] }, comIsbn)).toEqual({
      generos: ["Ficção"],
      sinopse: SINOPSE_PT,
      capa: "https://books.google.com/capa?id=g1",
      paginas: 256,
      autores: ["Machado de Assis"],
      isbn: null,
      editora: "Penguin-Companhia",
      id_externo: "g1",
    });
  });

  it("pelo ISBN, ignora volume de outro ISBN", () => {
    const outro = volume({ industryIdentifiers: [{ type: "ISBN_13", identifier: "9780000000002" }] });
    expect(achadoDoGoogle({ items: [outro] }, comIsbn)).toBeNull();
  });

  it("pelo título, exige português, mesmo título e mesmo autor, e não traz páginas", () => {
    expect(achadoDoGoogle({ items: [volume({ language: "en" })] }, semIsbn)).toBeNull();
    expect(achadoDoGoogle({ items: [volume({ title: "Quincas Borba" })] }, semIsbn)).toBeNull();
    expect(achadoDoGoogle({ items: [volume({ authors: ["José de Alencar"] })] }, semIsbn)).toBeNull();
    const achado = achadoDoGoogle({ items: [volume({ title: "Quincas Borba" }), volume({})] }, semIsbn);
    expect(achado?.generos).toEqual(["Ficção"]);
    expect(achado?.paginas).toBeNull();
    expect(achado?.autores).toEqual([]);
  });

  it("pelo título, traz o ISBN-13 da edição em português e a editora dela", () => {
    const achado = achadoDoGoogle({ items: [volume({})] }, semIsbn);
    expect(achado?.isbn).toBe("9788535914849");
    expect(achado?.editora).toBe("Penguin-Companhia");
    const semValido = volume({ industryIdentifiers: [{ type: "ISBN_10", identifier: "8535914846" }, { type: "ISBN_13", identifier: "9788535914840" }] });
    expect(achadoDoGoogle({ items: [semValido] }, semIsbn)?.isbn).toBeNull();
  });

  it("descarta sinopse em inglês", () => {
    expect(achadoDoGoogle({ items: [volume({ description: SINOPSE_EN })] }, comIsbn)?.sinopse).toBeNull();
    expect(achadoDoGoogle({}, comIsbn)).toBeNull();
  });
});

describe("Open Library", () => {
  const doc = { key: "/works/OL1W", title: "Dom Casmurro", author_name: ["Machado de Assis"], first_publish_year: 1899, subject: ["Brazilian fiction", "Jealousy"], cover_i: 123 };

  it("busca pelo ISBN ou pelo título e autor", () => {
    expect(urlDoOpenLibrary(comIsbn)).toContain("q=isbn%3A9788535914849");
    expect(urlDoOpenLibrary(semIsbn)).toContain("title=Dom+Casmurro");
    expect(urlDoOpenLibrary(semIsbn)).toContain("author=Machado+de+Assis");
  });

  it("traz o ano da primeira publicação, os gêneros conhecidos e a capa da obra", () => {
    expect(achadoDoOpenLibrary({ docs: [doc] }, comIsbn)).toEqual({
      achado: { generos: ["Literatura Brasileira"], ano: 1899, autores: ["Machado de Assis"], id_externo: "/works/OL1W" },
      obra: "/works/OL1W",
      capaId: 123,
    });
  });

  it("sem ISBN, confere título e autor", () => {
    expect(achadoDoOpenLibrary({ docs: [{ ...doc, author_name: ["José de Alencar"] }] }, semIsbn)).toBeNull();
    expect(achadoDoOpenLibrary({ docs: [{ ...doc, title: "Helena" }, doc] }, semIsbn)?.achado.ano).toBe(1899);
    expect(achadoDoOpenLibrary({ docs: [] }, semIsbn)).toBeNull();
  });

  it("só aceita sinopse em português e corta a origem colada no fim", () => {
    expect(sinopseDoOpenLibrary({ description: { value: `${SINOPSE_PT}\n\n([source][1])` } })).toBe(SINOPSE_PT);
    expect(sinopseDoOpenLibrary({ description: SINOPSE_EN })).toBeNull();
    expect(sinopseDoOpenLibrary({})).toBeNull();
  });
});

describe("Wikipedia", () => {
  const item = (id: string) => ({ mainsnak: { datavalue: { value: { "entity-type": "item", id } } } });
  const entidade = {
    id: "Q1",
    labels: { pt: { value: "Dom Casmurro" }, en: { value: "Dom Casmurro" } },
    aliases: {},
    claims: {
      P31: [item("Q7725634")],
      P50: [item("Q311145")],
      P136: [item("Q8261")],
      P577: [{ mainsnak: { datavalue: { value: { time: "+1899-00-00T00:00:00Z" } } } }, { mainsnak: { datavalue: { value: { time: "+1900-01-01T00:00:00Z" } } } }],
    },
    sitelinks: { ptwiki: { title: "Dom Casmurro" } },
  };
  const rotulos = { Q311145: "Machado de Assis", Q8261: "romance" };

  it("lê título, autor, gênero, ano mais antigo e a página em português", () => {
    expect(candidatoDaEntidade(entidade)).toEqual({
      qid: "Q1",
      titulos: ["Dom Casmurro"],
      ehLivro: true,
      autores: ["Q311145"],
      generos: ["Q8261"],
      ano: 1899,
      idioma: null,
      paginaPt: "Dom Casmurro",
    });
    expect(candidatoDaEntidade({ id: "Q2", missing: "" })).toBeNull();
  });

  it("lê o idioma original e desconfia de item de edição ou com idiomas misturados", () => {
    const com = (claims: Record<string, unknown>) => candidatoDaEntidade({ ...entidade, claims: { ...entidade.claims, ...claims } })?.idioma;
    expect(com({ P407: [item("Q5146")] })).toBe("pt");
    expect(com({ P407: [item("Q750553")] })).toBe("pt");
    expect(com({ P407: [item("Q1860")] })).toBe("en");
    // P364 (idioma original) vale mais que P407 (idioma da obra).
    expect(com({ P364: [item("Q150")], P407: [item("Q5146")] })).toBe("fr");
    expect(com({ P407: [item("Q1860"), item("Q5146")] })).toBeNull();
    expect(com({ P407: [item("Q999999999")] })).toBeNull();
    // P629: o item é uma tradução, e o idioma é o dela.
    expect(com({ P407: [item("Q5146")], P629: [item("Q42")] })).toBeNull();
  });

  it("aceita o candidato quando título e autor conferem", () => {
    const c = candidatoDaEntidade(entidade)!;
    expect(pontuarCandidato(comIsbn, c, rotulos)).toBe(90);
    expect(escolherCandidato(comIsbn, [c], rotulos)?.qid).toBe("Q1");
  });

  it("recusa autor diferente, e título igual sem autor nem ano", () => {
    const c = candidatoDaEntidade(entidade)!;
    expect(pontuarCandidato({ ...comIsbn, autores: ["José de Alencar"] }, c, rotulos)).toBe(0);
    expect(escolherCandidato({ ...comIsbn, autores: [] }, [c], rotulos)).toBeNull();
    expect(escolherCandidato({ ...comIsbn, autores: [], ano: 1899 }, [c], rotulos)?.qid).toBe("Q1");
  });

  it("recusa o que não é livro quando só o título bate", () => {
    const filme = candidatoDaEntidade({ ...entidade, claims: { P31: [item("Q11424")] } })!;
    expect(escolherCandidato(comIsbn, [filme], rotulos)).toBeNull();
  });

  it("lê os rótulos e o resumo do artigo", () => {
    expect(rotulosDasEntidades({ entities: { Q8261: { labels: { pt: { value: "romance" } } }, Q9: { labels: { en: { value: "essay" } } } } })).toEqual({
      Q8261: "romance",
      Q9: "essay",
    });
    expect(sinopseDaWikipedia({ type: "standard", extract: SINOPSE_PT })).toBe(SINOPSE_PT);
    expect(sinopseDaWikipedia({ type: "disambiguation", extract: SINOPSE_PT })).toBeNull();
    expect(sinopseDaWikipedia({ type: "standard", extract: "Curto." })).toBeNull();
  });
});
