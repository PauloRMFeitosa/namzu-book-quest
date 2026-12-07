import { useState } from "react";
import { Link } from "react-router-dom";
import { Ban, Eye, Loader2, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { AdminConfirmDialog } from "@/pages/admin/components/AdminConfirmDialog";
import { useMudarReprocessamento, type AcaoDoReprocessamento, type ExecucaoDeReprocessamento } from "@/hooks/admin/useReprocessamento";
import {
  ROTULO_DA_SITUACAO,
  descricaoDasFontes,
  descricaoDasLacunas,
  estaAberta,
  estimativaEmMinutos,
  progresso,
  situacaoDaExecucao,
  type Situacao,
} from "@/lib/reprocessamento";

const numero = (n: number) => n.toLocaleString("pt-BR");

const COR_DA_SITUACAO: Record<Situacao, "default" | "secondary" | "outline" | "destructive"> = {
  na_fila: "secondary",
  em_andamento: "default",
  pausada: "secondary",
  aguardando_cota: "secondary",
  concluida: "outline",
  cancelada: "outline",
};

export const SituacaoDoReprocessamento = ({ execucao }: { execucao: ExecucaoDeReprocessamento }) => {
  const situacao = situacaoDaExecucao(execucao);
  return (
    <Badge variant={COR_DA_SITUACAO[situacao]} className="font-normal whitespace-nowrap">
      {ROTULO_DA_SITUACAO[situacao]}
    </Badge>
  );
};

const Contagem = ({ rotulo, valor, tom }: { rotulo: string; valor: number; tom?: string }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{rotulo}</dt>
    <dd className={`text-xl font-semibold tabular-nums ${tom ?? ""}`}>{numero(valor)}</dd>
  </div>
);

/**
 * Andamento de uma execução: barra, contagens e os botões de pausar, continuar
 * e cancelar. Usado na aba Reprocessamento e na página de acompanhamento.
 */
export const AndamentoDoReprocessamento = ({ execucao, comLink = false }: { execucao: ExecucaoDeReprocessamento; comLink?: boolean }) => {
  const mudar = useMudarReprocessamento();
  const [confirmarCancelamento, setConfirmarCancelamento] = useState(false);
  const { feitas, percentual } = progresso(execucao);
  const aberta = estaAberta(execucao);
  const minutos = execucao.status === "em_andamento" ? estimativaEmMinutos(execucao, execucao.criado_em) : null;
  const temGoogle = execucao.fontes.includes("google_books");

  const agir = (acao: AcaoDoReprocessamento) =>
    mudar.mutate({ id: execucao.id, acao }, { onError: (e) => toast.error((e as Error).message) });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{descricaoDasLacunas(execucao.lacunas)}</p>
          <p className="text-xs text-muted-foreground">
            {descricaoDasFontes(execucao.fontes)} · {execucao.origem === "automatica" ? "Automático" : "Manual"} ·{" "}
            {new Date(execucao.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
          </p>
        </div>
        <SituacaoDoReprocessamento execucao={execucao} />
      </div>

      <div>
        <Progress value={percentual} className="h-2.5" aria-label="Andamento do reprocessamento" />
        <p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite">
          {numero(feitas)} de {numero(execucao.total)} obras ({percentual}%)
          {minutos !== null && ` · faltam cerca de ${minutos} min`}
        </p>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Contagem rotulo="Melhoraram" valor={execucao.melhoraram} tom="text-emerald-600 dark:text-emerald-400" />
        <Contagem rotulo="Nada encontrado" valor={execucao.sem_mudanca} />
        <Contagem rotulo="Erros" valor={execucao.erros} tom={execucao.erros ? "text-destructive" : undefined} />
        <Contagem rotulo="Faltam" valor={execucao.pendentes} />
      </dl>

      {execucao.melhoraram > 0 && (
        <p className="text-xs text-muted-foreground">
          Preenchidos até agora: {numero(execucao.generos_preenchidos)} gêneros, {numero(execucao.sinopses_preenchidas)} sinopses,{" "}
          {numero(execucao.capas_preenchidas)} capas, {numero(execucao.anos_preenchidos)} anos e {numero(execucao.paginas_preenchidas)} números de páginas.
        </p>
      )}

      {execucao.status === "em_andamento" && (
        <p className="text-xs text-muted-foreground">
          Pode fechar esta tela: o reprocessamento continua sozinho, em lotes a cada 2 minutos. Com ela aberta, anda mais rápido.
        </p>
      )}
      {execucao.status === "pausada" && execucao.motivo_pausa === "cota_google" && (
        <p className="text-sm rounded-xl bg-amber-500/10 text-amber-800 dark:text-amber-200 p-3">
          A cota do Google Books de hoje acabou. O reprocessamento volta sozinho quando a cota abrir de novo (por volta das 5h de Brasília).
          {execucao.fontes.length > 1 && " Para não esperar, continue só com as outras fontes."}
        </p>
      )}

      {(aberta || comLink) && (
        <div className="flex flex-wrap gap-2">
          {comLink && (
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link to={`/admin/reprocessamento/${execucao.id}`}>
                <Eye className="h-4 w-4" /> Ver obra por obra
              </Link>
            </Button>
          )}
          {execucao.status === "em_andamento" && (
            <Button size="sm" variant="outline" className="gap-1.5" disabled={mudar.isPending} onClick={() => agir("pausar")}>
              {mudar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />} Pausar
            </Button>
          )}
          {execucao.status === "pausada" && execucao.motivo_pausa !== "cota_google" && (
            <Button size="sm" className="gap-1.5" disabled={mudar.isPending} onClick={() => agir("continuar")}>
              {mudar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Continuar
            </Button>
          )}
          {execucao.status === "pausada" && execucao.motivo_pausa === "cota_google" && temGoogle && execucao.fontes.length > 1 && (
            <Button size="sm" className="gap-1.5" disabled={mudar.isPending} onClick={() => agir("continuar_sem_google")}>
              {mudar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Continuar sem o Google
            </Button>
          )}
          {aberta && (
            <Button size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" disabled={mudar.isPending} onClick={() => setConfirmarCancelamento(true)}>
              <Ban className="h-4 w-4" /> Cancelar
            </Button>
          )}
        </div>
      )}

      <AdminConfirmDialog
        open={confirmarCancelamento}
        onOpenChange={setConfirmarCancelamento}
        title="Cancelar o reprocessamento?"
        description={`As ${numero(execucao.pendentes)} obras que faltam saem da fila. O que já foi preenchido continua no catálogo.`}
        confirmLabel="Cancelar reprocessamento"
        onConfirm={() => {
          setConfirmarCancelamento(false);
          agir("cancelar");
        }}
      />
    </div>
  );
};
