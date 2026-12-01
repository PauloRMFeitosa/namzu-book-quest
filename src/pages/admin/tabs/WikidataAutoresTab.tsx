import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { CheckCircle2, XCircle, ExternalLink, RefreshCw, Loader2, User, ChevronDown, ChevronRight } from "lucide-react";
import { AdminEmptyState } from "@/pages/admin/components/AdminEmptyState";
import { GradeAdmin, ImagemDaGrade, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeLocal } from "@/pages/admin/hooks/useGradeAdmin";
import { emLotes } from "@/lib/gradeAdmin";

// ─────────────────────────────────────────────────────────────────────────────

interface Candidato {
  id: string;
  autor_id: string;
  qid: string;
  url_wikidata: string;
  nome: string;
  descricao: string | null;
  data_nascimento: string | null;
  data_falecimento: string | null;
  nacionalidade: string | null;
  foto_url: string | null;
  score_namzu: number;
}

interface Autor {
  id: string;
  nome_completo: string;
  foto_url: string | null;
  nacionalidade: string | null;
  status_conciliacao: string;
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

const SITUACAO: Record<string, string> = {
  conciliado: "Conciliado",
  pendente: "Pendente",
  revisao_manual: "Revisão manual",
  nao_encontrado: "Não encontrado",
};

const fmtDate = (d: string | null) => {
  if (!d) return null;
  return d.slice(0, 4); // só o ano
};

/** Maior score entre os candidatos (null quando não há candidatos). */
const melhorScore = (a: Autor) =>
  a.candidatos.reduce<number | null>((m, c) => (m === null || c.score_namzu > m ? c.score_namzu : m), null);

// ─────────────────────────────────────────────────────────────────────────────

export const WikidataAutoresTab = () => {
  const [autores, setAutores] = useState<Autor[]>([]);
  const [loading, setLoading] = useState(true);
  // Autores com os candidatos à mostra. Antes havia um autor selecionado por
  // vez, o primeiro por padrão; por isso a primeira linha da grade começa aberta.
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [abertosIniciados, setAbertosIniciados] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      // 1. autores com status revisao_manual
      const { data: autoresData, error: e1 } = await (supabase as any)
        .from("autores")
        .select("id, nome_completo, foto_url, nacionalidade, status_conciliacao")
        .eq("status_conciliacao", "revisao_manual")
        .order("nome_completo")
        .limit(1000);
      if (e1) throw e1;
      if (!autoresData?.length) { setAutores([]); setLoading(false); return; }

      const ids = autoresData.map((a: any) => a.id);

      // 2. candidatos para esses autores
      // Os candidatos vêm em lotes: centenas de ids num só filtro passam do limite do endereço.
      const lotes = await Promise.all(
        emLotes(ids).map((lote) =>
          (supabase as any)
            .from("autores_candidatos_wikidata")
            .select("id, autor_id, qid, url_wikidata, nome, descricao, data_nascimento, data_falecimento, nacionalidade, foto_url, score_namzu")
            .in("autor_id", lote)
            .order("score_namzu", { ascending: false }),
        ),
      );
      const falha = lotes.find((r: any) => r.error);
      if (falha) throw falha.error;
      const cands = lotes.flatMap((r: any) => r.data ?? []);

      const byAutor: Record<string, Candidato[]> = {};
      for (const c of cands ?? []) {
        if (!byAutor[c.autor_id]) byAutor[c.autor_id] = [];
        byAutor[c.autor_id].push(c);
      }

      const merged: Autor[] = autoresData
        .map((a: any) => ({ ...a, candidatos: byAutor[a.id] ?? [] }))
        .filter((a: Autor) => a.candidatos.length > 0);

      setAutores(merged);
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

  // Aprovar: aplica dados do candidato ao autor
  const aprovar = async (c: Candidato) => {
    setBusy(c.id);
    const autor = autores.find((a) => a.id === c.autor_id) ?? null;
    try {
      const update: Record<string, unknown> = {
        status_conciliacao: "conciliado",
        tentativas_conciliacao: 0,
        data_ultima_conciliacao: new Date().toISOString(),
      };
      if (c.foto_url && !autor?.foto_url) update.foto_url = c.foto_url;
      if (c.descricao) update.descricao = c.descricao;
      if (c.data_nascimento) update.data_nascimento = c.data_nascimento;
      if (c.data_falecimento) update.data_falecimento = c.data_falecimento;
      if (c.nacionalidade && !autor?.nacionalidade) update.nacionalidade = c.nacionalidade;

      const { error: e1 } = await (supabase as any).from("autores").update(update).eq("id", c.autor_id);
      if (e1) throw e1;
      const { error: e2 } = await (supabase as any).from("autores_candidatos_wikidata").delete().eq("autor_id", c.autor_id);
      if (e2) throw e2;

      toast.success(`${c.qid} aprovado para "${autor?.nome_completo}"`);
      await load();
    } catch (err: any) {
      toast.error(err?.message ?? "Erro ao aprovar");
    } finally {
      setBusy(null);
    }
  };

  // Rejeitar: marca como nao_encontrado, descarta candidatos
  const rejeitar = async (a: Autor) => {
    setBusy(`rej-${a.id}`);
    try {
      const { error: e1 } = await (supabase as any)
        .from("autores")
        .update({ status_conciliacao: "nao_encontrado", data_ultima_conciliacao: new Date().toISOString() })
        .eq("id", a.id);
      if (e1) throw e1;
      const { error: e2 } = await (supabase as any).from("autores_candidatos_wikidata").delete().eq("autor_id", a.id);
      if (e2) throw e2;
      toast.success(`"${a.nome_completo}" marcado sem conciliação`);
      await load();
    } catch (err: any) {
      toast.error(err?.message ?? "Erro");
    } finally {
      setBusy(null);
    }
  };

    const valor = useCallback((a: Autor, coluna: string) => {
    switch (coluna) {
      case "nome": return a.nome_completo;
      case "nacionalidade": return a.nacionalidade;
      case "candidatos": return a.candidatos.length;
      case "melhor": return melhorScore(a);
      case "situacao": return SITUACAO[a.status_conciliacao] ?? a.status_conciliacao;
      default: return null;
    }
  }, []);
  const { controle, total, visiveis } = useGradeLocal({
    chave: "wikidata-autores",
    linhas: autores,
    valor,
    ordemPadrao: { coluna: "nome", direcao: "asc" },
  });

  // Na primeira carga com registros, abre o primeiro autor da página.
  useEffect(() => {
    if (abertosIniciados || !visiveis.length) return;
    setAbertos(new Set([visiveis[0].id]));
    setAbertosIniciados(true);
  }, [abertosIniciados, visiveis]);

  const colunas: ColunaGrade<Autor>[] = [
    {
      id: "foto",
      rotulo: <span className="sr-only">Foto</span>,
      className: "w-12",
      celula: (a) => <ImagemDaGrade url={a.foto_url} tipo="foto" alt={a.nome_completo} />,
    },
    {
      id: "nome",
      rotulo: "Nome",
      ordenavel: true,
      celula: (a) => <span className="font-medium">{a.nome_completo}</span>,
    },
    {
      id: "nacionalidade",
      rotulo: "Nacionalidade",
      ordenavel: true,
      className: "hidden md:table-cell text-sm text-muted-foreground",
      celula: (a) => a.nacionalidade ?? "—",
    },
    {
      id: "candidatos",
      rotulo: "Candidatos",
      ordenavel: true,
      className: "text-right tabular-nums",
      celula: (a) => a.candidatos.length,
    },
    {
      id: "melhor",
      rotulo: "Melhor score",
      ordenavel: true,
      className: "hidden sm:table-cell text-right",
      celula: (a) => {
        const m = melhorScore(a);
        return m === null ? "—" : <ScorePill s={m} />;
      },
    },
    {
      id: "situacao",
      rotulo: "Conciliação",
      ordenavel: true,
      className: "hidden lg:table-cell",
      celula: (a) => (
        <Badge variant="outline" className="font-normal">
          {SITUACAO[a.status_conciliacao] ?? a.status_conciliacao}
        </Badge>
      ),
    },
    {
      id: "acoes",
      rotulo: <span className="sr-only">Ações</span>,
      className: "text-right",
      celula: (a) => {
        const aberto = abertos.has(a.id);
        return (
          <Button
            size="sm" variant="ghost" className="h-7 px-2 text-xs"
            onClick={() => alternar(a.id)}
            aria-expanded={aberto}
          >
            {aberto ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <span className="ml-1">{aberto ? "Ocultar" : "Ver candidatos"}</span>
          </Button>
        );
      },
    },
  ];

  const detalhe = (autor: Autor) => {
    if (!abertos.has(autor.id)) return null;
    return (
      <div className="rounded-lg border bg-muted/10">
        {/* Autor header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2 border-b">
          <p className="text-xs text-muted-foreground min-w-0 truncate">
            {autor.nacionalidade ?? "Nacionalidade desconhecida"}
          </p>
          <Button
            size="sm" variant="outline"
            className="shrink-0 text-xs text-destructive border-destructive/30 hover:bg-destructive/10 h-7 px-2"
            disabled={!!busy}
            onClick={() => rejeitar(autor)}
          >
            {busy === `rej-${autor.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3" />}
            <span className="ml-1">Sem conciliação</span>
          </Button>
        </div>

        {/* Candidatos */}
        <div className="p-3 space-y-3">
          {autor.candidatos.map((c) => (
            <div key={c.id} className="flex items-start gap-3 p-3 rounded-lg border bg-card">
              {/* Foto do candidato */}
              <div className="shrink-0">
                {c.foto_url ? (
                  <img src={c.foto_url} alt={c.nome} className="h-14 w-10 rounded object-cover" />
                ) : (
                  <div className="h-14 w-10 rounded bg-muted flex items-center justify-center">
                    <User className="h-4 w-4 text-muted-foreground" />
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <ScorePill s={c.score_namzu} />
                  <p className="font-medium text-sm leading-snug">{c.nome}</p>
                </div>
                {c.descricao && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{c.descricao}</p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                  {(c.data_nascimento || c.data_falecimento) && (
                    <span>
                      {fmtDate(c.data_nascimento) ?? "?"}
                      {c.data_falecimento ? ` – ${fmtDate(c.data_falecimento)}` : ""}
                    </span>
                  )}
                  {c.nacionalidade && <span>{c.nacionalidade}</span>}
                  <a
                    href={c.url_wikidata} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-primary hover:underline"
                  >
                    {c.qid} <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                {/* Campos que serão aplicados */}
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {c.foto_url && !autor.foto_url && (
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 rounded px-1.5 py-0.5">+ foto</span>
                  )}
                  {c.descricao && (
                    <span className="text-[10px] bg-blue-500/10 text-blue-700 dark:text-blue-300 rounded px-1.5 py-0.5">+ bio</span>
                  )}
                  {c.data_nascimento && (
                    <span className="text-[10px] bg-purple-500/10 text-purple-700 dark:text-purple-300 rounded px-1.5 py-0.5">+ nascimento</span>
                  )}
                  {c.data_falecimento && (
                    <span className="text-[10px] bg-purple-500/10 text-purple-700 dark:text-purple-300 rounded px-1.5 py-0.5">+ falecimento</span>
                  )}
                  {c.nacionalidade && !autor.nacionalidade && (
                    <span className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 rounded px-1.5 py-0.5">+ nacionalidade</span>
                  )}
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
          ))}
        </div>
      </div>
    );
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">
          Autores para revisar{" "}
          {!loading && (
            <span className="text-muted-foreground font-normal text-sm">({autores.length.toLocaleString("pt-BR")})</span>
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
          idDaLinha={(a) => a.id}
          nome={{ singular: "autor", plural: "autores" }}
          classeDaLinha={(a) => (abertos.has(a.id) ? "bg-muted/40" : undefined)}
          detalhe={detalhe}
          vazio={
            <AdminEmptyState icon={CheckCircle2} title="Nenhum autor aguarda revisão"
              description="Todos os autores com candidatos já foram conciliados." actionLabel="Recarregar" onAction={load} />
          }
        />
      </CardContent>
    </Card>
  );
};
