import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { CheckCircle2, XCircle, ExternalLink, RefreshCw, Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { AdminEmptyState } from "@/pages/admin/components/AdminEmptyState";
import { GradeAdmin, ImagemDaGrade, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeLocal } from "@/pages/admin/hooks/useGradeAdmin";
import { emLotes } from "@/lib/gradeAdmin";

// ─────────────────────────────────────────────────────────────────────────────

interface Candidato {
  id: string;
  obra_id: string;
  qid: string;
  url_wikidata: string;
  titulo: string;
  descricao: string | null;
  ano_publicacao: number | null;
  idioma_original: string | null;
  score_namzu: number;
  dados_externos: Record<string, unknown>;
}

interface Obra {
  id: string;
  titulo_original: string;
  ano_primeira_publicacao: number | null;
  idioma_original: string | null;
  metadata_score: number | null;
  capa_padrao_url: string | null;
  candidatos: Candidato[];
}

// ─────────────────────────────────────────────────────────────────────────────

const ScorePill = ({ s }: { s: number }) => {
  const cls =
    s >= 75 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/20" :
    s >= 60 ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/20" :
              "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/20";
  return (
    <span className={`inline-flex items-center justify-center w-8 h-6 rounded text-xs font-semibold border ${cls}`}>
      {s}
    </span>
  );
};

/** Maior score entre os candidatos (null quando não há candidatos). */
const melhorScore = (o: Obra) =>
  o.candidatos.reduce<number | null>((m, c) => (m === null || c.score_namzu > m ? c.score_namzu : m), null);

// ─────────────────────────────────────────────────────────────────────────────

export const WikidataObrasTab = () => {
  const [obras, setObras] = useState<Obra[]>([]);
  const [loading, setLoading] = useState(true);
  // Obras com os candidatos à mostra. Antes havia uma obra selecionada por vez,
  // a primeira por padrão; por isso a primeira linha da grade começa aberta.
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [abertosIniciados, setAbertosIniciados] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data: obrasData, error: e1 } = await (supabase as any)
        .from("obras")
        .select("id, titulo_original, ano_primeira_publicacao, idioma_original, metadata_score, capa_padrao_url")
        .gte("metadata_score", 50)
        .lte("metadata_score", 79)
        .order("metadata_score", { ascending: false })
        .limit(1000);
      if (e1) throw e1;
      if (!obrasData?.length) { setObras([]); setLoading(false); return; }

      const ids = obrasData.map((o: any) => o.id);
      // Os candidatos vêm em lotes: centenas de ids num só filtro passam do limite do endereço.
      const lotes = await Promise.all(
        emLotes(ids).map((lote) =>
          (supabase as any)
            .from("obras_candidatos_wikidata")
            .select("id, obra_id, qid, url_wikidata, titulo, descricao, ano_publicacao, idioma_original, score_namzu, dados_externos")
            .in("obra_id", lote)
            .order("score_namzu", { ascending: false }),
        ),
      );
      const falha = lotes.find((r: any) => r.error);
      if (falha) throw falha.error;
      const cands = lotes.flatMap((r: any) => r.data ?? []);

      const byObra: Record<string, Candidato[]> = {};
      for (const c of cands ?? []) {
        if (!byObra[c.obra_id]) byObra[c.obra_id] = [];
        byObra[c.obra_id].push(c);
      }

      const merged: Obra[] = obrasData
        .map((o: any) => ({ ...o, candidatos: byObra[o.id] ?? [] }))
        .filter((o: Obra) => o.candidatos.length > 0);

      setObras(merged);
    } catch (err: any) {
      toast.error(err?.message ?? "Erro ao carregar");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const alternar = (id: string) =>
    setAbertos((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const aprovar = async (c: Candidato) => {
    setBusy(c.id);
    const obra = obras.find((o) => o.id === c.obra_id) ?? null;
    try {
      const update: Record<string, unknown> = {
        metadata_source: "wikidata",
        metadata_score: c.score_namzu,
        metadata_checked_at: new Date().toISOString(),
      };
      if (c.ano_publicacao && !obra?.ano_primeira_publicacao) update.ano_primeira_publicacao = c.ano_publicacao;
      if (c.idioma_original && !obra?.idioma_original) update.idioma_original = c.idioma_original;

      const { error: e1 } = await (supabase as any).from("obras").update(update).eq("id", c.obra_id);
      if (e1) throw e1;
      const { error: e2 } = await (supabase as any).from("obras_candidatos_wikidata").delete().eq("obra_id", c.obra_id);
      if (e2) throw e2;

      toast.success(`${c.qid} aprovado para "${obra?.titulo_original}"`);
      await load();
    } catch (err: any) {
      toast.error(err?.message ?? "Erro ao aprovar");
    } finally {
      setBusy(null);
    }
  };

  const rejeitar = async (o: Obra) => {
    setBusy(`rej-${o.id}`);
    try {
      const { error: e1 } = await (supabase as any)
        .from("obras").update({ metadata_score: -1, metadata_checked_at: new Date().toISOString() }).eq("id", o.id);
      if (e1) throw e1;
      const { error: e2 } = await (supabase as any).from("obras_candidatos_wikidata").delete().eq("obra_id", o.id);
      if (e2) throw e2;
      toast.success(`"${o.titulo_original}" descartada`);
      await load();
    } catch (err: any) {
      toast.error(err?.message ?? "Erro");
    } finally {
      setBusy(null);
    }
  };

    const valor = useCallback((o: Obra, coluna: string) => {
    switch (coluna) {
      case "titulo": return o.titulo_original;
      case "ano": return o.ano_primeira_publicacao;
      case "idioma": return o.idioma_original;
      case "candidatos": return o.candidatos.length;
      case "melhor": return melhorScore(o);
      case "score": return o.metadata_score;
      default: return null;
    }
  }, []);
  const { controle, total, visiveis } = useGradeLocal({
    chave: "wikidata-obras",
    linhas: obras,
    valor,
    ordemPadrao: { coluna: "score", direcao: "desc" },
  });

  // Na primeira carga com registros, abre a primeira obra da página.
  useEffect(() => {
    if (abertosIniciados || !visiveis.length) return;
    setAbertos(new Set([visiveis[0].id]));
    setAbertosIniciados(true);
  }, [abertosIniciados, visiveis]);

  const colunas: ColunaGrade<Obra>[] = [
    {
      id: "capa",
      rotulo: <span className="sr-only">Capa</span>,
      className: "w-12",
      celula: (o) => <ImagemDaGrade url={o.capa_padrao_url} tipo="capa" alt={`Capa de ${o.titulo_original}`} />,
    },
    {
      id: "titulo",
      rotulo: "Título",
      ordenavel: true,
      celula: (o) => <span className="font-medium">{o.titulo_original}</span>,
    },
    {
      id: "ano",
      rotulo: "Ano",
      ordenavel: true,
      className: "hidden md:table-cell text-sm text-muted-foreground tabular-nums",
      celula: (o) => o.ano_primeira_publicacao ?? "—",
    },
    {
      id: "idioma",
      rotulo: "Idioma",
      ordenavel: true,
      className: "hidden lg:table-cell text-sm text-muted-foreground",
      celula: (o) => o.idioma_original ?? "—",
    },
    {
      id: "candidatos",
      rotulo: "Candidatos",
      ordenavel: true,
      className: "text-right tabular-nums",
      celula: (o) => o.candidatos.length,
    },
    {
      id: "melhor",
      rotulo: "Melhor score",
      ordenavel: true,
      className: "hidden sm:table-cell text-right",
      celula: (o) => {
        const m = melhorScore(o);
        return m === null ? "—" : <ScorePill s={m} />;
      },
    },
    {
      id: "score",
      rotulo: "Score atual",
      ordenavel: true,
      className: "hidden sm:table-cell text-right",
      celula: (o) => <ScorePill s={o.metadata_score ?? 0} />,
    },
    {
      id: "acoes",
      rotulo: <span className="sr-only">Ações</span>,
      className: "text-right",
      celula: (o) => {
        const aberto = abertos.has(o.id);
        return (
          <Button
            size="sm" variant="ghost" className="h-7 px-2 text-xs"
            onClick={() => alternar(o.id)}
            aria-expanded={aberto}
          >
            {aberto ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <span className="ml-1">{aberto ? "Ocultar" : "Ver candidatos"}</span>
          </Button>
        );
      },
    },
  ];

  const detalhe = (obra: Obra) => {
    if (!abertos.has(obra.id)) return null;
    return (
      <div className="rounded-lg border bg-muted/10">
        {/* Obra header — compacto, sem card extra */}
        <div className="flex items-center justify-between gap-3 px-4 py-2 border-b">
          <p className="text-xs text-muted-foreground min-w-0 truncate">
            {obra.ano_primeira_publicacao ?? "—"} · {obra.idioma_original ?? "—"} · score atual: {obra.metadata_score}
          </p>
          <Button
            size="sm" variant="outline"
            className="shrink-0 text-xs text-destructive border-destructive/30 hover:bg-destructive/10 h-7 px-2"
            disabled={!!busy}
            onClick={() => rejeitar(obra)}
          >
            {busy === `rej-${obra.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3" />}
            <span className="ml-1">Sem conciliação</span>
          </Button>
        </div>

        {/* Candidatos */}
        <div className="p-3 space-y-3">
          {obra.candidatos.map((c) => {
            const ext = c.dados_externos as any;
            const autor = ext?.autor ?? ext?.autores?.[0] ?? null;
            return (
              <div key={c.id} className="flex items-start gap-3 p-3 rounded-lg border bg-card">
                {/* Score */}
                <div className="shrink-0 pt-0.5">
                  <ScorePill s={c.score_namzu} />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="font-medium text-sm leading-snug">{c.titulo}</p>
                  {c.descricao && (
                    <p className="text-xs text-muted-foreground line-clamp-2">{c.descricao}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    {c.ano_publicacao && <span>{c.ano_publicacao}</span>}
                    {c.idioma_original && <span>{c.idioma_original}</span>}
                    {autor && <span>{autor}</span>}
                    <a
                      href={c.url_wikidata} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-primary hover:underline"
                    >
                      {c.qid} <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                </div>

                {/* Aprovar */}
                <div className="shrink-0">
                  <Button
                    size="sm"
                    className="h-7 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    disabled={!!busy}
                    onClick={() => aprovar(c)}
                  >
                    {busy === c.id
                      ? <Loader2 className="h-3 w-3 animate-spin" />
                      : <CheckCircle2 className="h-3 w-3 mr-1" />}
                    Aprovar
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">
          Obras para revisar{" "}
          {!loading && (
            <span className="text-muted-foreground font-normal text-sm">({obras.length.toLocaleString("pt-BR")})</span>
          )}
        </CardTitle>
        <Button variant="ghost" size="sm" onClick={load} disabled={loading} title="Recarregar" aria-label="Recarregar">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent>
        <GradeAdmin
          colunas={colunas}
          linhas={visiveis}
          total={total}
          controle={controle}
          carregando={loading}
          idDaLinha={(o) => o.id}
          nome={{ singular: "obra", plural: "obras" }}
          classeDaLinha={(o) => (abertos.has(o.id) ? "bg-muted/40" : undefined)}
          detalhe={detalhe}
          vazio={
            <AdminEmptyState icon={CheckCircle2} title="Nenhuma obra aguarda revisão"
              description="Todas as obras com candidatos já foram conciliadas." actionLabel="Recarregar" onAction={load} />
          }
        />
      </CardContent>
    </Card>
  );
};
