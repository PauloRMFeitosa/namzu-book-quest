// Importação diária do acervo (docs/importacao-acervo.md). Lógica pura, sem
// dependências: roda no Deno (Edge Function importar-acervo) e nos testes do
// app (src/lib/importacaoAcervo.test.ts).
//
// Fluxo: o Open Library diz quais livros são mais lidos (lista de leitura dos
// usuários de lá), em português. Para cada um, pegamos o ISBN de uma edição
// brasileira e consultamos o Google Books, que dá os dados completos. Só entra
// no catálogo o livro que tiver todos os dados que o app mostra.

export interface ConfigImportacao {
  /** Liga e desliga a rotina agendada. */
  ativa: boolean;
  /** Cota diária do projeto no Google Books (consultas por dia). */
  limite_diario: number;
  /** Consultas guardadas para o uso do app no resto do dia. */
  reserva: number;
  /** Máximo de livros consultados por execução (cada execução tem tempo limitado). */
  por_execucao: number;
  /** Próxima página da lista de mais lidos do Open Library. */
  pagina_open_library: number;
}

export const CONFIG_PADRAO: ConfigImportacao = {
  ativa: true,
  limite_diario: 1000,
  reserva: 150,
  por_execucao: 60,
  pagina_open_library: 1,
};

export function lerConfig(valor: unknown): ConfigImportacao {
  const v = (valor && typeof valor === "object" ? valor : {}) as Record<string, unknown>;
  const inteiro = (x: unknown, padrao: number, minimo = 0) => {
    const n = Number(x);
    return Number.isFinite(n) && n >= minimo ? Math.floor(n) : padrao;
  };
  return {
    ativa: typeof v.ativa === "boolean" ? v.ativa : CONFIG_PADRAO.ativa,
    limite_diario: inteiro(v.limite_diario, CONFIG_PADRAO.limite_diario),
    reserva: inteiro(v.reserva, CONFIG_PADRAO.reserva),
    por_execucao: inteiro(v.por_execucao, CONFIG_PADRAO.por_execucao, 1),
    pagina_open_library: inteiro(v.pagina_open_library, CONFIG_PADRAO.pagina_open_library, 1),
  };
}

/** Quantas consultas ao Google Books esta execução pode gastar. */
export function orcamentoDaExecucao(config: ConfigImportacao, consultasHoje: number): number {
  const sobra = config.limite_diario - config.reserva - Math.max(0, consultasHoje);
  return Math.max(0, Math.min(config.por_execucao, sobra));
}

/** O Google zera a cota à meia-noite do horário do Pacífico. */
export function diaDaCota(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

// ── ISBN ──

export function isbn13Valido(isbn: string): boolean {
  if (!/^97[89]\d{10}$/.test(isbn)) return false;
  const soma = isbn
    .slice(0, 12)
    .split("")
    .reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (soma % 10)) % 10 === Number(isbn[12]);
}

/** Primeiro ISBN-13 válido de editora brasileira (prefixos 978-85 e 978-65). */
export function isbnBrasileiro(isbns: unknown): string | null {
  if (!Array.isArray(isbns)) return null;
  for (const bruto of isbns) {
    const isbn = String(bruto ?? "").replace(/[^0-9]/g, "");
    if ((isbn.startsWith("97885") || isbn.startsWith("97865")) && isbn13Valido(isbn)) return isbn;
  }
  return null;
}

// ── Open Library ──

export interface Candidato {
  isbn13: string;
  ol_work: string | null;
  titulo: string;
  autor: string | null;
  ano_original: number | null;
  leituras: number;
}

/** Converte a resposta da busca do Open Library em candidatos com edição brasileira. */
export function candidatosDoOpenLibrary(docs: unknown): Candidato[] {
  if (!Array.isArray(docs)) return [];
  const vistos = new Set<string>();
  const lista: Candidato[] = [];
  for (const d of docs as Record<string, unknown>[]) {
    const isbn13 = isbnBrasileiro(d?.isbn);
    const titulo = String(d?.title ?? "").trim();
    if (!isbn13 || !titulo || vistos.has(isbn13)) continue;
    vistos.add(isbn13);
    const ano = Number(d?.first_publish_year);
    lista.push({
      isbn13,
      ol_work: typeof d?.key === "string" ? d.key : null,
      titulo,
      autor: Array.isArray(d?.author_name) ? String(d.author_name[0] ?? "").trim() || null : null,
      ano_original: Number.isInteger(ano) && ano > 0 ? ano : null,
      leituras: Math.max(0, Number(d?.readinglog_count) || 0),
    });
  }
  return lista;
}

export function urlMaisLidosOpenLibrary(pagina: number, porPagina = 100): string {
  const params = new URLSearchParams({
    q: "language:por",
    sort: "readinglog",
    page: String(pagina),
    limit: String(porPagina),
    fields: "key,title,author_name,first_publish_year,readinglog_count,isbn",
  });
  return `https://openlibrary.org/search.json?${params.toString()}`;
}

// ── Google Books ──

export interface LivroCompleto {
  titulo: string;
  autores: string[];
  sinopse: string;
  capa_url: string;
  num_paginas: number;
  editora: string;
  ano_edicao: number;
  idioma: string;
  categorias: string[];
  isbn13: string;
  google_id: string | null;
}

export type ResultadoCompletude =
  | { completo: true; livro: LivroCompleto }
  | { completo: false; motivo: string };

export const SINOPSE_MINIMA = 150;
export const PAGINAS_MINIMAS = 40;

/** Tira HTML e espaços repetidos da descrição do Google Books. */
export function limparSinopse(texto: unknown): string {
  return String(texto ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Capa em https, no tamanho maior que o Google oferece de graça, sem o efeito de página dobrada. */
export function capaDoGoogle(imageLinks: unknown): string | null {
  const links = (imageLinks ?? {}) as Record<string, unknown>;
  const url = (links.thumbnail ?? links.smallThumbnail) as string | undefined;
  if (!url) return null;
  return url.replace(/^http:/, "https:").replace(/&edge=curl/g, "");
}

/** Dados da edição vindos do Open Library, usados quando o Google Books não tem. */
export interface Reserva {
  capa?: string | null;
  editora?: string | null;
  paginas?: number | null;
}

/** Lê editora e páginas da ficha da edição no Open Library (`/isbn/{isbn}.json`). */
export function reservaDaEdicaoOpenLibrary(edicao: unknown): Reserva {
  const e = (edicao ?? {}) as Record<string, unknown>;
  const editora = Array.isArray(e.publishers) ? String(e.publishers[0] ?? "").trim() || null : null;
  const paginas = Number(e.number_of_pages);
  return { editora, paginas: Number.isInteger(paginas) && paginas > 0 ? paginas : null };
}

/**
 * Confere se o volume do Google Books tem tudo o que o app mostra: título,
 * autor, sinopse, capa, páginas, editora, ano, gênero, ISBN e idioma português.
 * `reserva` completa capa, editora e páginas quando o Google não tem.
 */
export function avaliarVolume(item: unknown, isbnEsperado: string, reserva: Reserva = {}): ResultadoCompletude {
  const i = (item ?? {}) as Record<string, unknown>;
  const info = (i.volumeInfo ?? {}) as Record<string, unknown>;
  const titulo = [info.title, info.subtitle].filter(Boolean).join(": ").trim();
  if (!info.title) return { completo: false, motivo: "sem título" };
  const autores = Array.isArray(info.authors) ? info.authors.map((a) => String(a).trim()).filter(Boolean) : [];
  if (!autores.length) return { completo: false, motivo: "sem autor" };
  const idioma = String(info.language ?? "").toLowerCase();
  if (!idioma.startsWith("pt")) return { completo: false, motivo: `idioma ${idioma || "desconhecido"}` };
  const sinopse = limparSinopse(info.description);
  if (sinopse.length < SINOPSE_MINIMA) return { completo: false, motivo: "sinopse curta ou ausente" };
  const capa = capaDoGoogle(info.imageLinks) ?? reserva.capa ?? null;
  if (!capa) return { completo: false, motivo: "sem capa" };
  const paginas = Number(info.pageCount) || Number(reserva.paginas);
  if (!Number.isInteger(paginas) || paginas < PAGINAS_MINIMAS) return { completo: false, motivo: "sem número de páginas" };
  const editora = String(info.publisher ?? "").trim() || String(reserva.editora ?? "").trim();
  if (!editora) return { completo: false, motivo: "sem editora" };
  const ano = Number(String(info.publishedDate ?? "").match(/\d{4}/)?.[0]);
  if (!Number.isInteger(ano)) return { completo: false, motivo: "sem ano" };
  const categorias = Array.isArray(info.categories) ? info.categories.map((c) => String(c)).filter(Boolean) : [];
  if (!categorias.length) return { completo: false, motivo: "sem gênero" };
  const ids = Array.isArray(info.industryIdentifiers) ? (info.industryIdentifiers as Record<string, unknown>[]) : [];
  const isbn13 = ids.find((x) => x?.type === "ISBN_13")?.identifier as string | undefined;
  if (!isbn13 || isbn13 !== isbnEsperado) return { completo: false, motivo: "ISBN não confere" };
  return {
    completo: true,
    livro: {
      titulo,
      autores,
      sinopse,
      capa_url: capa,
      num_paginas: paginas,
      editora,
      ano_edicao: ano,
      idioma: "pt-BR",
      categorias,
      isbn13,
      google_id: typeof i.id === "string" ? i.id : null,
    },
  };
}

/**
 * Capa da edição no Open Library, usada quando o Google Books não tem. Com
 * `default=false`, o Open Library responde 404 em vez de uma imagem vazia,
 * então dá para conferir se a capa existe antes de usar.
 */
export function capaDoOpenLibrary(isbn13: string): string {
  return `https://covers.openlibrary.org/b/isbn/${isbn13}-L.jpg?default=false`;
}

// ── Duplicatas ──

/** Mesma regra do campo `nome_normalizado` dos autores. */
export function normalizarNome(nome: string): string {
  return nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}

/** Título sem subtítulo, acento e pontuação, para achar a mesma obra já cadastrada. */
export function chaveDoTitulo(titulo: string): string {
  return titulo
    .split(/[:([]| - | – /)[0]
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Ano da obra: o da primeira publicação no mundo (Open Library). Sem ele,
 * fica vazio, porque o ano do Google Books é o da edição brasileira.
 */
export function anoDaObra(anoOriginal: number | null, anoEdicao: number): number | null {
  if (anoOriginal && anoOriginal <= anoEdicao) return anoOriginal;
  return null;
}

export function slugDaObra(titulo: string, isbn13: string): string {
  const base = titulo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
  return `${base}-${isbn13}`;
}
