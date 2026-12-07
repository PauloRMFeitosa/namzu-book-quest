import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, BookOpen, Database, Gauge } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AdminSearchBar } from "@/pages/admin/components/AdminSearchBar";
import { BotaoReprocessarObra } from "@/pages/admin/components/BotaoReprocessarObra";
import { GradeAdmin, ImagemDaGrade, type ColunaGrade } from "@/pages/admin/components/GradeAdmin";
import { useGradeServidor, type PedidoDaGrade } from "@/pages/admin/hooks/useGradeServidor";
import { useSaudeDoCatalogo } from "@/hooks/admin/useReprocessamento";
import { termoParaIlike } from "@/lib/gradeAdmin";
import { LACUNAS, ROTULO_DA_LACUNA } from "@/lib/reprocessamento";

// Admin > Saúde do catálogo. Os números vêm do banco (views admin_saude_catalogo
// e admin_obras_qualidade), então valem para o catálogo inteiro. A mesma nota
// escolhe as obras em Admin > Reprocessamento.

type ObraComNota = {
  id: string;
  titulo_original: string;
  capa_padrao_url: string | null;
  autor_principal: string | null;
  metadata_source: string | null;
  nota: number;
  tem_genero: boolean;
  tem_sinopse: boolean;
  tem_capa: boolean;
  tem_ano: boolean;
  tem_paginas: boolean;
};

const CAMPO_DA_ORDEM: Record<string, string> = {
  titulo: "titulo_original",
  nota: "nota",
  genero: "tem_genero",
  sinopse: "tem_sinopse",
  capa: "tem_capa",
  ano: "tem_ano",
  paginas: "tem_paginas",
  origem: "metadata_source",
};

const ORIGEM: Record<string, string> = {
  google_books: "Google Books",
  open_library: "Open Library",
  wikidata: "Wikipedia",
  wikipedia: "Wikipedia",
  manual: "Manual",
};

async function buscarObras({ de, ate, ordem, busca }: PedidoDaGrade) {
  let consulta = (supabase as any)
    .from("admin_obras_qualidade")
    .select("id, titulo_original, capa_padrao_url, autor_principal, metadata_source, nota, tem_genero, tem_sinopse, tem_capa, tem_ano, tem_paginas", { count: "exact" });
  const termo = termoParaIlike(busca);
  if (termo) consulta = consulta.or(`titulo_original.ilike.*${termo}*,autor_principal.ilike.*${termo}*`);
  const campo = ordem ? CAMPO_DA_ORDEM[ordem.coluna] : null;
  consulta = campo
    ? consulta.order(campo, { ascending: ordem!.direcao === "asc", nullsFirst: false }).order("id")
    : consulta.order("nota", { ascending: true }).order("id");
  const { data, error, count } = await consulta.range(de, ate);
  if (error) throw error;
  return { linhas: (data ?? []) as ObraComNota[], total: count ?? 0 };
}

const notaBadge = (n: number) => {
  if (n >= 70) return <Badge className="whitespace-nowrap bg-emerald-500/15 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">Bom ({n})</Badge>;
  if (n >= 50) return <Badge className="whitespace-nowrap bg-amber-500/15 hover:bg-amber-500/15 text-amber-700 dark:text-amber-300">Regular ({n})</Badge>;
  return <Badge className="whitespace-nowrap bg-destructive/15 hover:bg-destructive/15 text-destructive">Ruim ({n})</Badge>;
};

const simNao = (b: boolean) =>
  b ? (
    <Badge variant="outline" className="text-emerald-600 dark:text-emerald-400 border-emerald-500/30">Sim</Badge>
  ) : (
    <Badge variant="outline" className="text-destructive border-destructive/30">Não</Badge>
  );

const numero = (n: number) => n.toLocaleString("pt-BR");

export const SaudeCatalogoTab = () => {
  const navigate = useNavigate();
  const { data: s, isLoading, error } = useSaudeDoCatalogo();
  const [busca, setBusca] = useState("");
  const buscar = useCallback(buscarObras, []);
  const grade = useGradeServidor<ObraComNota>({ chave: "saude-catalogo", busca, ordemPadrao: { coluna: "nota", direcao: "asc" }, buscar });

  if (isLoading) return <p className="text-sm text-muted-foreground mt-4">Carregando catálogo…</p>;
  if (error || !s) return <p role="alert" className="text-sm text-destructive mt-4">Não foi possível ler a saúde do catálogo: {(error as Error | null)?.message}</p>;

  const parte = (v: number) => (s.total ? Math.round((v / s.total) * 100) : 0);

  const Linha = ({ rotulo, valor, cor, acao }: { rotulo: string; valor: number; cor?: string; acao?: () => void }) => (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-2 text-sm">
          <span className="flex items-center gap-2">
            {cor && <span className={`inline-block w-2 h-2 rounded-full ${cor}`} />}
            {rotulo}
          </span>
          <span className="text-muted-foreground tabular-nums">
            {numero(valor)} ({parte(valor)}%)
          </span>
        </div>
        <Progress value={parte(valor)} className="h-1.5 mt-1" />
      </div>
      {acao && (
        <Button size="sm" variant="outline" className="shrink-0" disabled={!valor} onClick={acao}>
          Reprocessar
        </Button>
      )}
    </div>
  );

  const colunas: ColunaGrade<ObraComNota>[] = [
    { id: "imagem", rotulo: "", className: "w-12", celula: (o) => <ImagemDaGrade url={o.capa_padrao_url} tipo="capa" alt={o.titulo_original} /> },
    {
      id: "titulo",
      rotulo: "Título",
      ordenavel: true,
      className: "max-w-[6.5rem] sm:max-w-[260px]",
      celula: (o) => (
        <>
          <p className="font-medium truncate">{o.titulo_original}</p>
          <p className="text-xs text-muted-foreground truncate">{o.autor_principal ?? "Sem autor"}</p>
        </>
      ),
    },
    {
      id: "nota",
      rotulo: "Nota",
      ordenavel: true,
      // O botão vai junto da nota: no fim da linha ele some no celular.
      celula: (o) => (
        <span className="flex items-center gap-1">
          {notaBadge(o.nota)}
          <BotaoReprocessarObra obra={o} aoTerminar={grade.recarregar} />
        </span>
      ),
    },
    { id: "genero", rotulo: "Gênero", ordenavel: true, className: "hidden sm:table-cell", celula: (o) => simNao(o.tem_genero) },
    { id: "sinopse", rotulo: "Sinopse", ordenavel: true, className: "hidden sm:table-cell", celula: (o) => simNao(o.tem_sinopse) },
    { id: "capa", rotulo: "Capa", ordenavel: true, className: "hidden md:table-cell", celula: (o) => simNao(o.tem_capa) },
    { id: "ano", rotulo: "Ano", ordenavel: true, className: "hidden md:table-cell", celula: (o) => simNao(o.tem_ano) },
    { id: "paginas", rotulo: "Páginas", ordenavel: true, className: "hidden md:table-cell", celula: (o) => simNao(o.tem_paginas) },
    {
      id: "origem",
      rotulo: "Origem",
      ordenavel: true,
      className: "hidden lg:table-cell text-xs text-muted-foreground",
      celula: (o) => ORIGEM[o.metadata_source ?? "manual"] ?? o.metadata_source,
    },
  ];

  return (
    <div className="space-y-6 mt-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <BookOpen className="w-4 h-4" /> Visão geral
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-muted-foreground">Total de obras</p>
            <p className="text-3xl font-bold text-primary">{numero(s.total)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Nota média do catálogo</p>
            <p className="text-3xl font-bold">{s.nota_media}/100</p>
            <Progress value={s.nota_media} className="h-2 mt-2" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> O que falta
          </CardTitle>
          <CardDescription>Reprocessar busca o que falta no Google Books, no Open Library e na Wikipedia.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {[...LACUNAS]
            .sort((a, b) => s[b] - s[a])
            .map((lacuna) => (
              <Linha key={lacuna} rotulo={ROTULO_DA_LACUNA[lacuna]} valor={s[lacuna]} acao={() => navigate(`/admin/reprocessamento/novo?lacuna=${lacuna}`)} />
            ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Gauge className="w-4 h-4" /> Distribuição da nota
          </CardTitle>
          <CardDescription>Título 10, sinopse 25, capa 20, idioma 10, ano 10 e gênero 25.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Linha rotulo="Excelente (90 ou mais)" valor={s.excelente} cor="bg-emerald-500" />
          <Linha rotulo="Bom (70 a 89)" valor={s.bom} cor="bg-sky-500" />
          <Linha rotulo="Regular (50 a 69)" valor={s.regular} cor="bg-amber-500" />
          <Linha rotulo="Ruim (menos de 50)" valor={s.ruim} cor="bg-destructive" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Database className="w-4 h-4" /> Origem dos dados
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Linha rotulo="Google Books" valor={s.origem_google} />
          <Linha rotulo="Open Library" valor={s.origem_open_library} />
          <Linha rotulo="Wikipedia" valor={s.origem_wikipedia} />
          <Linha rotulo="Manual ou sem origem" valor={s.origem_manual} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Obras por nota</CardTitle>
          <CardDescription>Das piores para as melhores. Toque no cabeçalho para ordenar por outra coluna.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <AdminSearchBar value={busca} onChange={setBusca} placeholder="Buscar por título ou autor" />
          {grade.erro && <p role="alert" className="text-sm text-destructive">{grade.erro}</p>}
          <GradeAdmin
            colunas={colunas}
            linhas={grade.linhas}
            total={grade.total}
            controle={grade.controle}
            carregando={grade.carregando}
            idDaLinha={(o) => o.id}
            nome={{ singular: "obra", plural: "obras" }}
            vazio={<p className="text-sm text-muted-foreground">Nenhuma obra encontrada.</p>}
          />
        </CardContent>
      </Card>
    </div>
  );
};
