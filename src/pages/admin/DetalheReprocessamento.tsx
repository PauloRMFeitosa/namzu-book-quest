import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AndamentoDoReprocessamento } from "@/pages/admin/components/AndamentoDoReprocessamento";
import { GradeAdmin, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeServidor, type PedidoDaGrade } from "@/pages/admin/hooks/useGradeServidor";
import { useConduzirReprocessamento, useExecucaoDeReprocessamento } from "@/hooks/admin/useReprocessamento";
import { CAMPOS, ROTULO_DO_CAMPO, ROTULO_DA_FONTE, resumoDoQuePreencheu, type Campo, type Fonte } from "@/lib/reprocessamento";

const VOLTAR = "/admin?secao=reprocessamento";

interface Item {
  obra_id: string;
  titulo: string;
  status: "pendente" | "processando" | "melhorou" | "sem_mudanca" | "erro";
  faltava: string[];
  preencheu: Record<string, string>;
  consultou: string[];
  nota_antes: number | null;
  nota_depois: number | null;
  observacao: string | null;
  processado_em: string | null;
}

type Filtro = "todas" | "melhorou" | "sem_mudanca" | "erro" | "pendente";
const FILTROS: [Filtro, string][] = [
  ["todas", "Todas"],
  ["melhorou", "Melhoraram"],
  ["sem_mudanca", "Nada encontrado"],
  ["erro", "Erros"],
  ["pendente", "Na fila"],
];

const CAMPO_DA_ORDEM: Record<string, string> = {
  obra: "titulo",
  resultado: "status",
  nota: "nota_antes",
  quando: "processado_em",
};

const Resultado = ({ status }: { status: Item["status"] }) => {
  if (status === "melhorou") return <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-normal whitespace-nowrap">Melhorou</Badge>;
  if (status === "sem_mudanca") return <Badge variant="outline" className="font-normal whitespace-nowrap">Nada encontrado</Badge>;
  if (status === "erro") return <Badge className="bg-destructive/15 text-destructive font-normal">Erro</Badge>;
  if (status === "processando") return <Badge variant="secondary" className="font-normal">Processando</Badge>;
  return <Badge variant="secondary" className="font-normal whitespace-nowrap">Na fila</Badge>;
};

const nomesDosCampos = (campos: string[]) =>
  CAMPOS.filter((c) => campos.includes(c)).map((c) => ROTULO_DO_CAMPO[c as Campo].toLowerCase()).join(", ");

// Admin > Reprocessamento > acompanhamento de uma execução, obra por obra.
const DetalheReprocessamento = () => {
  const { id } = useParams<{ id: string }>();
  const { data: execucao, isLoading } = useExecucaoDeReprocessamento(id);
  useConduzirReprocessamento(execucao);
  const [filtro, setFiltro] = useState<Filtro>("todas");

  useEffect(() => {
    document.title = "Reprocessamento · Admin NAMZU";
    return () => {
      document.title = "Namzu";
    };
  }, []);

  const buscar = useCallback(
    async ({ de, ate, ordem }: PedidoDaGrade) => {
      let consulta = (supabase as any)
        .from("reprocessamento_itens")
        .select("obra_id, titulo, status, faltava, preencheu, consultou, nota_antes, nota_depois, observacao, processado_em", { count: "exact" })
        .eq("execucao_id", id);
      if (filtro === "pendente") consulta = consulta.in("status", ["pendente", "processando"]);
      else if (filtro !== "todas") consulta = consulta.eq("status", filtro);
      const campo = ordem ? CAMPO_DA_ORDEM[ordem.coluna] : null;
      consulta = campo
        ? consulta.order(campo, { ascending: ordem!.direcao === "asc", nullsFirst: false }).order("obra_id")
        : consulta.order("processado_em", { ascending: false, nullsFirst: false }).order("obra_id");
      const { data, error, count } = await consulta.range(de, ate);
      if (error) throw error;
      return { linhas: (data ?? []) as Item[], total: count ?? 0 };
    },
    [id, filtro],
  );
  // O filtro entra na chave da busca para a grade voltar à primeira página ao trocar.
  const grade = useGradeServidor<Item>({ chave: "reprocessamento-itens", busca: filtro, ordemPadrao: { coluna: "quando", direcao: "desc" }, buscar });

  // A lista acompanha o andamento: recarrega quando mais obras são processadas.
  const feitas = execucao ? execucao.melhoraram + execucao.sem_mudanca + execucao.erros : 0;
  const { recarregar } = grade;
  useEffect(() => {
    recarregar();
  }, [feitas, execucao?.status, recarregar]);

  const colunas: ColunaGrade<Item>[] = [
    {
      id: "obra",
      rotulo: "Obra",
      ordenavel: true,
      className: "min-w-[12rem]",
      celula: (i) => (
        <>
          <p className="font-medium">{i.titulo}</p>
          <p className="text-xs text-muted-foreground">Faltava: {nomesDosCampos(i.faltava) || "nada"}</p>
        </>
      ),
    },
    { id: "resultado", rotulo: "Resultado", ordenavel: true, celula: (i) => <Resultado status={i.status} /> },
    {
      id: "preencheu",
      rotulo: "O que entrou",
      className: "hidden sm:table-cell text-xs min-w-[10rem]",
      celula: (i) => resumoDoQuePreencheu(i.preencheu) || "—",
    },
    {
      id: "fontes",
      rotulo: "Fontes consultadas",
      className: "hidden lg:table-cell text-xs text-muted-foreground",
      celula: (i) => (i.consultou ?? []).map((f) => ROTULO_DA_FONTE[f as Fonte] ?? f).join(" → ") || "—",
    },
    {
      id: "nota",
      rotulo: "Nota",
      ordenavel: true,
      className: "text-right tabular-nums whitespace-nowrap",
      celula: (i) =>
        i.nota_depois != null && i.nota_depois !== i.nota_antes ? (
          <>
            <span className="text-muted-foreground">{i.nota_antes ?? "—"} →</span> <span className="font-medium">{i.nota_depois}</span>
          </>
        ) : (
          i.nota_antes ?? "—"
        ),
    },
    {
      id: "quando",
      rotulo: "Quando",
      ordenavel: true,
      className: "hidden md:table-cell text-xs text-muted-foreground whitespace-nowrap",
      celula: (i) => (i.processado_em ? new Date(i.processado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"),
    },
  ];

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-6 lg:py-10">
      <div className="flex flex-col gap-5 max-w-5xl w-full mx-auto pb-6">
        <header className="flex items-start gap-2">
          <Button variant="ghost" size="icon" asChild className="rounded-xl shrink-0" aria-label="Voltar para Reprocessamento">
            <Link to={VOLTAR}>
              <ArrowLeft className="w-5 h-5" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold leading-tight">Reprocessamento</h1>
            <p className="text-sm text-muted-foreground">O andamento e o que cada fonte trouxe, obra por obra</p>
          </div>
        </header>

        {isLoading ? (
          <Skeleton className="h-48 rounded-2xl" />
        ) : !execucao ? (
          <Card>
            <CardContent className="p-6 text-sm text-muted-foreground">
              Reprocessamento não encontrado.{" "}
              <Link to={VOLTAR} className="underline">
                Voltar para a lista
              </Link>
              .
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardContent className="p-4 sm:p-6">
                <AndamentoDoReprocessamento execucao={execucao} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Obras</CardTitle>
                <div className="flex flex-wrap gap-1.5 pt-2" role="group" aria-label="Filtrar por resultado">
                  {FILTROS.map(([valor, rotulo]) => (
                    <Button key={valor} size="sm" variant={filtro === valor ? "default" : "outline"} className="h-8 rounded-full" aria-pressed={filtro === valor} onClick={() => setFiltro(valor)}>
                      {rotulo}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                {grade.erro && <p role="alert" className="text-sm text-destructive mb-2">{grade.erro}</p>}
                <GradeAdmin
                  colunas={colunas}
                  linhas={grade.linhas}
                  total={grade.total}
                  controle={grade.controle}
                  carregando={grade.carregando && grade.linhas.length === 0}
                  idDaLinha={(i) => i.obra_id}
                  nome={{ singular: "obra", plural: "obras" }}
                  detalhe={(i) => {
                    const entrou = resumoDoQuePreencheu(i.preencheu);
                    if (!entrou && !i.observacao) return null;
                    return (
                      <div className="text-xs text-muted-foreground space-y-0.5 whitespace-normal break-words max-w-[calc(100vw-5rem)] sm:max-w-none">
                        {entrou && (
                          <p className="sm:hidden text-foreground">
                            Entrou: {entrou}
                            {i.nota_depois != null && i.nota_depois !== i.nota_antes && ` · nota ${i.nota_antes ?? "—"} → ${i.nota_depois}`}
                          </p>
                        )}
                        {i.observacao && <p>{i.observacao}</p>}
                      </div>
                    );
                  }}
                  vazio={<p className="text-sm text-muted-foreground py-6 text-center">Nenhuma obra com esse resultado.</p>}
                />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
};

export default DetalheReprocessamento;
