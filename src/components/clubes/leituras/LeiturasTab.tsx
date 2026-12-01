import { useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, Calendar, CheckCircle2, ChevronDown, Target, Users, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { PercentualProgressoControl } from "@/components/leituras/PercentualProgressoControl";
import { ReadingProgressModal } from "@/components/leituras/ReadingProgressModal";
import {
  TrilhaItem,
  useClubeLeituras,
  useSalvarProgresso,
} from "@/hooks/clubes/useClubeLeituras";
import { useMetasClube, usePaginasDasObras } from "@/hooks/clubes/useCronograma";
import {
  diaComSemana,
  hojeComoDia,
  metaAtual,
  periodoDoLivro,
  prazoDaMeta,
  situacaoNaMeta,
  textoDoAlvo,
  type MetaLeitura,
} from "@/lib/cronograma";
import { cn } from "@/lib/utils";
import { AutoresDaObra } from "@/components/clubes/shared/AutoresDaObra";
import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

interface Props {
  clubeId: string;
  isMembro: boolean;
}

export const LeiturasTab = ({ clubeId, isMembro }: Props) => {
  const { data: trilhas, isLoading } = useClubeLeituras(clubeId);
  // Metas do cronograma: só quem é membro ativo (ou organiza) consegue ler.
  const { data: metas } = useMetasClube(clubeId, isMembro);
  const obrasComMeta = (trilhas ?? [])
    .filter((t) => (metas ?? []).some((m) => m.trilha_id === t.id))
    .map((t) => t.obra_id);
  const { data: paginas } = usePaginasDasObras(obrasComMeta);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-40 rounded-[var(--radius)]" />
        ))}
      </div>
    );
  }

  if (!trilhas?.length) {
    return (
      <div className="card-soft p-10 flex flex-col items-center text-center gap-2 border border-dashed border-border/60">
        <Sparkles className="w-6 h-6 text-accent" />
        <h3 className="font-display text-lg font-semibold">
          Nenhuma trilha definida
        </h3>
        <p className="text-sm text-muted-foreground max-w-md">
          O curador ainda não publicou a trilha de leituras deste clube.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-baseline justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold">Trilha de leituras</h2>
          <p className="text-sm text-muted-foreground">
            {trilhas.length} {trilhas.length === 1 ? "obra" : "obras"} na jornada coletiva
          </p>
        </div>
      </header>

      <ol className="relative flex flex-col gap-5 pl-6 before:absolute before:left-2 before:top-3 before:bottom-3 before:w-px before:bg-border">
        {trilhas.map((t, idx) => (
          <TrilhaCard
            key={t.id}
            trilha={t}
            index={idx}
            clubeId={clubeId}
            canEdit={isMembro}
            metas={(metas ?? []).filter((m) => m.trilha_id === t.id)}
            totalPaginasMeta={paginas?.[t.obra_id] ?? null}
          />
        ))}
      </ol>
    </div>
  );
};

const TrilhaCard = ({
  trilha,
  index,
  clubeId,
  canEdit,
  metas,
  totalPaginasMeta,
}: {
  trilha: TrilhaItem;
  index: number;
  clubeId: string;
  canEdit: boolean;
  metas: MetaLeitura[];
  totalPaginasMeta: number | null;
}) => {
  const meu = trilha.meu_progresso;
  const concluido = meu?.status === "concluido";
  const navigate = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [navLoading, setNavLoading] = useState(false);
  const [escolhaOpen, setEscolhaOpen] = useState(false);
  const [confirmIniciarOpen, setConfirmIniciarOpen] = useState(false);
  const [progressoOpen, setProgressoOpen] = useState(false);
  const [leituraConcluidaId, setLeituraConcluidaId] = useState<string | null>(null);
  const [usuarioLivroIdCache, setUsuarioLivroIdCache] = useState<string | null>(null);

  /**
   * Garante registro em usuario_livros seguindo regras de negócio:
   *  - Cenário 1: não existe → cria com status='quero_ler'
   *  - Cenários 2/3: já existe (quero_ler ou lendo) → reusa
   *  - Cenário 4: já existe com status='lido' → caller trata como releitura
   */
  const ensureUsuarioLivro = async (): Promise<{ id: string; status: string }> => {
    if (!user) throw new Error("Não autenticado");
    const { data: ul } = await supabase
      .from("usuario_livros")
      .select("id, status")
      .eq("user_id", user.id)
      .eq("obra_id", trilha.obra_id)
      .maybeSingle();
    if (ul?.id) return { id: ul.id as string, status: ul.status as string };
    const { data: novo, error } = await supabase
      .from("usuario_livros")
      // edicao_id é preenchido pelo trigger fn_auto_edicao_id_from_obra
      .insert({ user_id: user.id, obra_id: trilha.obra_id, status: "quero_ler" } as TablesInsert<"usuario_livros">)
      .select("id, status")
      .single();
    if (error) throw error;
    return { id: novo.id as string, status: novo.status as string };
  };

  const abrirLivro = async () => {
    if (!user || !trilha.obra) return;
    setNavLoading(true);
    try {
      const { id: usuarioLivroId, status: livroStatus } = await ensureUsuarioLivro();
      setUsuarioLivroIdCache(usuarioLivroId);

      const { data: leituras } = await supabase
        .from("usuario_leituras")
        .select("id, status, clube_id, data_fim, created_at")
        .eq("usuario_livro_id", usuarioLivroId)
        .order("created_at", { ascending: false });

      // Já existe leitura para este clube → abre direto
      const desteClube = leituras?.find((l) => l.clube_id === clubeId);
      if (desteClube) {
        navigate(`/leituras/${desteClube.id}`, { state: { fromClube: true } });
        return;
      }

      // Cenário 3: leitura individual em aberto → associa ao clube
      const abertaIndividual = leituras?.find(
        (l) => l.status !== "concluido" && !l.clube_id,
      );
      if (abertaIndividual) {
        const { error } = await supabase
          .from("usuario_leituras")
          .update({ clube_id: clubeId, tipo_origem: "clube" })
          .eq("id", abertaIndividual.id);
        if (error) throw error;
        if (livroStatus !== "lendo" && livroStatus !== "lido") {
          await supabase
            .from("usuario_livros")
            .update({ status: "lendo" })
            .eq("id", usuarioLivroId);
        }
        qc.invalidateQueries({ queryKey: ["clube-leituras", clubeId] });
        navigate(`/leituras/${abertaIndividual.id}`, { state: { fromClube: true } });
        return;
      }

      // Cenário 4: livro já foi lido → pergunta associar concluído ou reler
      const concluidaExistente = leituras?.find((l) => l.status === "concluido");
      if (livroStatus === "lido" || concluidaExistente) {
        setLeituraConcluidaId(concluidaExistente?.id ?? null);
        setEscolhaOpen(true);
        return;
      }

      // Cenário 1/2: cria nova leitura vinculada ao clube
      const today = new Date().toISOString().slice(0, 10);
      const { data: novaUL, error } = await supabase
        .from("usuario_leituras")
        .insert({
          usuario_livro_id: usuarioLivroId,
          tipo_origem: "clube",
          clube_id: clubeId,
          status: "lendo",
          data_inicio: today,
        })
        .select("id")
        .single();
      if (error) throw error;
      await supabase
        .from("usuario_livros")
        .update({ status: "lendo" })
        .eq("id", usuarioLivroId);
      navigate(`/leituras/${novaUL.id}`, { state: { fromClube: true } });
    } catch (e: any) {
      toast.error(e.message ?? "Erro ao abrir livro");
    } finally {
      setNavLoading(false);
    }
  };

  /**
   * Associa uma leitura já concluída ao clube: cria/atualiza usuario_leitura
   * vinculado ao clube com status=concluido. Não escreve em clube_progresso.
   */
  const associarConcluida = async () => {
    if (!user || !usuarioLivroIdCache) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      // Se já existe leitura concluída sem clube, associa-a; senão cria uma nova
      const { data: existente } = await supabase
        .from("usuario_leituras")
        .select("id, clube_id, status")
        .eq("usuario_livro_id", usuarioLivroIdCache)
        .eq("status", "concluido")
        .is("clube_id", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      let leituraIdAlvo = leituraConcluidaId;
      if (existente?.id) {
        const { error } = await supabase
          .from("usuario_leituras")
          .update({ clube_id: clubeId, tipo_origem: "clube" })
          .eq("id", existente.id);
        if (error) throw error;
        leituraIdAlvo = existente.id;
      } else {
        const { data: nova, error } = await supabase
          .from("usuario_leituras")
          .insert({
            usuario_livro_id: usuarioLivroIdCache,
            tipo_origem: "clube",
            clube_id: clubeId,
            status: "concluido",
            data_inicio: today,
            data_fim: today,
          })
          .select("id")
          .single();
        if (error) throw error;
        leituraIdAlvo = nova.id;
      }
      toast.success("Leitura associada ao clube como concluída");
      qc.invalidateQueries({ queryKey: ["clube-leituras", clubeId] });
      setEscolhaOpen(false);
      if (leituraIdAlvo) navigate(`/leituras/${leituraIdAlvo}`, { state: { fromClube: true } });
    } catch (e: any) {
      toast.error(e.message ?? "Erro ao associar");
    }
  };

  /**
   * Cenário 4: relê o livro. Marca usuario_livros como 'relendo' e cria nova
   * usuario_leitura vinculada ao clube. Histórico anterior é preservado.
   */
  const relerLivro = async () => {
    if (!user || !usuarioLivroIdCache) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data: novaUL, error } = await supabase
        .from("usuario_leituras")
        .insert({
          usuario_livro_id: usuarioLivroIdCache,
          tipo_origem: "clube",
          clube_id: clubeId,
          status: "lendo",
          data_inicio: today,
        })
        .select("id")
        .single();
      if (error) throw error;
      await supabase
        .from("usuario_livros")
        .update({ status: "relendo" })
        .eq("id", usuarioLivroIdCache);
      qc.invalidateQueries({ queryKey: ["clube-leituras", clubeId] });
      setEscolhaOpen(false);
      navigate(`/leituras/${novaUL.id}`, { state: { fromClube: true } });
    } catch (e: any) {
      toast.error(e.message ?? "Erro ao iniciar releitura");
    }
  };


  return (
    <motion.li
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className="relative"
    >
      <span
        className={`absolute -left-[18px] top-4 w-4 h-4 rounded-full border-2 ${
          concluido
            ? "bg-success border-success"
            : meu
            ? "bg-accent border-accent"
            : "bg-background border-border"
        }`}
      />
      <article className="card-soft p-4 flex gap-4">
        <button
          type="button"
          onClick={abrirLivro}
          disabled={navLoading || !canEdit}
          className="flex-shrink-0 self-start rounded-md focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-70"
          aria-label={`Abrir ${trilha.obra?.titulo_original ?? "obra"}`}
        >
          {trilha.obra?.capa_padrao_url ? (
            <img
              src={trilha.obra.capa_padrao_url}
              alt={trilha.obra.titulo_original}
              className="w-20 h-28 sm:w-24 sm:h-32 rounded-md object-cover shadow-sm"
            />
          ) : (
            <div className="w-20 h-28 sm:w-24 sm:h-32 rounded-md bg-secondary flex items-center justify-center">
              <BookOpen className="w-6 h-6 text-primary" />
            </div>
          )}
        </button>

        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-accent font-semibold">
                Etapa {trilha.ordem}
              </p>
              <h3
                onClick={canEdit ? abrirLivro : undefined}
                className={`font-display text-base sm:text-lg font-semibold leading-tight line-clamp-2 ${canEdit ? "cursor-pointer hover:text-primary transition-colors" : ""}`}
              >
                {trilha.obra?.titulo_original ?? "Obra"}
              </h3>
              <AutoresDaObra
                autores={trilha.obra?.autores ?? []}
                ano={trilha.obra?.ano_primeira_publicacao}
                className="mt-0.5"
              />
            </div>
            {concluido && <CheckCircle2 className="w-5 h-5 text-success flex-shrink-0" />}
          </div>

          {(trilha.data_inicio_sugerida || trilha.data_fim_sugerida) && (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {periodoDoLivro(trilha.data_inicio_sugerida, trilha.data_fim_sugerida)}
            </p>
          )}

          {metas.length > 0 && (
            <MetasDoLivro
              metas={metas}
              totalPaginas={totalPaginasMeta}
              percentual={canEdit ? meu?.percentual ?? 0 : null}
              concluiu={concluido}
            />
          )}

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1">
                <Users className="w-3 h-3" /> Coletivo
              </span>
              <span className="font-medium">
                {trilha.progresso_coletivo}%
                {trilha.total_membros > 0 && (
                  <span className="text-muted-foreground font-normal">
                    {" "}· {trilha.concluidos}/{trilha.total_membros} concluíram
                  </span>
                )}
              </span>
            </div>
            <Progress value={trilha.progresso_coletivo} className="h-1.5" />
          </div>

          {canEdit && (
            <div className="flex flex-col gap-1 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Meu progresso</span>
                <span className="font-medium text-primary">
                  {meu?.percentual ?? 0}%
                </span>
              </div>
              <Progress value={meu?.percentual ?? 0} className="h-1.5" />
              {concluido && meu?.usuario_leitura_id ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl mt-2 self-start h-8 text-xs"
                  onClick={() => navigate(`/leituras/${meu.usuario_leitura_id}`, { state: { fromClube: true } })}
                >
                  <BookOpen className="w-3 h-3" /> Ver leitura
                </Button>
              ) : meu ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl mt-2 self-start h-8 text-xs"
                  onClick={() => setProgressoOpen(true)}
                >
                  Atualizar progresso
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl mt-2 self-start h-8 text-xs"
                  onClick={() => setConfirmIniciarOpen(true)}
                  disabled={navLoading}
                >
                  Iniciar leitura
                </Button>
              )}
              <ReadingProgressModal
                open={progressoOpen}
                onOpenChange={setProgressoOpen}
                usuarioLeituraId={meu?.usuario_leitura_id ?? null}
                clubeId={clubeId}
                totalPaginas={trilha.total_paginas ?? null}
                ultimaPagina={meu?.pagina_atual ?? 0}
              />
            </div>
          )}
        </div>
      </article>

      <Dialog open={confirmIniciarOpen} onOpenChange={setConfirmIniciarOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Deseja iniciar a leitura deste livro?</DialogTitle>
            <DialogDescription>
              Ao iniciar: será criada uma nova leitura, o status do livro será alterado para “lendo” e a leitura será vinculada ao contexto do clube.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setConfirmIniciarOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-primary hover:bg-primary-hover"
              disabled={navLoading}
              onClick={async () => {
                setConfirmIniciarOpen(false);
                await abrirLivro();
              }}
            >
              Iniciar leitura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={escolhaOpen} onOpenChange={setEscolhaOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Você já leu este livro</DialogTitle>
            <DialogDescription>
              Quer associar essa leitura concluída ao clube (a obra entra como concluída na sua trilha) ou prefere começar uma releitura?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setEscolhaOpen(false)}>
              Cancelar
            </Button>
            <Button variant="outline" onClick={relerLivro}>
              Reler
            </Button>
            <Button onClick={associarConcluida} className="bg-primary hover:bg-primary-hover">
              Associar como concluído
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.li>
  );
};

const ProgressoDialog = ({
  trilha,
  clubeId,
  trigger,
}: {
  trilha: TrilhaItem;
  clubeId: string;
  trigger: React.ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span onClick={() => setOpen(true)} className="contents">{trigger}</span>
      <ReadingProgressModal
        open={open}
        onOpenChange={setOpen}
        obraId={trilha.obra_id}
        clubeId={clubeId}
        totalPaginas={trilha.total_paginas ?? null}
        ultimaPagina={trilha.meu_progresso?.pagina_atual ?? 0}
      />
    </>
  );
};

// Meta atual do cronograma e, a pedido, a lista completa (Fase 3).
const MetasDoLivro = ({
  metas,
  totalPaginas,
  percentual,
  concluiu,
}: {
  metas: MetaLeitura[];
  totalPaginas: number | null;
  /** Progresso de quem está vendo. Nulo para quem não é membro. */
  percentual: number | null;
  concluiu: boolean;
}) => {
  const [aberto, setAberto] = useState(false);
  const hoje = hojeComoDia();
  const atual = metaAtual(metas, hoje);
  const alvo = atual ? textoDoAlvo(atual.percentual_alvo, totalPaginas) : "";
  const situacao = atual && percentual !== null ? situacaoNaMeta(percentual, concluiu, atual) : null;

  return (
    <div className="rounded-xl bg-secondary/50 border border-secondary px-3 py-2 flex flex-col gap-1">
      {atual ? (
        <>
          <p className="text-xs font-semibold flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="min-w-0">Meta atual: {atual.titulo}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {alvo ? `Ler ${alvo}. ` : ""}
            Prazo: {diaComSemana(atual.data_limite)} ({prazoDaMeta(atual.data_limite, hoje)}).
          </p>
          {situacao === "alcancou" && (
            <p className="text-xs font-medium text-success flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Você já alcançou esta meta.
            </p>
          )}
          {situacao === "abaixo" && (
            <p className="text-xs font-medium text-primary">
              Você está em {percentual}%. A meta é {atual.percentual_alvo}%.
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Target className="w-3.5 h-3.5 shrink-0" /> Todas as metas deste livro já venceram.
        </p>
      )}

      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="self-start text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 mt-0.5"
      >
        <ChevronDown className={cn("w-3 h-3 transition-transform", aberto && "rotate-180")} />
        {aberto ? "Esconder cronograma" : `Ver cronograma (${metas.length === 1 ? "1 meta" : `${metas.length} metas`})`}
      </button>
      {aberto && (
        <ul className="flex flex-col gap-1.5 pt-1">
          {metas.map((m) => (
            <li
              key={m.id}
              className={cn(
                "text-[11px] leading-snug flex flex-col",
                m.data_limite < hoje ? "text-muted-foreground/70" : "text-foreground",
                atual?.id === m.id && "font-semibold",
              )}
            >
              <span>{m.titulo}</span>
              <span className="tabular-nums text-muted-foreground font-normal">
                {diaComSemana(m.data_limite)}
                {m.percentual_alvo ? ` · até ${m.percentual_alvo}% do livro` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
