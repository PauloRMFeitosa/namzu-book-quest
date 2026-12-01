import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bug, ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "@/constants/queryKeys";
import { ROTULO_DA_ORIGEM, agruparErros, type ErroRegistrado, type GrupoDeErros } from "@/lib/monitoramento";
import { cn } from "@/lib/utils";
import { GradeAdmin, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeLocal } from "@/pages/admin/hooks/useGradeAdmin";

// Erros que o app encontrou no navegador das pessoas (tabela `erros_app`),
// agrupados por assinatura. Ver docs/monitoramento.md.

const PERIODOS = [
  { dias: 1, label: "Hoje e ontem" },
  { dias: 7, label: "7 dias" },
  { dias: 30, label: "30 dias" },
];

const LIMITE = 1000;

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export const ErrosAppTab = () => {
  const [dias, setDias] = useState(7);
  const [ambiente, setAmbiente] = useState<"producao" | "preview">("producao");
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());

  const { data: erros = [], isLoading, isFetching, refetch, error } = useQuery({
    queryKey: queryKeys.admin.errosApp(dias),
    staleTime: 60 * 1000,
    refetchOnMount: true,
    queryFn: async (): Promise<ErroRegistrado[]> => {
      const desde = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from("erros_app")
        .select("id, criado_em, user_id, origem, assinatura, mensagem, pilha, rota, versao, ambiente, navegador")
        .gte("criado_em", desde)
        .order("criado_em", { ascending: false })
        .limit(LIMITE);
      if (error) throw error;
      return (data ?? []) as ErroRegistrado[];
    },
  });

  const doAmbiente = useMemo(() => erros.filter((e) => e.ambiente === ambiente), [erros, ambiente]);
  const grupos = useMemo(() => agruparErros(doAmbiente), [doAmbiente]);

  const valor = useCallback((g: GrupoDeErros, coluna: string) => {
    switch (coluna) {
      case "mensagem":
        return g.mensagem;
      case "origem":
        return ROTULO_DA_ORIGEM[g.origem] ?? g.origem;
      case "ocorrencias":
        return g.ocorrencias;
      case "pessoas":
        return g.pessoas;
      case "primeira":
        return g.primeira;
      case "ultima":
        return g.ultima;
      default:
        return null;
    }
  }, []);

  const { controle, total, visiveis } = useGradeLocal({
    chave: "erros-app",
    linhas: grupos,
    valor,
    ordemPadrao: { coluna: "ultima", direcao: "desc" },
    dependencias: [dias, ambiente],
  });

  const alternarAberto = (assinatura: string) =>
    setAbertos((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(assinatura)) proximo.delete(assinatura);
      else proximo.add(assinatura);
      return proximo;
    });

  const colunas: ColunaGrade<GrupoDeErros>[] = [
    {
      id: "mensagem",
      rotulo: "Erro",
      ordenavel: true,
      className: "min-w-[14rem]",
      celula: (g) => <span className="font-medium break-words line-clamp-2">{g.mensagem}</span>,
    },
    {
      id: "origem",
      rotulo: "Origem",
      ordenavel: true,
      className: "hidden md:table-cell",
      celula: (g) => <Badge variant="outline" className="whitespace-nowrap">{ROTULO_DA_ORIGEM[g.origem] ?? g.origem}</Badge>,
    },
    {
      id: "ocorrencias",
      rotulo: "Vezes",
      ordenavel: true,
      className: "text-right tabular-nums",
      celula: (g) => g.ocorrencias,
    },
    {
      id: "pessoas",
      rotulo: "Pessoas",
      ordenavel: true,
      className: "hidden sm:table-cell text-right tabular-nums",
      celula: (g) => g.pessoas,
    },
    {
      id: "primeira",
      rotulo: "Primeira",
      ordenavel: true,
      className: "hidden lg:table-cell whitespace-nowrap text-xs text-muted-foreground",
      celula: (g) => quando(g.primeira),
    },
    {
      id: "ultima",
      rotulo: "Última",
      ordenavel: true,
      className: "whitespace-nowrap text-xs text-muted-foreground",
      celula: (g) => quando(g.ultima),
    },
    {
      id: "acoes",
      rotulo: <span className="sr-only">Ações</span>,
      className: "text-right",
      celula: (g) => {
        const expandido = abertos.has(g.assinatura);
        return (
          <Button
            size="sm"
            variant="ghost"
            className="h-8 gap-1 text-xs"
            aria-expanded={expandido}
            onClick={() => alternarAberto(g.assinatura)}
          >
            {expandido ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            {expandido ? "Ocultar" : "Ver detalhes"}
          </Button>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold flex items-center gap-2">
            <Bug className="w-5 h-5" /> Erros do app
          </h2>
          <p className="text-sm text-muted-foreground max-w-xl">
            Erros que o app encontrou no navegador de quem estava logado. Ocorrências iguais ficam juntas. Os registros
            somem depois de 30 dias.
          </p>
        </div>
        <Button variant="outline" size="sm" className="rounded-xl gap-1.5" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={cn("w-4 h-4", isFetching && "animate-spin")} /> Atualizar
        </Button>
      </header>

      <div className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Button
            key={p.dias}
            size="sm"
            variant={dias === p.dias ? "default" : "outline"}
            className="rounded-xl"
            aria-pressed={dias === p.dias}
            onClick={() => setDias(p.dias)}
          >
            {p.label}
          </Button>
        ))}
        <span className="w-px bg-border mx-1" />
        {(["producao", "preview"] as const).map((a) => (
          <Button
            key={a}
            size="sm"
            variant={ambiente === a ? "default" : "outline"}
            className="rounded-xl"
            aria-pressed={ambiente === a}
            onClick={() => setAmbiente(a)}
          >
            {a === "producao" ? "Produção" : "Preview"}
          </Button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          Não foi possível carregar os erros: {(error as { message?: string }).message ?? "erro desconhecido"}
        </p>
      ) : (
        <>
          {!isLoading && grupos.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {grupos.length === 1 ? "1 erro diferente" : `${grupos.length} erros diferentes`}, {doAmbiente.length}{" "}
              {doAmbiente.length === 1 ? "ocorrência" : "ocorrências"}
              {erros.length >= LIMITE ? ` (mostrando as ${LIMITE} mais recentes)` : ""}.
            </p>
          )}
          <GradeAdmin
            colunas={colunas}
            linhas={visiveis}
            total={total}
            controle={controle}
            idDaLinha={(g) => g.assinatura}
            nome={{ singular: "erro diferente", plural: "erros diferentes" }}
            carregando={isLoading}
            vazio={
              <div className="card-soft p-8 text-center text-sm text-muted-foreground">
                Nenhum erro registrado neste período.
              </div>
            }
            detalhe={(g) => {
              if (!abertos.has(g.assinatura)) return null;
              return (
                <div className="rounded-lg bg-muted/40 p-3 flex flex-col gap-2 text-sm">
                  <p className="break-words font-medium">{g.mensagem}</p>
                  <p className="md:hidden">
                    <span className="text-muted-foreground">Origem:</span> {ROTULO_DA_ORIGEM[g.origem] ?? g.origem}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Primeira vez:</span> {quando(g.primeira)}
                  </p>
                  <p className="break-words">
                    <span className="text-muted-foreground">Telas:</span> {g.rotas.join(", ") || "não informada"}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Versões:</span> {g.versoes.join(", ") || "não informada"}
                  </p>
                  <p className="break-words">
                    <span className="text-muted-foreground">Navegador (última vez):</span>{" "}
                    {g.exemplo.navegador ?? "não informado"}
                  </p>
                  {g.exemplo.pilha ? (
                    <pre className="text-xs bg-muted rounded-lg p-3 overflow-auto max-h-72 whitespace-pre-wrap break-words">
                      {g.exemplo.pilha}
                    </pre>
                  ) : (
                    <p className="text-muted-foreground">Sem pilha de execução.</p>
                  )}
                </div>
              );
            }}
          />
        </>
      )}
    </div>
  );
};
