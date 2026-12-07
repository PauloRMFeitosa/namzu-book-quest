import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Trash2, Pencil, BookOpen, X, Users, Tag, Globe, BookCopy } from "lucide-react";
import { AdminConfirmDialog } from "../components/AdminConfirmDialog";
import { AdminEmptyState } from "../components/AdminEmptyState";
import { AdminSearchBar } from "../components/AdminSearchBar";
import { AdminModal } from "../components/AdminModal";
import { GradeAdmin, ImagemDaGrade, type ColunaGrade } from "../components/GradeAdmin";
import { useGradeServidor, type PedidoDaGrade } from "../hooks/useGradeServidor";
import { termoParaIlike } from "@/lib/gradeAdmin";
import { BotaoReprocessarObra } from "../components/BotaoReprocessarObra";
import { EnriquecerObraWikidataDialog } from "./livros/EnriquecerObraWikidataDialog";
import { EdicoesObraSection } from "./livros/EdicoesObraSection";

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const empty = {
  titulo_original: "",
  titulo_ordenacao: "",
  slug: "",
  ano: "",
  sinopse: "",
  capa_url: "",
  idioma: "pt-BR",
  metadata_source: "",
  metadata_score: "",
};

type AbaEdicao = "dados" | "relacoes" | "edicoes";

type Autor = { id: string; nome_completo: string };

interface ObraDaGrade {
  id: string;
  titulo_original: string;
  ano_primeira_publicacao: number | null;
  idioma_original: string | null;
  capa_padrao_url: string | null;
  autor_principal: string | null;
  qtd_edicoes: number;
  created_at: string | null;
}

/** Coluna da grade → campo da view admin_obras usado na ordenação. */
const CAMPO_DA_ORDEM: Record<string, string> = {
  titulo: "titulo_ordenacao",
  autor: "autor_ordenacao",
  ano: "ano_primeira_publicacao",
  idioma: "idioma_original",
  edicoes: "qtd_edicoes",
  cadastro: "created_at",
};

async function buscarObras({ de, ate, ordem, busca }: PedidoDaGrade) {
  let consulta = (supabase as any)
    .from("admin_obras")
    .select("id, titulo_original, ano_primeira_publicacao, idioma_original, capa_padrao_url, autor_principal, qtd_edicoes, created_at", { count: "exact" });
  const termo = termoParaIlike(busca);
  if (termo) consulta = consulta.or(`titulo_original.ilike.*${termo}*,autor_principal.ilike.*${termo}*`);
  const campo = ordem ? CAMPO_DA_ORDEM[ordem.coluna] : null;
  consulta = campo
    ? consulta.order(campo, { ascending: ordem!.direcao === "asc", nullsFirst: false }).order("id")
    : consulta.order("created_at", { ascending: false }).order("id");
  const { data, error, count } = await consulta.range(de, ate);
  if (error) throw error;
  return { linhas: (data ?? []) as ObraDaGrade[], total: count ?? 0 };
}

const dataCurta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
type Genero = { id: string; nome: string };

export const LivrosTab = () => {
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [wikidataTarget, setWikidataTarget] = useState<{ id: string; titulo_original: string } | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState<"create" | "edit" | null>(null);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [abaEdicao, setAbaEdicao] = useState<AbaEdicao>("dados");

  // Author + genre lists (loaded once)
  const [autoresList, setAutoresList] = useState<Autor[]>([]);
  const [generosList, setGenerosList] = useState<Genero[]>([]);

  // Current modal selection (sets of IDs)
  const [autorIds, setAutorIds] = useState<Set<string>>(new Set());
  const [generoIds, setGeneroIds] = useState<Set<string>>(new Set());
  const [autorSearch, setAutorSearch] = useState("");
  const [generoSearch, setGeneroSearch] = useState("");

  // ── Loaders ─────────────────────────────────────────────
  const buscar = useCallback(buscarObras, []);
  const grade = useGradeServidor<ObraDaGrade>({
    chave: "livros",
    busca: search,
    ordemPadrao: { coluna: "cadastro", direcao: "desc" },
    buscar,
  });
  const load = grade.recarregar;

  const loadLists = useCallback(async () => {
    const [{ data: aut }, { data: gen }] = await Promise.all([
      (supabase as any).from("autores").select("id, nome_completo").order("nome_ordenacao").limit(1000),
      (supabase as any).from("generos").select("id, nome").order("nome").limit(500),
    ]);
    setAutoresList(aut ?? []);
    setGenerosList(gen ?? []);
  }, []);

  useEffect(() => { loadLists(); }, [loadLists]);

  // ── Helpers ──────────────────────────────────────────────
  const toggleAutor = (id: string) =>
    setAutorIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const toggleGenero = (id: string) =>
    setGeneroIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // ── Modal openers ────────────────────────────────────────
  const openCreate = () => {
    setEditing(null);
    setForm(empty);
    setAutorIds(new Set());
    setGeneroIds(new Set());
    setAutorSearch("");
    setGeneroSearch("");
    setModalOpen("create");
  };

  const startEdit = async (r: ObraDaGrade, aba: AbaEdicao = "dados") => {
    setEditing(r);
    setForm({
      ...empty,
      titulo_original: r.titulo_original ?? "",
      ano: r.ano_primeira_publicacao?.toString() ?? "",
      capa_url: r.capa_padrao_url ?? "",
      idioma: r.idioma_original ?? "pt-BR",
    });
    setAutorIds(new Set());
    setGeneroIds(new Set());
    setAutorSearch("");
    setGeneroSearch("");
    setAbaEdicao(aba);
    setModalOpen("edit");

    // Carrega todos os campos da obra + relações em paralelo
    const [{ data: obra }, { data: oas }, { data: ogs }] = await Promise.all([
      (supabase as any)
        .from("obras")
        .select("titulo_ordenacao, slug, sinopse_padrao, capa_padrao_url, metadata_source, metadata_score")
        .eq("id", r.id)
        .single(),
      (supabase as any).from("obra_autores").select("autor_id").eq("obra_id", r.id),
      (supabase as any).from("obra_generos").select("genero_id").eq("obra_id", r.id),
    ]);
    if (obra) {
      setForm((f) => ({
        ...f,
        titulo_ordenacao: obra.titulo_ordenacao ?? "",
        slug: obra.slug ?? "",
        sinopse: obra.sinopse_padrao ?? "",
        capa_url: obra.capa_padrao_url ?? "",
        metadata_source: obra.metadata_source ?? "",
        metadata_score: obra.metadata_score?.toString() ?? "",
      }));
    }
    setAutorIds(new Set((oas ?? []).map((oa: any) => oa.autor_id)));
    setGeneroIds(new Set((ogs ?? []).map((og: any) => og.genero_id)));
  };

  // ── Relations helper ─────────────────────────────────────
  const saveRelations = async (obraId: string) => {
    await Promise.all([
      (supabase as any).from("obra_autores").delete().eq("obra_id", obraId),
      (supabase as any).from("obra_generos").delete().eq("obra_id", obraId),
    ]);
    const inserts: Promise<any>[] = [];
    if (autorIds.size > 0) {
      inserts.push(
        (supabase as any).from("obra_autores").insert(
          [...autorIds].map((aid, i) => ({ obra_id: obraId, autor_id: aid, funcao: "autor", ordem: i + 1 }))
        )
      );
    }
    if (generoIds.size > 0) {
      inserts.push(
        (supabase as any).from("obra_generos").insert(
          [...generoIds].map((gid) => ({ obra_id: obraId, genero_id: gid }))
        )
      );
    }
    await Promise.all(inserts);
  };

  // ── CRUD ─────────────────────────────────────────────────
  const buildPayload = () => ({
    titulo_original: form.titulo_original.trim(),
    titulo_ordenacao: form.titulo_ordenacao.trim() || form.titulo_original.trim(),
    idioma_original: form.idioma.trim() || "pt-BR",
    sinopse_padrao: form.sinopse || null,
    capa_padrao_url: form.capa_url.trim() || null,
    ano_primeira_publicacao: form.ano ? Number(form.ano) : null,
    metadata_source: form.metadata_source.trim() || null,
    metadata_score: form.metadata_score ? Number(form.metadata_score) : null,
  });

  const create = async () => {
    if (!form.titulo_original) return toast.error("Título obrigatório");
    setSaving(true);
    const slug = form.slug.trim()
      ? slugify(form.slug)
      : slugify(form.titulo_original) + "-" + Date.now().toString(36).slice(-4);
    const { data: newObra, error } = await (supabase as any)
      .from("obras").insert({ ...buildPayload(), slug }).select("id").single();
    if (error) {
      setSaving(false);
      return toast.error(error.code === "23505" ? "Já existe outro livro com este slug" : error.message);
    }
    await saveRelations(newObra.id);
    toast.success("Livro criado");
    setSaving(false);
    setModalOpen(null);
    load();
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!form.titulo_original.trim()) return toast.error("Título obrigatório");
    const slug = slugify(form.slug);
    if (!slug) return toast.error("Slug obrigatório");
    setSaving(true);
    const { error } = await (supabase as any)
      .from("obras")
      .update({
        ...buildPayload(),
        slug,
        updated_at: new Date().toISOString(),
        // Capa trocada pelo admin deixa de ser a foto provisória do leitor (docs/capa-do-livro.md).
        ...((form.capa_url.trim() || null) !== (editing.capa_padrao_url ?? null) ? { capa_origem: null } : {}),
      })
      .eq("id", editing.id);
    if (error) {
      setSaving(false);
      return toast.error(error.code === "23505" ? "Já existe outro livro com este slug" : error.message);
    }
    await saveRelations(editing.id);
    toast.success("Livro atualizado");
    setSaving(false);
    setModalOpen(null);
    setEditing(null);
    load();
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await (supabase as any).from("obras").delete().eq("id", deleteTarget);
    if (error) return toast.error(error.message);
    toast.success("Excluído");
    setDeleteTarget(null); load();
  };

  // ── Filtered lists for multi-selects ─────────────────────
  const filteredAutores = autoresList.filter((a) =>
    a.nome_completo.toLowerCase().includes(autorSearch.toLowerCase())
  );
  const filteredGeneros = generosList.filter((g) =>
    g.nome.toLowerCase().includes(generoSearch.toLowerCase())
  );
  const selectedAutoresList = autoresList.filter((a) => autorIds.has(a.id));
  const selectedGenerosList = generosList.filter((g) => generoIds.has(g.id));

  // ── Form JSX ──────────────────────────────────────────────
  const dadosFields = (
    <div className="space-y-3">
      <div>
        <Label>Título original <span className="text-destructive">*</span></Label>
        <Input value={form.titulo_original} onChange={(e) => setForm({ ...form, titulo_original: e.target.value })} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>Título para ordenação</Label>
          <Input value={form.titulo_ordenacao} onChange={(e) => setForm({ ...form, titulo_ordenacao: e.target.value })} placeholder="Igual ao título se vazio" />
        </div>
        <div>
          <Label>Slug {modalOpen === "edit" && <span className="text-destructive">*</span>}</Label>
          <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder={modalOpen === "create" ? "Gerado automaticamente se vazio" : ""} />
        </div>
        <div>
          <Label>Ano de publicação</Label>
          <Input type="number" placeholder="ex: 1956" value={form.ano} onChange={(e) => setForm({ ...form, ano: e.target.value })} />
        </div>
        <div>
          <Label>Idioma original</Label>
          <Input value={form.idioma} onChange={(e) => setForm({ ...form, idioma: e.target.value })} placeholder="pt-BR, en, es…" />
        </div>
      </div>
      <div>
        <Label>Capa padrão (URL)</Label>
        <div className="flex gap-3 items-start">
          <Input value={form.capa_url} onChange={(e) => setForm({ ...form, capa_url: e.target.value })} placeholder="https://…" />
          {form.capa_url && <img src={form.capa_url} alt="" className="w-10 h-14 object-cover rounded shrink-0 bg-muted" />}
        </div>
      </div>
      <div>
        <Label>Sinopse</Label>
        <Textarea rows={5} value={form.sinopse} onChange={(e) => setForm({ ...form, sinopse: e.target.value })} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>Fonte dos metadados</Label>
          <Input value={form.metadata_source} onChange={(e) => setForm({ ...form, metadata_source: e.target.value })} placeholder="manual, wikidata…" />
        </div>
        <div>
          <Label>Score dos metadados</Label>
          <Input type="number" value={form.metadata_score} onChange={(e) => setForm({ ...form, metadata_score: e.target.value })} />
        </div>
      </div>
    </div>
  );

  const relacoesFields = (
    <div className="space-y-4">
      {/* Autores */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <Label className="text-sm font-medium">Autores</Label>
          {autorIds.size > 0 && (
            <span className="text-xs text-muted-foreground ml-auto">{autorIds.size} selecionado{autorIds.size !== 1 ? "s" : ""}</span>
          )}
        </div>
        {selectedAutoresList.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {selectedAutoresList.map((a) => (
              <Badge key={a.id} variant="secondary" className="gap-1 pr-1">
                {a.nome_completo}
                <button onClick={() => toggleAutor(a.id)} className="hover:text-destructive transition-colors">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <Input
          placeholder="Filtrar autores…"
          value={autorSearch}
          onChange={(e) => setAutorSearch(e.target.value)}
          className="h-8 text-sm"
        />
        <div className="border rounded-md max-h-36 overflow-y-auto">
          {filteredAutores.length === 0 ? (
            <p className="text-xs text-muted-foreground p-3 text-center">Nenhum resultado</p>
          ) : (
            filteredAutores.map((a) => (
              <label key={a.id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-muted/50 cursor-pointer text-sm">
                <Checkbox
                  checked={autorIds.has(a.id)}
                  onCheckedChange={() => toggleAutor(a.id)}
                />
                {a.nome_completo}
              </label>
            ))
          )}
        </div>
      </div>

      {/* Gêneros */}
      <div className="border-t pt-4 space-y-2">
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-muted-foreground" />
          <Label className="text-sm font-medium">Gêneros</Label>
          {generoIds.size > 0 && (
            <span className="text-xs text-muted-foreground ml-auto">{generoIds.size} selecionado{generoIds.size !== 1 ? "s" : ""}</span>
          )}
        </div>
        {selectedGenerosList.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {selectedGenerosList.map((g) => (
              <Badge key={g.id} variant="outline" className="gap-1 pr-1">
                {g.nome}
                <button onClick={() => toggleGenero(g.id)} className="hover:text-destructive transition-colors">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <Input
          placeholder="Filtrar gêneros…"
          value={generoSearch}
          onChange={(e) => setGeneroSearch(e.target.value)}
          className="h-8 text-sm"
        />
        <div className="border rounded-md max-h-36 overflow-y-auto">
          {filteredGeneros.length === 0 ? (
            <p className="text-xs text-muted-foreground p-3 text-center">Nenhum resultado</p>
          ) : (
            filteredGeneros.map((g) => (
              <label key={g.id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-muted/50 cursor-pointer text-sm">
                <Checkbox
                  checked={generoIds.has(g.id)}
                  onCheckedChange={() => toggleGenero(g.id)}
                />
                {g.nome}
              </label>
            ))
          )}
        </div>
      </div>
    </div>
  );

  // ── Grade ────────────────────────────────────────────────
  const edicoesTexto = (n: number) => `${n} ${n === 1 ? "edição" : "edições"}`;
  const colunas: ColunaGrade<ObraDaGrade>[] = [
    {
      id: "capa",
      rotulo: <span className="sr-only">Capa</span>,
      className: "w-12",
      celula: (r) => <ImagemDaGrade url={r.capa_padrao_url} tipo="capa" alt={`Capa de ${r.titulo_original}`} />,
    },
    {
      id: "titulo",
      rotulo: "Título",
      ordenavel: true,
      className: "font-medium",
      celula: (r) => (
        <>
          <button type="button" className="text-left hover:underline" onClick={() => startEdit(r)}>
            {r.titulo_original}
          </button>
          <p className="md:hidden text-xs font-normal text-muted-foreground">
            {r.autor_principal ?? "—"}
            <span className="sm:hidden"> · {edicoesTexto(r.qtd_edicoes)}</span>
          </p>
        </>
      ),
    },
    {
      id: "autor",
      rotulo: "Autor principal",
      ordenavel: true,
      className: "hidden md:table-cell text-sm text-muted-foreground",
      celula: (r) => r.autor_principal ?? "—",
    },
    {
      id: "ano",
      rotulo: "Ano",
      ordenavel: true,
      className: "hidden lg:table-cell text-muted-foreground tabular-nums",
      celula: (r) => r.ano_primeira_publicacao ?? "—",
    },
    {
      id: "idioma",
      rotulo: "Idioma",
      ordenavel: true,
      className: "hidden lg:table-cell text-xs text-muted-foreground",
      celula: (r) => r.idioma_original ?? "—",
    },
    {
      id: "edicoes",
      rotulo: "Edições",
      ordenavel: true,
      className: "hidden sm:table-cell",
      celula: (r) => (
        <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => startEdit(r, "edicoes")} aria-label={edicoesTexto(r.qtd_edicoes)}>
          <BookCopy className="w-3.5 h-3.5" />{r.qtd_edicoes}
        </Button>
      ),
    },
    {
      id: "cadastro",
      rotulo: "Cadastro",
      ordenavel: true,
      className: "hidden xl:table-cell text-xs text-muted-foreground tabular-nums",
      celula: (r) => dataCurta(r.created_at),
    },
    {
      id: "acoes",
      rotulo: "Ações",
      className: "text-right",
      celula: (r) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => startEdit(r)} title="Editar livro" aria-label={`Editar ${r.titulo_original}`}><Pencil className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" className="sm:hidden" onClick={() => startEdit(r, "edicoes")} title="Edições" aria-label={`Edições de ${r.titulo_original}`}><BookCopy className="w-4 h-4" /></Button>
          <BotaoReprocessarObra obra={r} aoTerminar={load} />
          <Button size="sm" variant="ghost" onClick={() => setWikidataTarget({ id: r.id, titulo_original: r.titulo_original })} title="Enriquecer via Wikidata" aria-label={`Enriquecer ${r.titulo_original} via Wikidata`}><Globe className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleteTarget(r.id)} title="Excluir" aria-label={`Excluir ${r.titulo_original}`}><Trash2 className="w-4 h-4" /></Button>
        </div>
      ),
    },
  ];

  // ── Render ────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <AdminSearchBar value={search} onChange={setSearch} placeholder="Buscar por título ou autor..." />
        <Button size="sm" className="shrink-0" onClick={openCreate}>
          <Plus className="w-4 h-4" />Novo livro
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Livros{" "}
            {!grade.carregando && (
              <span className="text-muted-foreground font-normal text-sm">({grade.total.toLocaleString("pt-BR")})</span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {grade.erro && <p className="mb-3 text-sm text-destructive">Não foi possível carregar os livros: {grade.erro}</p>}
          <GradeAdmin
            colunas={colunas}
            linhas={grade.linhas}
            total={grade.total}
            controle={grade.controle}
            carregando={grade.carregando}
            idDaLinha={(r) => r.id}
            nome={{ singular: "livro", plural: "livros" }}
            vazio={
              <AdminEmptyState
                icon={BookOpen}
                title="Nenhum livro encontrado"
                description={search ? `Nenhum resultado para "${search}".` : "Ainda não há livros cadastrados."}
                actionLabel="Novo livro"
                onAction={openCreate}
              />
            }
          />
        </CardContent>
      </Card>

      {/* Create modal */}
      <AdminModal
        open={modalOpen === "create"}
        onOpenChange={(o) => !o && setModalOpen(null)}
        title="Cadastrar livro"
        onConfirm={create}
        confirmLabel="Criar"
        isLoading={saving}
        size="lg"
      >
        <div className="space-y-4">
          {dadosFields}
          <div className="border-t pt-4">{relacoesFields}</div>
          <p className="text-xs text-muted-foreground">As edições podem ser cadastradas depois que o livro for criado.</p>
        </div>
      </AdminModal>

      {/* Edit modal */}
      <AdminModal
        open={modalOpen === "edit"}
        onOpenChange={(o) => { if (!o) { setModalOpen(null); setEditing(null); } }}
        title="Editar livro"
        description={editing?.titulo_original}
        onConfirm={saveEdit}
        confirmLabel="Salvar livro"
        isLoading={saving}
        size="lg"
      >
        <Tabs value={abaEdicao} onValueChange={(v) => setAbaEdicao(v as AbaEdicao)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="dados">Dados</TabsTrigger>
            <TabsTrigger value="relacoes">Autores e gêneros</TabsTrigger>
            <TabsTrigger value="edicoes">Edições</TabsTrigger>
          </TabsList>
          <TabsContent value="dados" className="pt-2">{dadosFields}</TabsContent>
          <TabsContent value="relacoes" className="pt-2">{relacoesFields}</TabsContent>
          <TabsContent value="edicoes" className="pt-2">
            {editing && (
              <>
                <EdicoesObraSection obraId={editing.id} tituloObra={editing.titulo_original} onChange={load} />
                <p className="text-xs text-muted-foreground mt-3">Alterações nas edições são salvas individualmente.</p>
              </>
            )}
          </TabsContent>
        </Tabs>
      </AdminModal>

      <AdminConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Excluir livro?"
        description="Este livro será removido permanentemente do catálogo, incluindo vínculos com autores e gêneros."
        onConfirm={doDelete}
      />

      {wikidataTarget && (
        <EnriquecerObraWikidataDialog
          obra={wikidataTarget}
          open={!!wikidataTarget}
          onClose={(refresh) => {
            setWikidataTarget(null);
            if (refresh) load();
          }}
        />
      )}
    </div>
  );
};
