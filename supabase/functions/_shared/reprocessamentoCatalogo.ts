// Reprocessamento do catálogo (docs/reprocessamento-catalogo.md). Lógica pura,
// sem dependências: roda no Deno (Edge Function reprocessar-catalogo) e nos
// testes do app (src/lib/reprocessamentoCatalogo.test.ts).
//
// Cada obra passa pelas fontes em ordem fixa: Google Books, Open Library e
// Wikipedia. Uma fonte só é consultada se ainda falta algo que ela pode trazer,
// e só preenche campo vazio: nada que já está no catálogo é trocado.

import { capaDoGoogle, limparSinopse } from "./importacaoAcervo.ts";

export type Lacuna =
  | "sem_genero"
  | "sem_sinopse"
  | "sem_capa"
  | "sem_ano"
  | "sem_paginas"
  | "sem_autor"
  | "sem_isbn"
  | "idioma_nao_conferido";
export type Campo = "generos" | "sinopse" | "capa" | "ano" | "paginas" | "autores" | "isbn" | "idioma";
export type Fonte = "google_books" | "open_library" | "wikipedia";
export type Faixa = "excelente" | "bom" | "regular" | "ruim";

export const LACUNAS: Lacuna[] = [
  "sem_genero",
  "sem_sinopse",
  "sem_capa",
  "sem_ano",
  "sem_paginas",
  "sem_autor",
  "sem_isbn",
  "idioma_nao_conferido",
];
export const CAMPOS: Campo[] = ["generos", "sinopse", "capa", "ano", "paginas", "autores", "isbn", "idioma"];
/** A ordem em que as fontes são consultadas. */
export const FONTES: Fonte[] = ["google_books", "open_library", "wikipedia"];
export const FAIXAS: Faixa[] = ["ruim", "regular", "bom", "excelente"];

export const CAMPO_DA_LACUNA: Record<Lacuna, Campo> = {
  sem_genero: "generos",
  sem_sinopse: "sinopse",
  sem_capa: "capa",
  sem_ano: "ano",
  sem_paginas: "paginas",
  sem_autor: "autores",
  sem_isbn: "isbn",
  idioma_nao_conferido: "idioma",
};

/**
 * O que cada fonte pode trazer. O Google Books não dá o ano da obra (o ano
 * dele é o da edição) e a Wikipedia não dá capa nem páginas. O ISBN só vem do
 * Google Books, que devolve uma edição em português; o idioma original só vem
 * da Wikipedia (Wikidata).
 */
export const CAMPOS_DA_FONTE: Record<Fonte, Campo[]> = {
  google_books: ["generos", "sinopse", "capa", "paginas", "autores", "isbn"],
  open_library: ["generos", "sinopse", "capa", "ano", "paginas", "autores"],
  wikipedia: ["generos", "sinopse", "ano", "idioma"],
};

/** Peso de cada campo na nota de qualidade (o mesmo da view admin_obras_qualidade). */
export const PESOS_DA_NOTA = { titulo: 10, sinopse: 25, capa: 20, idioma: 10, ano: 10, generos: 25 } as const;

export function notaDaObra(tem: Record<keyof typeof PESOS_DA_NOTA, boolean>): number {
  return (Object.keys(PESOS_DA_NOTA) as (keyof typeof PESOS_DA_NOTA)[]).reduce(
    (soma, campo) => soma + (tem[campo] ? PESOS_DA_NOTA[campo] : 0),
    0,
  );
}

export function faixaDaNota(nota: number): Faixa {
  if (nota >= 90) return "excelente";
  if (nota >= 70) return "bom";
  if (nota >= 50) return "regular";
  return "ruim";
}

export const SINOPSE_MINIMA = 80;

export interface ObraAlvo {
  titulo: string;
  autores: string[];
  /** ISBN-13 de uma edição da obra, quando há. */
  isbn: string | null;
  ano: number | null;
}

/** O que uma fonte trouxe para a obra. */
export interface Achado {
  generos?: string[];
  sinopse?: string | null;
  capa?: string | null;
  ano?: number | null;
  paginas?: number | null;
  autores?: string[];
  /** ISBN-13 de uma edição em português. */
  isbn?: string | null;
  /** Idioma original: "pt" quando é português, ou o código do idioma ("en", "fr"). */
  idioma?: string | null;
  editora?: string | null;
  id_externo?: string | null;
}

// ── Pedido ──

const somenteConhecidos = <T extends string>(valores: unknown, conhecidos: T[]): T[] => {
  const lista = Array.isArray(valores) ? valores.map(String) : [];
  return conhecidos.filter((c) => lista.includes(c));
};

/** Fontes válidas, sempre na ordem de consulta. */
export const ordenarFontes = (fontes: unknown): Fonte[] => somenteConhecidos(fontes, FONTES);
export const lerLacunas = (lacunas: unknown): Lacuna[] => somenteConhecidos(lacunas, LACUNAS);
export const lerFaixas = (faixas: unknown): Faixa[] => somenteConhecidos(faixas, FAIXAS);

export interface PedidoDeReprocessamento {
  lacunas: string[];
  faixas: string[];
  fontes: string[];
  pularRecentes: boolean;
}

/** Primeiro problema do pedido, ou null quando dá para começar. */
export function validarPedido(p: Pick<PedidoDeReprocessamento, "lacunas" | "fontes">): string | null {
  const lacunas = lerLacunas(p.lacunas);
  if (!lacunas.length) return "Escolha pelo menos uma coisa para melhorar.";
  const fontes = ordenarFontes(p.fontes);
  if (!fontes.length) return "Escolha pelo menos uma fonte.";
  const campos = lacunas.map((l) => CAMPO_DA_LACUNA[l]);
  const cobertos = new Set(fontes.flatMap((f) => CAMPOS_DA_FONTE[f]));
  const descobertos = campos.filter((c) => !cobertos.has(c));
  if (descobertos.length === campos.length) return "As fontes escolhidas não trazem o que você quer melhorar.";
  return null;
}

type ObraParaAFonte = Pick<ObraAlvo, "isbn"> & { autores?: string[] };

/**
 * Campos que a fonte pode trazer para esta obra.
 * - Páginas e autor só valem quando a consulta é pelo ISBN: a busca por título
 *   pode cair em outra edição ou em outro livro com o mesmo nome.
 * - O ISBN só é buscado para obra que não tem ISBN e tem autor: sem autor, o
 *   título sozinho não garante que é o mesmo livro.
 */
export function camposQueAFonteTraz(fonte: Fonte, obra: ObraParaAFonte): Campo[] {
  return CAMPOS_DA_FONTE[fonte].filter((c) => {
    if (c === "paginas" || c === "autores") return !!obra.isbn;
    if (c === "isbn") return !obra.isbn && (obra.autores?.length ?? 0) > 0;
    return true;
  });
}

/** Vale consultar a fonte? Só se ela pode trazer algo que foi pedido e ainda falta. */
export function fonteAjuda(fonte: Fonte, procurando: Campo[], obra: ObraParaAFonte): boolean {
  const traz = camposQueAFonteTraz(fonte, obra);
  return procurando.some((c) => traz.includes(c));
}

/** Do que a fonte trouxe, só o que está em falta e tem valor que presta. */
export function aproveitar(emFalta: Campo[], achado: Achado | null, anoAtual = new Date().getFullYear()): Achado {
  const util: Achado = {};
  if (!achado) return util;
  const falta = (c: Campo) => emFalta.includes(c);
  if (falta("generos") && achado.generos?.length) util.generos = achado.generos;
  if (falta("sinopse") && achado.sinopse && achado.sinopse.trim().length >= SINOPSE_MINIMA) util.sinopse = achado.sinopse.trim();
  if (falta("capa") && achado.capa && /^https:\/\//.test(achado.capa)) util.capa = achado.capa;
  if (falta("ano") && Number.isInteger(achado.ano) && achado.ano! > 0 && achado.ano! <= anoAtual) util.ano = achado.ano;
  if (falta("paginas") && Number.isInteger(achado.paginas) && achado.paginas! >= 10) util.paginas = achado.paginas;
  if (falta("autores")) {
    const nomes = nomesDeAutor(achado.autores);
    if (nomes.length) util.autores = nomes;
  }
  if (falta("isbn") && isbn13Valido(achado.isbn)) util.isbn = achado.isbn;
  if (falta("idioma") && achado.idioma && /^[a-z]{2,3}$/.test(achado.idioma)) util.idioma = achado.idioma;
  return util;
}

/**
 * Nomes de autor que prestam: nome e sobrenome, sem repetir, no máximo três.
 * As fontes às vezes trazem só o sobrenome ("Dispenza"), que não serve de cadastro.
 */
export function nomesDeAutor(brutos: unknown): string[] {
  const lista = Array.isArray(brutos) ? brutos : [];
  const nomes: string[] = [];
  for (const bruto of lista) {
    const nome = typeof bruto === "string" ? bruto.replace(/\s+/g, " ").trim() : "";
    if (nome.length > 120 || !/\S\s\S/.test(nome) || !/\p{L}{2}/u.test(nome)) continue;
    if (!nomes.some((n) => n.toLowerCase() === nome.toLowerCase())) nomes.push(nome);
  }
  return nomes.slice(0, 3);
}

/** ISBN-13 de livro (prefixo 978 ou 979) com o dígito verificador certo. */
export function isbn13Valido(isbn: unknown): isbn is string {
  if (typeof isbn !== "string" || !/^97[89]\d{10}$/.test(isbn)) return false;
  const soma = [...isbn].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return soma % 10 === 0;
}

export const camposDoAchado = (a: Achado): Campo[] => CAMPOS.filter((c) => a[c] !== undefined && a[c] !== null);

// ── Texto ──

const semAcento = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const soLetras = (t: string) => semAcento(t).replace(/[^a-z0-9]+/g, " ").trim();
const ARTIGO_INICIAL = /^(o|a|os|as|um|uma|the|an) /;
const semArtigo = (t: string) => t.replace(ARTIGO_INICIAL, "");

function jaccard(a: string, b: string): number {
  const x = new Set(a.split(" ").filter(Boolean));
  const y = new Set(b.split(" ").filter(Boolean));
  if (!x.size || !y.size) return 0;
  const comuns = [...x].filter((p) => y.has(p)).length;
  return comuns / new Set([...x, ...y]).size;
}

function partesDoTitulo(titulo: string) {
  const [principal, ...resto] = String(titulo ?? "").split(/[:([]| - | – /);
  return {
    principal: semArtigo(soLetras(principal)),
    completo: semArtigo(soLetras(titulo)),
    temSubtitulo: soLetras(resto.join(" ")).length > 0,
  };
}

/** A partir de quanto dois títulos são tratados como o mesmo livro. */
export const TITULO_MINIMO = 0.8;

/**
 * De 0 a 1. Ignora acento, pontuação e artigo inicial. Quando só um dos lados
 * tem subtítulo, o título principal igual já vale; quando os dois têm, os
 * subtítulos também precisam bater (volumes diferentes de uma mesma série).
 */
export function semelhancaDeTitulo(a: string, b: string): number {
  const x = partesDoTitulo(a);
  const y = partesDoTitulo(b);
  if (!x.completo || !y.completo) return 0;
  if (x.completo === y.completo) return 1;
  if (x.temSubtitulo && y.temSubtitulo) return jaccard(x.completo, y.completo);
  if (x.principal && x.principal === y.principal) return 0.9;
  return jaccard(x.completo, y.completo);
}

/** Algum autor da obra aparece entre os autores achados? Aceita iniciais e nomes do meio a mais. */
export function mesmoAutor(daObra: string[], achados: string[]): boolean {
  const nomes = (lista: string[]) => lista.map((n) => soLetras(n)).filter(Boolean);
  return nomes(daObra).some((a) =>
    nomes(achados).some((b) => {
      if (a === b || jaccard(a, b) >= 0.5) return true;
      const pa = a.split(" ");
      const pb = b.split(" ");
      return pa[pa.length - 1] === pb[pb.length - 1] && pa[0][0] === pb[0][0];
    }),
  );
}

const PALAVRAS_PT = new Set(["de", "que", "nao", "uma", "um", "para", "com", "os", "da", "em", "e", "na", "dos", "das", "seu", "sua", "mais", "por", "como", "ao", "se", "sobre", "entre", "pela", "pelo", "sao", "foi", "ou"]);
const PALAVRAS_EN = new Set(["the", "and", "of", "to", "in", "is", "that", "with", "his", "her", "for", "was", "on", "by", "this", "from", "it", "an", "are", "who", "their", "has"]);

/** O texto parece português? O Open Library guarda muita sinopse em inglês. */
export function pareceEmPortugues(texto: string): boolean {
  let pt = 0;
  let en = 0;
  for (const palavra of soLetras(texto).split(" ")) {
    if (PALAVRAS_PT.has(palavra)) pt++;
    else if (PALAVRAS_EN.has(palavra)) en++;
  }
  return pt >= 3 && pt > en * 2;
}

/** Sinopse limpa, em português e com tamanho mínimo; senão, null. */
export function sinopseAproveitavel(texto: unknown): string | null {
  const limpa = limparSinopse(texto);
  if (limpa.length < SINOPSE_MINIMA || !pareceEmPortugues(limpa)) return null;
  return limpa;
}

// ── Gêneros ──
// As fontes devolvem categorias em inglês, assuntos soltos e marcações internas
// ("Reading Level-grade 7", "collectionID:..."). Só entra o que está nesta
// lista, já com o nome em português usado no catálogo.

const GENEROS: [string, string[]][] = [
  ["Fantasia", ["fantasy", "fantasy fiction", "fantasia", "literatura fantastica", "alta fantasia", "high fantasy", "epic fantasy"]],
  ["Ficção Científica", ["science fiction", "sci fi", "ficcao cientifica"]],
  ["Distopia", ["dystopia", "dystopias", "dystopian fiction", "distopia", "ficcao distopica"]],
  ["Suspense", ["thriller", "thrillers", "suspense", "suspense fiction", "psychological thriller"]],
  ["Mistério", ["mystery", "mystery fiction", "mystery and detective", "misterio"]],
  ["Policial", ["detective and mystery stories", "crime fiction", "detective fiction", "romance policial", "ficcao policial", "literatura policial"]],
  ["Terror", ["horror", "horror fiction", "horror tales", "horror stories", "terror", "literatura de horror"]],
  ["Aventura", ["adventure", "adventure stories", "adventure fiction", "action and adventure", "aventura", "romance de aventura"]],
  ["Ficção Histórica", ["historical fiction", "ficcao historica", "romance historico"]],
  ["Realismo Mágico", ["magic realism", "magical realism", "realismo magico"]],
  ["Romance", ["romance", "romances", "love stories", "romance fiction", "novel", "novels"]],
  ["Novela", ["novella", "novela"]],
  ["Contos", ["short stories", "short story", "contos", "conto"]],
  ["Crônicas", ["cronicas", "cronica"]],
  ["Poesia", ["poetry", "poesia", "poems", "poema"]],
  ["Drama", ["drama", "plays", "theater", "teatro", "dramaturgia", "peca de teatro"]],
  ["Humor", ["humor", "humour", "comedy", "humorous fiction", "humorous stories", "comedia"]],
  ["Sátira", ["satire", "satira"]],
  ["Quadrinhos", ["comics and graphic novels", "comics", "graphic novels", "graphic novel", "quadrinhos", "historia em quadrinhos", "banda desenhada", "manga"]],
  ["Clássicos", ["classics", "classic literature", "classicos"]],
  ["Épico", ["epic", "epic literature", "epic poetry", "epopeia", "poesia epica"]],
  ["Jovem Adulto", ["young adult", "young adult fiction", "young adult nonfiction", "jovem adulto"]],
  ["Infantojuvenil", ["juvenile fiction", "juvenile nonfiction", "juvenile literature", "juvenile", "infantojuvenil", "literatura infantojuvenil", "literatura juvenil"]],
  ["Infantil", ["children", "childrens books", "children s books", "childrens literature", "children s literature", "childrens stories", "children s stories", "picture books", "literatura infantil", "infantil"]],
  ["Literatura Brasileira", ["brazilian literature", "brazilian fiction", "literatura brasileira"]],
  ["Literatura Portuguesa", ["portuguese literature", "portuguese fiction", "literatura portuguesa"]],
  ["Ensaios", ["essays", "essay", "ensaio", "ensaios"]],
  ["Biografia", ["biography", "biographies", "autobiography", "biography and autobiography", "biografia", "autobiografia"]],
  ["Memórias", ["memoir", "memoirs", "personal memoirs", "memorias", "livro de memorias"]],
  ["História", ["history", "historia", "world history"]],
  ["Filosofia", ["philosophy", "filosofia"]],
  ["Psicologia", ["psychology", "psicologia"]],
  ["Autoajuda", ["self help", "self help techniques", "self improvement", "personal development", "self actualization psychology", "autoajuda", "auto ajuda", "desenvolvimento pessoal"]],
  ["Negócios", ["business and economics", "business", "management", "leadership", "entrepreneurship", "negocios", "administracao", "lideranca", "empreendedorismo"]],
  ["Economia", ["economics", "economia"]],
  ["Finanças", ["finance", "personal finance", "financas", "financas pessoais"]],
  ["Política", ["political science", "politics", "politics and government", "politica"]],
  ["Ciências Sociais", ["social science", "social sciences", "ciencias sociais"]],
  ["Sociologia", ["sociology", "sociologia"]],
  ["Antropologia", ["anthropology", "antropologia"]],
  ["Educação", ["education", "educacao", "pedagogia"]],
  ["Religião", ["religion", "religiao", "bibles", "christianity", "christian life", "theology", "cristianismo", "teologia"]],
  ["Espiritualidade", ["body mind and spirit", "mind and spirit", "spirituality", "spiritual life", "espiritualidade"]],
  ["Espiritismo", ["spiritualism", "spiritism", "espiritismo"]],
  ["Esoterismo", ["occultism", "esotericism", "esoterismo", "ocultismo"]],
  ["Maçonaria", ["freemasonry", "freemasons", "maconaria"]],
  ["Ciência", ["science", "popular science", "ciencia", "divulgacao cientifica"]],
  ["Tecnologia", ["computers", "technology", "technology and engineering", "tecnologia"]],
  ["Matemática", ["mathematics", "matematica"]],
  ["Medicina", ["medical", "medicine", "medicina"]],
  ["Saúde", ["health and fitness", "health", "fitness", "saude"]],
  ["Direito", ["law", "direito"]],
  ["Arte", ["art", "arts", "arte"]],
  ["Artes Cênicas", ["performing arts", "artes cenicas"]],
  ["Música", ["music", "musica"]],
  ["Culinária", ["cooking", "cookbooks", "culinaria", "gastronomia"]],
  ["Viagem", ["travel", "viagem", "literatura de viagem"]],
  ["Esportes", ["sports and recreation", "sports", "esportes"]],
  ["Família e Relacionamentos", ["family and relationships", "parenting", "familia e relacionamentos"]],
  ["Natureza", ["nature", "natureza"]],
  ["Linguagem", ["language arts and disciplines", "linguistics", "linguistica", "linguagem"]],
  ["Crítica Literária", ["literary criticism", "critica literaria"]],
  ["Jornalismo", ["journalism", "jornalismo"]],
  ["Crimes Reais", ["true crime", "crimes reais"]],
  ["Referência", ["reference", "referencia"]],
  // Os três de baixo são genéricos: só entram se sobrar vaga depois dos específicos.
  ["Literatura", ["literature", "literary collections", "literary fiction", "literatura"]],
  ["Ficção", ["fiction", "general fiction", "ficcao"]],
  ["Não Ficção", ["nonfiction", "non fiction", "nao ficcao"]],
];
const GENERICOS = new Set(["Literatura", "Ficção", "Não Ficção"]);
const GENERO_POR_CHAVE = new Map<string, string>();
for (const [nome, chaves] of GENEROS) for (const chave of chaves) GENERO_POR_CHAVE.set(chave, nome);

const chaveDoGenero = (bruto: string) => soLetras(bruto.replace(/&/g, " and ").replace(/'/g, ""));

/**
 * Gêneros conhecidos entre as categorias da fonte, com o nome do catálogo, sem
 * repetir e no máximo `maximo`. "Fiction / Fantasy / Epic" vira Fantasia, Épico
 * e Ficção; o que não está na lista é descartado.
 */
export function generosConhecidos(brutos: unknown, maximo = 3): string[] {
  const lista = Array.isArray(brutos) ? brutos : brutos ? [brutos] : [];
  const achados: string[] = [];
  const incluir = (texto: string) => {
    const nome = GENERO_POR_CHAVE.get(chaveDoGenero(texto));
    if (nome && !achados.includes(nome)) achados.push(nome);
    return !!nome;
  };
  for (const item of lista) {
    if (typeof item !== "string" || !item.trim()) continue;
    if (incluir(item)) continue;
    const porBarra = item.split(/\/|>|--/).map((p) => p.trim()).filter(Boolean);
    const partes = porBarra.length > 1 ? porBarra : item.split(",").map((p) => p.trim()).filter(Boolean);
    if (partes.length > 1) partes.forEach(incluir);
  }
  const especificos = achados.filter((g) => !GENERICOS.has(g));
  const genericos = achados.filter((g) => GENERICOS.has(g));
  return [...especificos, ...genericos].slice(0, maximo);
}

/** Nomes dos gêneros do catálogo, como aparecem para o leitor. */
export const NOMES_DOS_GENEROS: string[] = GENEROS.map(([nome]) => nome);

export interface PlanoDeLimpezaDeGeneros {
  /** Gênero fora da lista que tem equivalente: as obras passam para o gênero certo. */
  trocar: { id: string; nome: string; para: string }[];
  /** Gênero fora da lista e sem equivalente: é apagado. */
  remover: { id: string; nome: string }[];
}

/**
 * Separa os gêneros que entraram sem filtro ("Body", "Reading Level-grade 12").
 * Fica como está o gênero da lista e o que algum leitor marcou como interesse.
 */
export function planoDeLimpezaDeGeneros(generos: { id: string; nome: string }[], protegidos: string[] = []): PlanoDeLimpezaDeGeneros {
  const daLista = new Set(NOMES_DOS_GENEROS);
  const intocaveis = new Set(protegidos);
  const plano: PlanoDeLimpezaDeGeneros = { trocar: [], remover: [] };
  for (const g of generos) {
    if (daLista.has(g.nome) || intocaveis.has(g.id)) continue;
    const para = generosConhecidos([g.nome], 1)[0];
    if (para) plano.trocar.push({ id: g.id, nome: g.nome, para });
    else plano.remover.push({ id: g.id, nome: g.nome });
  }
  return plano;
}

export function slugDoGenero(nome: string): string {
  return semAcento(nome).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

// ── Google Books ──

const entreAspas = (t: string) => `"${t.replace(/"/g, "").trim()}"`;

/** Consulta pelo ISBN; sem ISBN, pelo título e pelo autor, só em português. */
export function urlDoGoogle(obra: ObraAlvo, chave?: string | null): string {
  const params = new URLSearchParams();
  if (obra.isbn) {
    params.set("q", `isbn:${obra.isbn}`);
  } else {
    const partes = [`intitle:${entreAspas(obra.titulo.split(/[:(]/)[0])}`];
    if (obra.autores[0]) partes.push(`inauthor:${entreAspas(obra.autores[0])}`);
    params.set("q", partes.join(" "));
    params.set("langRestrict", "pt");
    params.set("printType", "books");
    params.set("maxResults", "5");
  }
  if (chave) params.set("key", chave);
  return `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;
}

/**
 * Lê a resposta do Google Books. Pelo ISBN, vale o volume com aquele ISBN.
 * Pelo título, só vale volume em português com o mesmo título e, se a obra
 * tem autor, o mesmo autor. O autor só é aproveitado na consulta pelo ISBN; o
 * ISBN, só na consulta pelo título.
 */
export function achadoDoGoogle(resposta: unknown, obra: ObraAlvo): Achado | null {
  const itens = ((resposta ?? {}) as Record<string, unknown>).items;
  if (!Array.isArray(itens)) return null;
  for (const item of itens as Record<string, unknown>[]) {
    const info = (item?.volumeInfo ?? {}) as Record<string, unknown>;
    if (obra.isbn) {
      const ids = Array.isArray(info.industryIdentifiers) ? (info.industryIdentifiers as Record<string, unknown>[]) : [];
      if (ids.length && !ids.some((x) => String(x?.identifier ?? "").replace(/[^0-9Xx]/g, "") === obra.isbn)) continue;
    } else {
      if (!String(info.language ?? "").toLowerCase().startsWith("pt")) continue;
      const titulos = [String(info.title ?? ""), [info.title, info.subtitle].filter(Boolean).join(": ")];
      if (Math.max(...titulos.map((t) => semelhancaDeTitulo(obra.titulo, t))) < TITULO_MINIMO) continue;
      const autores = Array.isArray(info.authors) ? info.authors.map(String) : [];
      if (obra.autores.length && !mesmoAutor(obra.autores, autores)) continue;
    }
    const paginas = Number(info.pageCount);
    const isbn13 = (Array.isArray(info.industryIdentifiers) ? (info.industryIdentifiers as Record<string, unknown>[]) : [])
      .filter((x) => x?.type === "ISBN_13")
      .map((x) => String(x?.identifier ?? "").replace(/[^0-9]/g, ""))
      .find(isbn13Valido);
    return {
      generos: generosConhecidos(info.categories),
      sinopse: sinopseAproveitavel(info.description),
      capa: capaDoGoogle(info.imageLinks),
      paginas: obra.isbn && Number.isInteger(paginas) && paginas > 0 ? paginas : null,
      autores: obra.isbn ? nomesDeAutor(info.authors) : [],
      isbn: obra.isbn ? null : isbn13 ?? null,
      editora: String(info.publisher ?? "").trim() || null,
      id_externo: typeof item.id === "string" ? item.id : null,
    };
  }
  return null;
}

// ── Open Library ──

const CAMPOS_DO_OPEN_LIBRARY = "key,title,author_name,first_publish_year,subject,cover_i";

export function urlDoOpenLibrary(obra: ObraAlvo): string {
  const params = new URLSearchParams({ fields: CAMPOS_DO_OPEN_LIBRARY, limit: obra.isbn ? "1" : "5" });
  if (obra.isbn) {
    params.set("q", `isbn:${obra.isbn}`);
  } else {
    params.set("title", obra.titulo.split(/[:(]/)[0].trim());
    if (obra.autores[0]) params.set("author", obra.autores[0]);
  }
  return `https://openlibrary.org/search.json?${params.toString()}`;
}

export interface AchadoDoOpenLibrary {
  achado: Achado;
  /** Chave da obra ("/works/OL123W"), para buscar a sinopse. */
  obra: string | null;
  /** Capa da obra no Open Library, usada quando a edição não tem capa própria. */
  capaId: number | null;
}

/** Lê a busca do Open Library: ano da primeira publicação, assuntos e capa. */
export function achadoDoOpenLibrary(busca: unknown, obra: ObraAlvo): AchadoDoOpenLibrary | null {
  const docs = ((busca ?? {}) as Record<string, unknown>).docs;
  if (!Array.isArray(docs)) return null;
  for (const d of docs as Record<string, unknown>[]) {
    if (!obra.isbn) {
      if (semelhancaDeTitulo(obra.titulo, String(d?.title ?? "")) < TITULO_MINIMO) continue;
      const autores = Array.isArray(d?.author_name) ? d.author_name.map(String) : [];
      if (obra.autores.length && !mesmoAutor(obra.autores, autores)) continue;
    }
    const ano = Number(d?.first_publish_year);
    const capaId = Number(d?.cover_i);
    return {
      achado: {
        generos: generosConhecidos(d?.subject),
        ano: Number.isInteger(ano) && ano > 0 ? ano : null,
        autores: obra.isbn ? nomesDeAutor(d?.author_name) : [],
        id_externo: typeof d?.key === "string" ? d.key : null,
      },
      obra: typeof d?.key === "string" && d.key.startsWith("/works/") ? d.key : null,
      capaId: Number.isInteger(capaId) && capaId > 0 ? capaId : null,
    };
  }
  return null;
}

export const capaPorIdDoOpenLibrary = (id: number) => `https://covers.openlibrary.org/b/id/${id}-L.jpg`;

/** Sinopse da ficha da obra no Open Library (`/works/{id}.json`), só se estiver em português. */
export function sinopseDoOpenLibrary(ficha: unknown): string | null {
  const d = ((ficha ?? {}) as Record<string, unknown>).description;
  const texto = typeof d === "string" ? d : ((d ?? {}) as Record<string, unknown>).value;
  if (typeof texto !== "string") return null;
  // O Open Library costuma colar a origem do texto no fim ("([source][1])", "----------").
  return sinopseAproveitavel(texto.split(/\n-{3,}|\(\[source\]|\[source\]/i)[0]);
}

// ── Wikipedia (pelo Wikidata) ──
// O Wikidata acha a obra e dá ano e gênero; a sinopse é o resumo do artigo da
// Wikipédia em português ligado a ela.

const WIKIDATA = "https://www.wikidata.org/w/api.php";

export function urlDaBuscaNoWikidata(titulo: string, idioma: "pt" | "en"): string {
  const params = new URLSearchParams({
    action: "wbsearchentities",
    search: titulo.split(/[:(]/)[0].trim(),
    language: idioma,
    uselang: idioma,
    type: "item",
    limit: "5",
    format: "json",
  });
  return `${WIKIDATA}?${params.toString()}`;
}

export function urlDasEntidadesDoWikidata(qids: string[], so: "tudo" | "rotulos" = "tudo"): string {
  const params = new URLSearchParams({
    action: "wbgetentities",
    ids: qids.slice(0, 50).join("|"),
    props: so === "rotulos" ? "labels" : "labels|aliases|claims|sitelinks",
    languages: "pt|pt-br|en",
    format: "json",
  });
  if (so === "tudo") params.set("sitefilter", "ptwiki");
  return `${WIKIDATA}?${params.toString()}`;
}

export const urlDoResumoDaWikipedia = (pagina: string) =>
  `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pagina.replace(/ /g, "_"))}`;

/** Classes do Wikidata que são livro ou obra escrita. */
const CLASSES_DE_LIVRO = new Set([
  "Q571", // livro
  "Q7725634", // obra literária
  "Q47461344", // obra escrita
  "Q8261", // romance
  "Q49084", // conto
  "Q5185279", // poema
  "Q149537", // novela
  "Q25379", // peça de teatro
  "Q35760", // ensaio
  "Q3331189", // edição ou tradução
  "Q277759", // série de livros
]);

export interface CandidatoDoWikidata {
  qid: string;
  titulos: string[];
  ehLivro: boolean;
  autores: string[];
  generos: string[];
  ano: number | null;
  /** Idioma original: "pt" para português, o código do idioma, ou null se não se sabe. */
  idioma: string | null;
  /** Título do artigo na Wikipédia em português. */
  paginaPt: string | null;
}

function valoresDaPropriedade(entidade: Record<string, unknown>, propriedade: string): unknown[] {
  const declaracoes = ((entidade.claims ?? {}) as Record<string, unknown>)[propriedade];
  if (!Array.isArray(declaracoes)) return [];
  return declaracoes
    .map((d) => ((((d ?? {}) as Record<string, unknown>).mainsnak ?? {}) as Record<string, Record<string, unknown>>).datavalue?.value)
    .filter((v) => v !== undefined && v !== null);
}

const qidsDaPropriedade = (entidade: Record<string, unknown>, propriedade: string): string[] =>
  valoresDaPropriedade(entidade, propriedade)
    .map((v) => (v as Record<string, unknown>)?.id)
    .filter((id): id is string => typeof id === "string");

/** Idiomas do Wikidata que o catálogo reconhece. Português (de qualquer país) vira "pt". */
const IDIOMA_DO_WIKIDATA: Record<string, string> = {
  Q5146: "pt", Q750553: "pt",
  Q1860: "en", Q150: "fr", Q1321: "es", Q188: "de", Q652: "it", Q7737: "ru", Q5287: "ja",
  Q9027: "sv", Q9035: "da", Q9043: "no", Q25167: "no", Q7411: "nl", Q809: "pl", Q9129: "el",
  Q35497: "grc", Q397: "la", Q13955: "ar", Q9288: "he", Q7850: "zh", Q9176: "ko", Q256: "tr",
  Q9067: "hu", Q9056: "cs", Q1412: "fi", Q7026: "ca", Q7913: "ro", Q9168: "fa", Q1568: "hi", Q294: "is",
};

/**
 * Idioma original pelo Wikidata: P364 (idioma original) e, sem ele, P407
 * (idioma da obra). Só vale quando todos os valores conhecidos concordam: item
 * que lista vários idiomas costuma ser de edição ou tradução.
 */
function idiomaDaEntidade(entidade: Record<string, unknown>): string | null {
  // P629: o item é uma edição ou tradução, e o idioma dele não é o da obra.
  if (valoresDaPropriedade(entidade, "P629").length) return null;
  for (const propriedade of ["P364", "P407"]) {
    const qids = qidsDaPropriedade(entidade, propriedade);
    if (!qids.length) continue;
    const codigos = [...new Set(qids.map((q) => IDIOMA_DO_WIKIDATA[q] ?? "?"))];
    return codigos.length === 1 && codigos[0] !== "?" ? codigos[0] : null;
  }
  return null;
}

export function candidatoDaEntidade(entidade: unknown): CandidatoDoWikidata | null {
  const e = (entidade ?? {}) as Record<string, unknown>;
  if (typeof e.id !== "string" || e.missing !== undefined) return null;
  const rotulos = Object.values((e.labels ?? {}) as Record<string, { value?: string }>).map((r) => r?.value);
  const apelidos = Object.values((e.aliases ?? {}) as Record<string, { value?: string }[]>).flatMap((l) => (l ?? []).map((a) => a?.value));
  const anos = valoresDaPropriedade(e, "P577")
    .map((v) => /^\+(\d{4})-/.exec(String((v as Record<string, unknown>)?.time ?? ""))?.[1])
    .filter(Boolean)
    .map(Number);
  const pagina = ((e.sitelinks ?? {}) as Record<string, { title?: string }>).ptwiki?.title;
  return {
    qid: e.id,
    titulos: [...new Set([...rotulos, ...apelidos].filter((t): t is string => !!t))],
    ehLivro: qidsDaPropriedade(e, "P31").some((q) => CLASSES_DE_LIVRO.has(q)),
    autores: qidsDaPropriedade(e, "P50"),
    generos: qidsDaPropriedade(e, "P136"),
    ano: anos.length ? Math.min(...anos) : null,
    idioma: idiomaDaEntidade(e),
    paginaPt: pagina || null,
  };
}

/** A partir de quantos pontos o candidato é aceito sem revisão. */
export const PONTOS_MINIMOS = 80;

/**
 * De 0 a 100: título (até 55), ser livro (20), autor (15) e ano (10). Autor
 * diferente zera. Título idêntico sozinho não basta: precisa do autor ou do ano.
 */
export function pontuarCandidato(obra: ObraAlvo, c: CandidatoDoWikidata, rotulos: Record<string, string>): number {
  const titulo = Math.max(0, ...c.titulos.map((t) => semelhancaDeTitulo(obra.titulo, t)));
  if (titulo < TITULO_MINIMO) return 0;
  let pontos = Math.round(titulo * 55);
  if (c.ehLivro) pontos += 20;
  const autores = c.autores.map((q) => rotulos[q]).filter(Boolean);
  if (obra.autores.length && autores.length) {
    if (!mesmoAutor(obra.autores, autores)) return 0;
    pontos += 15;
  }
  if (obra.ano && c.ano) {
    const diferenca = Math.abs(obra.ano - c.ano);
    pontos += diferenca === 0 ? 10 : diferenca <= 2 ? 5 : 0;
  }
  return Math.min(100, pontos);
}

export function escolherCandidato(
  obra: ObraAlvo,
  candidatos: CandidatoDoWikidata[],
  rotulos: Record<string, string>,
): CandidatoDoWikidata | null {
  let melhor: CandidatoDoWikidata | null = null;
  let pontosDoMelhor = PONTOS_MINIMOS - 1;
  for (const c of candidatos) {
    const pontos = pontuarCandidato(obra, c, rotulos);
    if (pontos > pontosDoMelhor) {
      melhor = c;
      pontosDoMelhor = pontos;
    }
  }
  return melhor;
}

/** Rótulos em português (ou inglês) de uma resposta de wbgetentities. */
export function rotulosDasEntidades(resposta: unknown): Record<string, string> {
  const entidades = (((resposta ?? {}) as Record<string, unknown>).entities ?? {}) as Record<string, Record<string, unknown>>;
  const saida: Record<string, string> = {};
  for (const [qid, e] of Object.entries(entidades)) {
    const r = (e?.labels ?? {}) as Record<string, { value?: string }>;
    const rotulo = r.pt?.value ?? r["pt-br"]?.value ?? r.en?.value;
    if (rotulo) saida[qid] = rotulo;
  }
  return saida;
}

/** Resumo do artigo da Wikipédia. Página de desambiguação não vale. */
export function sinopseDaWikipedia(resumo: unknown): string | null {
  const r = (resumo ?? {}) as Record<string, unknown>;
  if (r.type !== "standard" || typeof r.extract !== "string") return null;
  const texto = r.extract.replace(/\s+/g, " ").trim();
  return texto.length >= SINOPSE_MINIMA ? texto : null;
}
