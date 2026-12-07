import { useCallback, useState } from "react";
import { toast } from "sonner";
import { Link, useNavigate } from "react-router-dom";
import { RefreshCcw, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AdminConfirmDialog } from "@/pages/admin/components/AdminConfirmDialog";
import { AdminEmptyState } from "@/pages/admin/components/AdminEmptyState";
import { AndamentoDoReprocessamento, SituacaoDoReprocessamento } from "@/pages/admin/components/AndamentoDoReprocessamento";
import { GradeAdmin, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeLocal } from "@/pages/admin/hooks/useGradeAdmin";
import { useResumoDaImportacao } from "@/hooks/admin/useCargasAcervo";
import {
  useConduzirReprocessamento,
  useExecucoesDeReprocessamento,
  useLimparGeneros,
  useLimpezaDeGeneros,
  useSaudeDoCatalogo,
  type ExecucaoDeReprocessamento,
} from "@/hooks/admin/useReprocessamento";
import { LACUNAS, ROTULO_DA_LACUNA, ROTULO_DA_ORIGEM, descricaoDasFontes, descricaoDasLacunas, estaAberta, progresso } from "@/lib/reprocessamento";

const NOVO = "/admin/reprocessamento/novo";
const numero = (n: number) => n.toLocaleString("pt-BR");
const data = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Admin > Reprocessamento > Livros (docs/reprocessamento-catalogo.md).
export const LivrosReprocessamento = () => {
  const navigate = useNavigate();
  const saude = useSaudeDoCatalogo();
  const { data: resumo } = useResumoDaImportacao();
  const { data: execucoes = [], isLoading, isFetching, refetch } = useExecucoesDeReprocessamento();
  const aberta = execucoes.find(estaAberta) ?? null;
  useConduzirReprocessamento(aberta);
  const limpeza = useLimpezaDeGeneros();
  const limpar = useLimparGeneros();
  const [confirmarLimpeza, setConfirmarLimpeza] = useState(false);
  const g = limpeza.data;
  const foraDaLista = g ? g.trocar + g.remover : 0;

  const limparGeneros = () => {
    setConfirmarLimpeza(false);
    limpar.mutate(undefined, {
      onSuccess: (r) => toast.success(`Gêneros limpos: ${numero(r.trocar)} trocados pelo gênero certo e ${numero(r.remover)} apagados.`),
      onError: (e) => toast.error(`Não foi possível limpar os gêneros: ${(e as Error).message}`),
    });
  };

  const s = saude.data;
  const cotaLivre = resumo ? Math.max(0, resumo.limiteDiario - resumo.reserva - resumo.consultasHoje) : null;

  const valor = useCallback((e: ExecucaoDeReprocessamento, coluna: string) => {
    switch (coluna) {
      case "execucao": return descricaoDasLacunas(e.lacunas);
      case "criada": return e.criado_em;
      case "obras": return e.total;
      case "melhoraram": return e.melhoraram;
      case "nada": return e.sem_mudanca;
      case "erros": return e.erros;
      case "situacao": return e.status;
      default: return null;
    }
  }, []);
  const { controle, total, visiveis } = useGradeLocal({
    chave: "reprocessamento-execucoes",
    linhas: execucoes,
    valor,
    ordemPadrao: { coluna: "criada", direcao: "desc" },
  });

  const colunas: ColunaGrade<ExecucaoDeReprocessamento>[] = [
    {
      id: "execucao",
      rotulo: "Reprocessamento",
      ordenavel: true,
      className: "min-w-[13rem]",
      celula: (e) => (
        <Link to={`/admin/reprocessamento/${e.id}`} className="block hover:underline">
          <span className="font-medium">{descricaoDasLacunas(e.lacunas)}</span>
          <span className="block text-xs text-muted-foreground">
            {descricaoDasFontes(e.fontes)} · {ROTULO_DA_ORIGEM[e.origem] ?? e.origem}
          </span>
          <span className="mt-1 block sm:hidden">
            <SituacaoDoReprocessamento execucao={e} />
          </span>
        </Link>
      ),
    },
    { id: "criada", rotulo: "Criado em", ordenavel: true, className: "hidden lg:table-cell text-xs text-muted-foreground whitespace-nowrap", celula: (e) => data(e.criado_em) },
    { id: "obras", rotulo: "Obras", ordenavel: true, className: "text-right tabular-nums", celula: (e) => numero(e.total) },
    { id: "melhoraram", rotulo: "Melhoraram", ordenavel: true, className: "text-right tabular-nums font-medium", celula: (e) => numero(e.melhoraram) },
    { id: "nada", rotulo: "Nada encontrado", ordenavel: true, className: "hidden md:table-cell text-right tabular-nums", celula: (e) => numero(e.sem_mudanca) },
    { id: "erros", rotulo: "Erros", ordenavel: true, className: "hidden md:table-cell text-right tabular-nums", celula: (e) => numero(e.erros) },
    {
      id: "situacao",
      rotulo: "Situação",
      ordenavel: true,
      className: "hidden sm:table-cell",
      celula: (e) => (
        <span className="flex items-center gap-2">
          <SituacaoDoReprocessamento execucao={e} />
          {estaAberta(e) && <span className="text-xs text-muted-foreground tabular-nums">{progresso(e).percentual}%</span>}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground max-w-2xl">
          Escolha o que falta nas obras e onde buscar. Cada obra passa pelo Google Books, depois pelo Open Library e depois pela Wikipedia, e só o que está vazio é preenchido.
        </p>
        <Button size="sm" className="shrink-0" onClick={() => navigate(NOVO)} disabled={!!aberta} title={aberta ? "Já há um reprocessamento aberto" : undefined}>
          <Sparkles className="w-4 h-4" /> Novo reprocessamento
        </Button>
      </div>

      {aberta && (
        <Card className="border-primary/40">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <RefreshCw className={`w-4 h-4 ${aberta.status === "em_andamento" ? "animate-spin" : ""}`} /> Reprocessamento aberto
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AndamentoDoReprocessamento execucao={aberta} comLink />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              O que falta no catálogo{" "}
              {s && <span className="text-muted-foreground font-normal text-sm">({numero(s.total)} obras, nota média {s.nota_media})</span>}
            </CardTitle>
            <CardDescription>Os mesmos números da Saúde do catálogo. Toque em Reprocessar para começar por aquela falta.</CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={() => saude.refetch()} disabled={saude.isFetching} aria-label="Atualizar números">
            <RefreshCcw className={`w-4 h-4 ${saude.isFetching ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {saude.error ? (
            <p role="alert" className="text-sm text-destructive">Não foi possível ler os números do catálogo: {(saude.error as Error).message}</p>
          ) : (
            LACUNAS.map((lacuna) => {
              const quantas = s?.[lacuna] ?? 0;
              const parte = s?.total ? Math.round((quantas / s.total) * 100) : 0;
              return (
                <div key={lacuna} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span>{ROTULO_DA_LACUNA[lacuna]}</span>
                      <span className="text-muted-foreground tabular-nums">{s ? `${numero(quantas)} (${parte}%)` : "—"}</span>
                    </div>
                    <Progress value={parte} className="h-1.5 mt-1" />
                  </div>
                  <Button size="sm" variant="outline" className="shrink-0" disabled={!quantas || !!aberta} onClick={() => navigate(`${NOVO}?lacuna=${lacuna}`)}>
                    Reprocessar
                  </Button>
                </div>
              );
            })
          )}
          <p className="text-xs text-muted-foreground pt-1">
            {s && `${numero(s.sem_isbn)} obras não têm ISBN: são buscadas pelo título e pelo autor, e não recebem número de páginas. `}
            {cotaLivre !== null && `Cota do Google Books livre hoje: ${numero(cotaLivre)} consultas (uma por obra).`}
          </p>
        </CardContent>
      </Card>

      {foraDaLista > 0 && g && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Gêneros fora da lista <span className="text-muted-foreground font-normal text-sm">({numero(foraDaLista)} de {numero(g.generos)})</span>
            </CardTitle>
            <CardDescription>
              Entraram sem filtro, em inglês ou como marcação interna das fontes. A limpeza troca os que têm equivalente pelo gênero certo e apaga os outros.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {g.trocar > 0 && (
              <p>
                <span className="font-medium">{numero(g.trocar)} trocados:</span>{" "}
                <span className="text-muted-foreground break-words">{g.exemplos_trocar.join("; ")}{g.trocar > g.exemplos_trocar.length ? "…" : ""}</span>
              </p>
            )}
            {g.remover > 0 && (
              <p>
                <span className="font-medium">{numero(g.remover)} apagados:</span>{" "}
                <span className="text-muted-foreground break-words">{g.exemplos_remover.join("; ")}{g.remover > g.exemplos_remover.length ? "…" : ""}</span>
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {numero(g.obras_que_mudam)} obras mudam. {numero(g.obras_sem_genero)} ficam sem gênero e entram em "Sem gênero" para o próximo reprocessamento.
            </p>
            <Button size="sm" variant="outline" onClick={() => setConfirmarLimpeza(true)} disabled={limpar.isPending}>
              {limpar.isPending ? "Limpando…" : "Limpar gêneros"}
            </Button>
          </CardContent>
        </Card>
      )}

      <AdminConfirmDialog
        open={confirmarLimpeza}
        onOpenChange={setConfirmarLimpeza}
        title="Limpar os gêneros fora da lista?"
        description={
          g
            ? `${numero(g.trocar)} gêneros são trocados pelo gênero certo e ${numero(g.remover)} são apagados. ${numero(g.obras_sem_genero)} obras ficam sem gênero até o próximo reprocessamento. Não dá para desfazer.`
            : undefined
        }
        confirmLabel="Limpar gêneros"
        onConfirm={limparGeneros}
      />

      <Card>
        <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Histórico <span className="text-muted-foreground font-normal text-sm">({numero(total)})</span>
            </CardTitle>
            <CardDescription>Abra um reprocessamento para ver, obra por obra, o que cada fonte trouxe.</CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Atualizar histórico">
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
            idDaLinha={(e) => e.id}
            nome={{ singular: "reprocessamento", plural: "reprocessamentos" }}
            vazio={
              <AdminEmptyState
                icon={Sparkles}
                title="Nenhum reprocessamento ainda"
                description="Escolha o que falta nas obras e as fontes para começar."
                actionLabel="Novo reprocessamento"
                onAction={() => navigate(NOVO)}
              />
            }
          />
        </CardContent>
      </Card>
    </div>
  );
};
