// Grade padrão das telas do Admin: ordenação, paginação, contagem e as
// preferências salvas de cada tabela. Lógica pura; o componente fica em
// src/pages/admin/components/GradeAdmin.tsx.

export const TAMANHOS_DE_PAGINA = [10, 25, 50, 100] as const;
export type TamanhoDePagina = (typeof TAMANHOS_DE_PAGINA)[number];
export const TAMANHO_PADRAO: TamanhoDePagina = 25;

export type Direcao = "asc" | "desc";
export interface Ordem {
  coluna: string;
  direcao: Direcao;
}

export interface PreferenciasGrade {
  tamanho: TamanhoDePagina;
  ordem: Ordem | null;
}

export const chaveDePreferencias = (chave: string) => `admin-grade-${chave}`;

/** Lê as preferências salvas, descartando o que não for válido. */
export function lerPreferencias(bruto: string | null, ordemPadrao: Ordem | null = null): PreferenciasGrade {
  const padrao: PreferenciasGrade = { tamanho: TAMANHO_PADRAO, ordem: ordemPadrao };
  if (!bruto) return padrao;
  try {
    const p = JSON.parse(bruto) as Partial<PreferenciasGrade>;
    const tamanho = TAMANHOS_DE_PAGINA.includes(p?.tamanho as TamanhoDePagina)
      ? (p.tamanho as TamanhoDePagina)
      : TAMANHO_PADRAO;
    const o = p?.ordem;
    const ordem =
      o && typeof o.coluna === "string" && (o.direcao === "asc" || o.direcao === "desc")
        ? { coluna: o.coluna, direcao: o.direcao }
        : o === null
          ? null
          : ordemPadrao;
    return { tamanho, ordem };
  } catch {
    return padrao;
  }
}

/** Clique no cabeçalho: crescente, depois decrescente, depois sem ordem. */
export function proximaOrdem(atual: Ordem | null, coluna: string): Ordem | null {
  if (!atual || atual.coluna !== coluna) return { coluna, direcao: "asc" };
  if (atual.direcao === "asc") return { coluna, direcao: "desc" };
  return null;
}

type Valor = string | number | boolean | Date | null | undefined;

function comparar(a: Valor, b: Valor): number {
  const vazioA = a === null || a === undefined || a === "";
  const vazioB = b === null || b === undefined || b === "";
  if (vazioA || vazioB) return vazioA === vazioB ? 0 : vazioA ? 1 : -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base", numeric: true });
}

/**
 * Ordena uma cópia das linhas. Valores vazios ficam sempre no fim, nos dois
 * sentidos, para não esconder os registros preenchidos.
 */
export function ordenarLinhas<T>(linhas: T[], ordem: Ordem | null, valor: (linha: T, coluna: string) => Valor): T[] {
  if (!ordem) return linhas;
  const sinal = ordem.direcao === "asc" ? 1 : -1;
  return [...linhas].sort((x, y) => {
    const a = valor(x, ordem.coluna);
    const b = valor(y, ordem.coluna);
    const vazioA = a === null || a === undefined || a === "";
    const vazioB = b === null || b === undefined || b === "";
    if (vazioA || vazioB) return comparar(a, b);
    return comparar(a, b) * sinal;
  });
}

export interface Pagina {
  /** Página atual, de 1 em diante, já ajustada ao total. */
  pagina: number;
  totalDePaginas: number;
  /** Índice do primeiro registro (base 0) e do que vem depois do último. */
  inicio: number;
  fim: number;
}

export function calcularPagina(total: number, pagina: number, tamanho: number): Pagina {
  const totalDePaginas = Math.max(1, Math.ceil(Math.max(0, total) / tamanho));
  const atual = Math.min(Math.max(1, Math.floor(pagina) || 1), totalDePaginas);
  const inicio = (atual - 1) * tamanho;
  return { pagina: atual, totalDePaginas, inicio, fim: Math.min(inicio + tamanho, Math.max(0, total)) };
}

const numero = (n: number) => n.toLocaleString("pt-BR");

/** "Mostrando 26–50 de 1.028 livros", "1 livro" ou "Nenhum livro". */
export function textoDaContagem(p: Pagina, total: number, singular: string, plural: string): string {
  if (total <= 0) return `Nenhum ${singular}`;
  if (total === 1) return `1 ${singular}`;
  if (p.inicio === 0 && p.fim >= total) return `${numero(total)} ${plural}`;
  return `Mostrando ${numero(p.inicio + 1)}–${numero(p.fim)} de ${numero(total)} ${plural}`;
}

/** Busca sem acento e sem diferença de maiúsculas, para filtrar nas grades. */
export function normalizarBusca(texto: string): string {
  return texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

export function contemBusca(busca: string, ...campos: (string | null | undefined)[]): boolean {
  const termo = normalizarBusca(busca);
  if (!termo) return true;
  return campos.some((c) => c && normalizarBusca(c).includes(termo));
}

/** Escapa o termo para o filtro `ilike` do PostgREST (sem curingas nem vírgulas soltas). */
export function termoParaIlike(busca: string): string {
  return busca.trim().replace(/[%_,()\\]/g, " ").replace(/\s+/g, " ").trim();
}

/** Intervalo `range(de, ate)` do PostgREST para a página (os dois inclusivos). */
export function intervaloDaPagina(pagina: number, tamanho: number): { de: number; ate: number } {
  const de = (Math.max(1, Math.floor(pagina) || 1) - 1) * tamanho;
  return { de, ate: de + tamanho - 1 };
}

/**
 * Divide uma lista em lotes. Filtros `in` com centenas de ids passam do
 * tamanho de endereço que o servidor aceita, então a consulta vai em partes.
 */
export function emLotes<T>(lista: T[], tamanho = 100): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}
