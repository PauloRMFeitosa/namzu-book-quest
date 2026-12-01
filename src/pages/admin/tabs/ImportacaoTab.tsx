import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, PackagePlus, Play, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminEmptyState } from "@/pages/admin/components/AdminEmptyState";
import { GradeAdmin, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeLocal } from "@/pages/admin/hooks/useGradeAdmin";
import { useCargasAcervo, useProcessarCarga, useResumoDaImportacao, type CargaDoAcervo } from "@/hooks/admin/useCargasAcervo";
import { descricaoDaCarga, situacaoDaCarga } from "@/lib/cargaAcervo";

const SITUACAO = {
  vazia: { rotulo: "Nada novo", variante: "outline" },
  na_fila: { rotulo: "Na fila", variante: "secondary" },
  em_andamento: { rotulo: "Em andamento", variante: "default" },
  concluida: { rotulo: "Concluída", variante: "outline" },
} as const;
const ORDEM_DA_SITUACAO = { em_andamento: 0, na_fila: 1, concluida: 2, vazia: 3 };

const numero = (n: number) => n.toLocaleString("pt-BR");
const data = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

const Numero = ({ rotulo, valor, ajuda }: { rotulo: string; valor: string; ajuda?: string }) => (
  <Card>
    <CardHeader className="pb-1">
      <CardDescription className="text-xs">{rotulo}</CardDescription>
    </CardHeader>
    <CardContent>
      <p className="text-2xl font-semibold tabular-nums">{valor}</p>
      {ajuda && <p className="text-xs text-muted-foreground">{ajuda}</p>}
    </CardContent>
  </Card>
);

// Admin > Importar livros: cargas por editora, autor ou gênero (docs/importacao-acervo.md).
export const ImportacaoTab = () => {
  const navigate = useNavigate();
  const { data: cargas = [], isLoading, refetch, isFetching } = useCargasAcervo();
  const { data: resumo } = useResumoDaImportacao();
  const processar = useProcessarCarga();

  const processarAgora = (c: CargaDoAcervo) => {
    processar.mutate(c.id, {
      onSuccess: (r) => {
        if (r.consultas === 0) {
          toast.info(r.parou_por === "cota do dia já usada" ? "A cota do Google Books de hoje já foi usada. A carga segue na madrugada." : "Nada para processar agora.");
          return;
        }
        const fora = r.incompletos + r.nao_encontrados;
        const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
        toast.success(
          `${plural(r.importados, "livro entrou", "livros entraram")} no acervo. ` +
            `${plural(r.ja_existentes, "já existia", "já existiam")} e ${plural(fora, "ficou de fora", "ficaram de fora")} por dados incompletos.`,
        );
      },
      onError: (e) => toast.error((e as Error).message),
    });
  };

  const valor = useCallback((c: CargaDoAcervo, coluna: string) => {
    switch (coluna) {
      case "carga": return descricaoDaCarga(c);
      case "criada": return c.criado_em;
      case "fila": return c.enfileirados;
      case "importados": return c.importados;
      case "existentes": return c.ja_existentes;
      case "recusados": return c.recusados;
      case "pendentes": return c.pendentes;
      case "situacao": return ORDEM_DA_SITUACAO[situacaoDaCarga(c)];
      default: return null;
    }
  }, []);
  const { controle, total, visiveis } = useGradeLocal({
    chave: "importacao-cargas",
    linhas: cargas,
    valor,
    ordemPadrao: { coluna: "criada", direcao: "desc" },
  });

  const colunas: ColunaGrade<CargaDoAcervo>[] = [
    {
      id: "carga",
      rotulo: "Carga",
      ordenavel: true,
      className: "min-w-[14rem]",
      celula: (c) => (
        <>
          <p className="font-medium">{descricaoDaCarga(c)}</p>
          <p className="text-xs text-muted-foreground">
            {numero(c.encontrados)} no Open Library · {numero(c.com_edicao_brasileira)} com edição brasileira · {numero(c.ja_no_catalogo)} já no acervo
          </p>
        </>
      ),
    },
    { id: "criada", rotulo: "Criada em", ordenavel: true, className: "hidden lg:table-cell text-xs text-muted-foreground whitespace-nowrap", celula: (c) => data(c.criado_em) },
    { id: "fila", rotulo: "Na fila", ordenavel: true, className: "text-right tabular-nums", celula: (c) => numero(c.enfileirados) },
    { id: "importados", rotulo: "Entraram", ordenavel: true, className: "text-right tabular-nums font-medium", celula: (c) => numero(c.importados) },
    { id: "existentes", rotulo: "Já existiam", ordenavel: true, className: "hidden md:table-cell text-right tabular-nums", celula: (c) => numero(c.ja_existentes) },
    { id: "recusados", rotulo: "Incompletos", ordenavel: true, className: "hidden md:table-cell text-right tabular-nums", celula: (c) => numero(c.recusados) },
    { id: "pendentes", rotulo: "Faltam", ordenavel: true, className: "text-right tabular-nums", celula: (c) => numero(c.pendentes) },
    {
      id: "situacao",
      rotulo: "Situação",
      ordenavel: true,
      className: "hidden sm:table-cell",
      celula: (c) => {
        const s = SITUACAO[situacaoDaCarga(c)];
        return <Badge variant={s.variante} className="font-normal whitespace-nowrap">{s.rotulo}</Badge>;
      },
    },
    {
      id: "acoes",
      rotulo: "Ações",
      className: "text-right",
      celula: (c) =>
        c.pendentes > 0 ? (
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1"
            disabled={processar.isPending}
            onClick={() => processarAgora(c)}
            title="Usa a cota do Google Books que sobrou hoje"
          >
            {processar.isPending && processar.variables === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Processar agora
          </Button>
        ) : null,
    },
  ];

  const sobra = resumo ? Math.max(0, resumo.limiteDiario - resumo.reserva - resumo.consultasHoje) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground max-w-2xl">
          Escolha editora, autor ou gênero e prepare uma carga. Os livros vão para a fila com prioridade e entram no acervo de madrugada, só com dados completos e sem duplicar.
        </p>
        <Button size="sm" className="shrink-0" onClick={() => navigate("/admin/importacao/nova")}>
          <PackagePlus className="w-4 h-4" /> Nova carga
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Numero rotulo="Consultas ao Google hoje" valor={resumo ? `${numero(resumo.consultasHoje)} de ${numero(resumo.limiteDiario)}` : "—"} ajuda={resumo ? `${numero(resumo.consultasDaImportacaoHoje)} da importação` : undefined} />
        <Numero rotulo="Livre para a importação hoje" valor={sobra === null ? "—" : numero(sobra)} ajuda={resumo ? `Reserva de ${numero(resumo.reserva)} para o app` : undefined} />
        <Numero rotulo="Livros na fila" valor={resumo ? numero(resumo.pendentes) : "—"} ajuda="Cargas primeiro, depois os mais lidos" />
        <Numero rotulo="Rotina da madrugada" valor={resumo ? (resumo.ativa ? "Ligada" : "Desligada") : "—"} ajuda="Das 2h às 3h50 (Brasília)" />
      </div>

      <Card>
        <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Cargas <span className="text-muted-foreground font-normal text-sm">({numero(total)})</span>
            </CardTitle>
            <CardDescription>"Processar agora" usa a cota do Google Books que sobrou hoje.</CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Atualizar">
            <RefreshCcw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          <GradeAdmin
            colunas={colunas}
            linhas={visiveis}
            total={total}
            controle={controle}
            carregando={isLoading}
            idDaLinha={(c) => c.id}
            nome={{ singular: "carga", plural: "cargas" }}
            vazio={
              <AdminEmptyState
                icon={PackagePlus}
                title="Nenhuma carga ainda"
                description="Prepare uma carga por editora, autor ou gênero para trazer esses livros ao acervo."
                actionLabel="Nova carga"
                onAction={() => navigate("/admin/importacao/nova")}
              />
            }
          />
        </CardContent>
      </Card>
    </div>
  );
};
