import type { ReactNode } from "react";
import { Fragment, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, BookOpen, ChevronLeft, ChevronRight, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { TAMANHOS_DE_PAGINA, calcularPagina, textoDaContagem, type TamanhoDePagina } from "@/lib/gradeAdmin";
import type { ControleGrade } from "../hooks/useGradeAdmin";

export interface ColunaGrade<T> {
  id: string;
  rotulo: ReactNode;
  celula: (linha: T) => ReactNode;
  /** A coluna aceita ordenação ao clicar no cabeçalho. */
  ordenavel?: boolean;
  /** Classes do cabeçalho e da célula (largura, alinhamento, esconder no celular). */
  className?: string;
}

interface Props<T> {
  colunas: ColunaGrade<T>[];
  /** Só os registros da página atual. */
  linhas: T[];
  /** Total de registros (com o filtro aplicado), para a contagem e as páginas. */
  total: number;
  controle: ControleGrade;
  idDaLinha: (linha: T) => string;
  nome: { singular: string; plural: string };
  carregando?: boolean;
  /** O que mostrar quando não há registros. */
  vazio?: ReactNode;
  classeDaLinha?: (linha: T) => string | undefined;
  /**
   * Conteúdo mostrado numa linha inteira logo abaixo do registro (candidatos,
   * itens, detalhes). Devolva `null` para não mostrar nada naquela linha.
   */
  detalhe?: (linha: T) => ReactNode | null;
}

/**
 * Grade padrão das telas do Admin: cabeçalho ordenável, contagem, navegação
 * entre páginas e registros por página salvos por tabela.
 */
export function GradeAdmin<T>({ colunas, linhas, total, controle, idDaLinha, nome, carregando, vazio, classeDaLinha, detalhe }: Props<T>) {
  const pagina = calcularPagina(total, controle.pagina, controle.tamanho);

  if (!carregando && total === 0 && vazio) return <>{vazio}</>;

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {colunas.map((c) => (
                <CabecalhoDaGrade key={c.id} coluna={c} controle={controle} />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {carregando
              ? Array.from({ length: Math.min(controle.tamanho, 5) }, (_, i) => (
                  <TableRow key={`carregando-${i}`}>
                    {colunas.map((c) => (
                      <TableCell key={c.id} className={c.className}>
                        <Skeleton className="h-4 w-full max-w-[12rem]" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : linhas.map((l) => {
                  const extra = detalhe?.(l) ?? null;
                  return (
                    <Fragment key={idDaLinha(l)}>
                      <TableRow className={cn(classeDaLinha?.(l), extra !== null && "border-b-0")}>
                        {colunas.map((c) => (
                          <TableCell key={c.id} className={c.className}>
                            {c.celula(l)}
                          </TableCell>
                        ))}
                      </TableRow>
                      {extra !== null && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={colunas.length} className="pt-0">
                            {extra}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
        <span aria-live="polite">{carregando ? "Carregando…" : textoDaContagem(pagina, total, nome.singular, nome.plural)}</span>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span>Por página</span>
            <Select value={String(controle.tamanho)} onValueChange={(v) => controle.setTamanho(Number(v) as TamanhoDePagina)}>
              <SelectTrigger className="h-7 w-[4.5rem] px-2 text-xs" aria-label="Registros por página">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TAMANHOS_DE_PAGINA.map((n) => (
                  <SelectItem key={n} value={String(n)} className="text-xs">
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {pagina.totalDePaginas > 1 && (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                disabled={pagina.pagina <= 1 || carregando}
                onClick={() => controle.setPagina(pagina.pagina - 1)}
                aria-label="Página anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[5.5rem] text-center tabular-nums">
                Página {pagina.pagina} de {pagina.totalDePaginas}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                disabled={pagina.pagina >= pagina.totalDePaginas || carregando}
                onClick={() => controle.setPagina(pagina.pagina + 1)}
                aria-label="Próxima página"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Mesmo tamanho e cor em todos os cabeçalhos, mesmo que a coluna mude o texto das células. */
const ESTILO_DO_CABECALHO = "text-xs font-medium text-muted-foreground";

function CabecalhoDaGrade<T>({ coluna, controle }: { coluna: ColunaGrade<T>; controle: ControleGrade }) {
  if (!coluna.ordenavel) {
    return <TableHead className={cn("whitespace-nowrap", coluna.className, ESTILO_DO_CABECALHO)}>{coluna.rotulo}</TableHead>;
  }
  const ativa = controle.ordem?.coluna === coluna.id;
  const direcao = ativa ? controle.ordem!.direcao : null;
  return (
    <TableHead
      className={cn("whitespace-nowrap", coluna.className, ESTILO_DO_CABECALHO)}
      aria-sort={direcao === "asc" ? "ascending" : direcao === "desc" ? "descending" : "none"}
    >
      <button
        type="button"
        onClick={() => controle.alternarOrdem(coluna.id)}
        className={cn(
          "inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          ativa && "text-foreground",
        )}
      >
        {coluna.rotulo}
        {direcao === "asc" ? (
          <ArrowUp className="h-3 w-3" />
        ) : direcao === "desc" ? (
          <ArrowDown className="h-3 w-3" />
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-30" />
        )}
      </button>
    </TableHead>
  );
}

/** Capa do livro (retrato) ou foto do autor (redonda) na grade, com ícone quando não há imagem. */
export function ImagemDaGrade({ url, tipo, alt }: { url: string | null | undefined; tipo: "capa" | "foto"; alt: string }) {
  const [falhou, setFalhou] = useState(false);
  const forma = tipo === "capa" ? "h-12 w-8 rounded-sm" : "h-9 w-9 rounded-full";
  if (!url || falhou) {
    const Icone = tipo === "capa" ? BookOpen : User;
    return (
      <div className={cn(forma, "flex shrink-0 items-center justify-center bg-muted")} aria-hidden="true">
        <Icone className="h-4 w-4 text-muted-foreground" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setFalhou(true)}
      className={cn(forma, "shrink-0 bg-muted object-cover")}
    />
  );
}
