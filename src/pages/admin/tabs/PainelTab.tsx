import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, BookOpen, Building2, CalendarDays, CheckCircle2, UserCheck, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminPainel } from "@/hooks/admin/useAdminPainel";
import { haQuantoTempo, nomeDoEvento, pendenciasDoPainel, situacaoDoClube, type ClubeNoPainel, type SituacaoDoClube } from "@/lib/adminPainel";
import { quandoDoEncontro } from "@/lib/encontros";
import { BarrasPorDia, Bloco, ErroDoPainel, Indicador, SeletorDePeriodo, SeloDaSituacao } from "@/components/painel/PartesDoPainel";
import { GradeAdmin, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeLocal } from "@/pages/admin/hooks/useGradeAdmin";

// Ordem da coluna Situação: do clube em uso ao desativado.
const ORDEM_DA_SITUACAO: Record<SituacaoDoClube, number> = { em_uso: 0, parado: 1, sem_uso: 2, desativado: 3 };

const COLUNAS_DOS_CLUBES: ColunaGrade<ClubeNoPainel>[] = [
  {
    id: "clube",
    rotulo: "Clube",
    ordenavel: true,
    className: "min-w-[12rem]",
    celula: (c) => (
      <>
        <Link to={`/clubes/${c.id}`} className="font-medium hover:underline">
          {c.nome}
        </Link>
        <p className="text-xs text-muted-foreground">{c.organizador ?? "Sem organizador"}</p>
      </>
    ),
  },
  { id: "situacao", rotulo: "Situação", ordenavel: true, celula: (c) => <SeloDaSituacao situacao={situacaoDoClube(c)} /> },
  { id: "membros", rotulo: "Membros", ordenavel: true, className: "text-right tabular-nums", celula: (c) => c.membros },
  { id: "acoes", rotulo: "Ações", ordenavel: true, className: "text-right tabular-nums", celula: (c) => c.acoes_no_periodo },
  { id: "ultima", rotulo: "Última ação", ordenavel: true, className: "text-muted-foreground", celula: (c) => haQuantoTempo(c.ultima_atividade) },
  {
    id: "proximo",
    rotulo: "Próximo encontro",
    ordenavel: true,
    className: "text-muted-foreground",
    celula: (c) => (c.proximo_encontro ? quandoDoEncontro(c.proximo_encontro) : "Nenhum"),
  },
];

/** Clubes ativos do período, na grade padrão do Admin. */
const ClubesDoPainel = ({ clubes, dias }: { clubes: ClubeNoPainel[]; dias: number }) => {
  const valor = useCallback((c: ClubeNoPainel, coluna: string) => {
    switch (coluna) {
      case "clube": return c.nome;
      case "situacao": return ORDEM_DA_SITUACAO[situacaoDoClube(c)];
      case "membros": return c.membros;
      case "acoes": return c.acoes_no_periodo;
      case "ultima": return c.ultima_atividade;
      case "proximo": return c.proximo_encontro;
      default: return null;
    }
  }, []);
  const { controle, total, visiveis } = useGradeLocal({
    chave: "painel-clubes",
    linhas: clubes,
    valor,
    ordemPadrao: { coluna: "ultima", direcao: "desc" },
    dependencias: [dias],
  });
  return (
    <GradeAdmin
      colunas={COLUNAS_DOS_CLUBES}
      linhas={visiveis}
      total={total}
      controle={controle}
      idDaLinha={(c) => c.id}
      nome={{ singular: "clube ativo", plural: "clubes ativos" }}
      vazio={<p className="text-sm text-muted-foreground py-2">Nenhum clube ativo.</p>}
    />
  );
};

// Tela inicial do Admin: o que está acontecendo no produto e o que pede atenção.
export const PainelTab = ({ onIrPara }: { onIrPara: (secao: string) => void }) => {
  const [dias, setDias] = useState(14);
  const { data: painel, isLoading, isFetching, refetch, error } = useAdminPainel(dias);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }
  if (error || !painel) return <ErroDoPainel erro={error} />;

  const t = painel.totais;
  const pendencias = pendenciasDoPainel(painel);
  const clubesAtivos = painel.clubes.filter((c) => c.ativo);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Visão do produto nos últimos {painel.dias} dias.</p>
        <SeletorDePeriodo dias={dias} onMudar={setDias} atualizando={isFetching} onAtualizar={() => refetch()} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Indicador rotulo="Usuários" valor={t.usuarios} detalhe={`${t.usuarios_novos} novos no período`} icone={Users} />
        <Indicador rotulo="Ativos (7 dias)" valor={t.usuarios_ativos_7d} detalhe="Entraram ou fizeram alguma ação" icone={UserCheck} />
        <Indicador rotulo="Clubes ativos" valor={t.clubes_ativos} detalhe={`${t.clubes_com_atividade_7d} com ação em 7 dias`} icone={Building2} />
        <Indicador rotulo="Membros" valor={t.membros_ativos} detalhe={`${t.pedidos_pendentes} pedidos pendentes`} icone={UserPlus} />
        <Indicador rotulo="Encontros" valor={t.encontros_proximos} detalhe="Marcados daqui para a frente" icone={CalendarDays} />
        <Indicador rotulo="Acervo" valor={t.obras} detalhe="Obras cadastradas" icone={BookOpen} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Bloco titulo="Ações por dia" descricao="Tudo o que organizadores e membros fizeram nos clubes." className="xl:col-span-2">
          <BarrasPorDia serie={painel.eventos_por_dia} rotulo="Ações por dia" />
        </Bloco>

        <Bloco titulo="Precisa de atenção">
          {pendencias.length === 0 ? (
            <p className="text-sm text-muted-foreground flex items-center gap-2 py-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> Nada pendente agora.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {pendencias.map((p) => (
                <li key={p.texto}>
                  <button
                    type="button"
                    onClick={() => onIrPara(p.secao)}
                    className="w-full flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted transition-colors"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span className="flex-1 min-w-0">{p.texto}</span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Bloco>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Bloco
          titulo="Clubes"
          descricao={`${clubesAtivos.length} ativos. Do mais recente em atividade para o mais parado.`}
          className="xl:col-span-2"
          acao={
            <Button variant="outline" size="sm" onClick={() => onIrPara("clubes")}>
              Ver todos
            </Button>
          }
        >
          <ClubesDoPainel clubes={clubesAtivos} dias={painel.dias} />
        </Bloco>

        <Bloco
          titulo="O que mais foi usado"
          descricao={`Nos últimos ${painel.dias} dias.`}
          acao={
            <Button variant="outline" size="sm" onClick={() => onIrPara("metricas")}>
              Métricas
            </Button>
          }
        >
          {painel.eventos_por_tipo.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">Nenhuma ação registrada neste período.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {painel.eventos_por_tipo.slice(0, 8).map((e) => (
                <li key={e.evento} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{nomeDoEvento(e.evento)}</span>
                  <span className="tabular-nums font-medium">{e.total}</span>
                </li>
              ))}
            </ul>
          )}
        </Bloco>
      </div>
    </div>
  );
};
