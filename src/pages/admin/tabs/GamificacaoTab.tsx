import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GradeAdmin, type ColunaGrade } from "../components/GradeAdmin";
import { useGradeLocal } from "../hooks/useGradeAdmin";

export const GamificacaoTab = () => {
  const [stats, setStats] = useState({ totalUsers: 0, totalXP: 0, conquistas: 0 });
  const [top, setTop] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const [{ data: perfis }, { count: conqCount }] = await Promise.all([
        supabase.from("gamificacao_perfis").select("user_id, xp_total, nivel, streak_atual").order("xp_total", { ascending: false }),
        supabase.from("usuario_conquistas").select("*", { count: "exact", head: true }),
      ]);
      const list = perfis ?? [];
      setStats({
        totalUsers: list.length,
        totalXP: list.reduce((s, p: any) => s + (p.xp_total ?? 0), 0),
        conquistas: conqCount ?? 0,
      });
      setTop(list.slice(0, 20));
      setLoading(false);
    };
    load();
  }, []);

  // Posição no ranking pela ordem de XP, que não muda ao reordenar a grade.
  const posicao = useMemo(() => new Map(top.map((p, i) => [p.user_id, i + 1])), [top]);

  const valor = useCallback(
    (p: any, coluna: string) => {
      switch (coluna) {
        case "posicao": return posicao.get(p.user_id) ?? null;
        case "usuario": return p.user_id;
        case "nivel": return p.nivel ?? 0;
        case "xp_total": return p.xp_total ?? 0;
        case "streak_atual": return p.streak_atual ?? 0;
        default: return null;
      }
    },
    [posicao],
  );
  const { controle, total, visiveis } = useGradeLocal({
    chave: "gamificacao-ranking",
    linhas: top,
    valor,
    ordemPadrao: { coluna: "xp_total", direcao: "desc" },
  });

  const colunas: ColunaGrade<any>[] = [
    { id: "posicao", rotulo: "#", ordenavel: true, className: "tabular-nums", celula: (p) => posicao.get(p.user_id) },
    { id: "usuario", rotulo: "Usuário", ordenavel: true, className: "font-mono text-xs", celula: (p) => `${p.user_id.slice(0, 8)}…` },
    { id: "nivel", rotulo: "Nível", ordenavel: true, celula: (p) => p.nivel },
    { id: "xp_total", rotulo: "XP", ordenavel: true, celula: (p) => p.xp_total },
    { id: "streak_atual", rotulo: "Streak", ordenavel: true, celula: (p) => p.streak_atual },
  ];

  if (loading) return <p className="text-sm text-muted-foreground py-6">Carregando…</p>;

  return (
    <div className="space-y-4 mt-4">
      <div className="grid grid-cols-3 gap-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Usuários</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{stats.totalUsers}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">XP total</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{stats.totalXP}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Conquistas</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{stats.conquistas}</CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Top 20 — Ranking</CardTitle></CardHeader>
        <CardContent>
          <GradeAdmin
            colunas={colunas}
            linhas={visiveis}
            total={total}
            controle={controle}
            idDaLinha={(p) => p.user_id}
            nome={{ singular: "usuário", plural: "usuários" }}
            vazio={<p className="py-6 text-center text-sm text-muted-foreground">Sem dados</p>}
          />
        </CardContent>
      </Card>
    </div>
  );
};
