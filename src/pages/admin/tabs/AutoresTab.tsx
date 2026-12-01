import { useCallback, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, User } from "lucide-react";
import { AdminConfirmDialog } from "../components/AdminConfirmDialog";
import { AdminEmptyState } from "../components/AdminEmptyState";
import { AdminSearchBar } from "../components/AdminSearchBar";
import { AdminModal } from "../components/AdminModal";
import { GradeAdmin, ImagemDaGrade, type ColunaGrade } from "../components/GradeAdmin";
import { useGradeServidor, type PedidoDaGrade } from "../hooks/useGradeServidor";
import { termoParaIlike } from "@/lib/gradeAdmin";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const buildOrdenacao = (nome: string) => {
  const parts = nome.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[parts.length - 1]}, ${parts.slice(0, -1).join(" ")}` : nome.trim();
};

interface AutorDaGrade {
  id: string;
  nome_completo: string;
  nome_ordenacao: string | null;
  nacionalidade: string | null;
  data_nascimento: string | null;
  data_falecimento: string | null;
  foto_url: string | null;
  descricao: string | null;
  status_conciliacao: string | null;
  qtd_obras: number;
}

/** Coluna da grade → campo da view admin_autores usado na ordenação. */
const CAMPO_DA_ORDEM: Record<string, string> = {
  nome: "nome_ordenacao",
  nacionalidade: "nacionalidade",
  vida: "data_nascimento",
  obras: "qtd_obras",
  situacao: "status_conciliacao",
};

const SITUACAO: Record<string, { rotulo: string; variante: "default" | "secondary" | "outline" | "destructive" }> = {
  conciliado: { rotulo: "Conciliado", variante: "default" },
  pendente: { rotulo: "Pendente", variante: "secondary" },
  revisao_manual: { rotulo: "Revisão manual", variante: "outline" },
  nao_encontrado: { rotulo: "Não encontrado", variante: "outline" },
};

const ano = (data: string | null) => (data ? data.slice(0, 4) : null);

async function buscarAutores({ de, ate, ordem, busca }: PedidoDaGrade) {
  let consulta = (supabase as any)
    .from("admin_autores")
    .select("id, nome_completo, nome_ordenacao, nacionalidade, data_nascimento, data_falecimento, foto_url, descricao, status_conciliacao, qtd_obras", { count: "exact" });
  const termo = termoParaIlike(busca);
  if (termo) consulta = consulta.or(`nome_completo.ilike.*${termo}*,nacionalidade.ilike.*${termo}*`);
  const campo = ordem ? CAMPO_DA_ORDEM[ordem.coluna] : null;
  consulta = campo
    ? consulta.order(campo, { ascending: ordem!.direcao === "asc", nullsFirst: false }).order("id")
    : consulta.order("nome_ordenacao").order("id");
  const { data, error, count } = await consulta.range(de, ate);
  if (error) throw error;
  return { linhas: (data ?? []) as AutorDaGrade[], total: count ?? 0 };
}

const empty = {
  nome_completo: "",
  nacionalidade: "",
  data_nascimento: "",
  data_falecimento: "",
  foto_url: "",
  descricao: "",
};

export const AutoresTab = () => {
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState<"create" | "edit" | null>(null);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<AutorDaGrade | null>(null);
  const [saving, setSaving] = useState(false);

  const buscar = useCallback(buscarAutores, []);
  const grade = useGradeServidor<AutorDaGrade>({
    chave: "autores",
    busca: search,
    ordemPadrao: { coluna: "nome", direcao: "asc" },
    buscar,
  });
  const load = grade.recarregar;

  // ── Modal openers ─────────────────────────────────────────
  const openCreate = () => {
    setEditing(null);
    setForm(empty);
    setModalOpen("create");
  };

  const startEdit = (r: AutorDaGrade) => {
    setEditing(r);
    setForm({
      nome_completo: r.nome_completo ?? "",
      nacionalidade: r.nacionalidade ?? "",
      data_nascimento: r.data_nascimento ?? "",
      data_falecimento: r.data_falecimento ?? "",
      foto_url: r.foto_url ?? "",
      descricao: r.descricao ?? "",
    });
    setModalOpen("edit");
  };

  // ── CRUD ──────────────────────────────────────────────────
  const buildPayload = () => ({
    nome_completo: form.nome_completo.trim(),
    nome_normalizado: norm(form.nome_completo),
    nome_ordenacao: buildOrdenacao(form.nome_completo),
    nome_cadastro: form.nome_completo.trim(),
    nacionalidade: form.nacionalidade || null,
    data_nascimento: form.data_nascimento || null,
    data_falecimento: form.data_falecimento || null,
    foto_url: form.foto_url || null,
    descricao: form.descricao || null,
  });

  const create = async () => {
    if (!form.nome_completo.trim()) return toast.error("Nome obrigatório");
    setSaving(true);
    const { error } = await (supabase as any).from("autores").insert(buildPayload());
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Autor criado");
    setModalOpen(null);
    load();
  };

  const saveEdit = async () => {
    if (!editing || !form.nome_completo.trim()) return;
    setSaving(true);
    const { error } = await (supabase as any).from("autores").update(buildPayload()).eq("id", editing.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Autor atualizado");
    setModalOpen(null);
    setEditing(null);
    load();
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await (supabase as any).from("autores").delete().eq("id", deleteTarget);
    if (error) return toast.error(error.message);
    toast.success("Autor excluído");
    setDeleteTarget(null); load();
  };

  // ── Form JSX ──────────────────────────────────────────────
  const formFields = (
    <div className="space-y-3">
      <div>
        <Label>Nome completo <span className="text-destructive">*</span></Label>
        <Input
          value={form.nome_completo}
          onChange={(e) => setForm({ ...form, nome_completo: e.target.value })}
          placeholder="Ex: Machado de Assis"
        />
      </div>
      <div>
        <Label>Nacionalidade</Label>
        <Input
          value={form.nacionalidade}
          onChange={(e) => setForm({ ...form, nacionalidade: e.target.value })}
          placeholder="Ex: Brasileira"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Data de nascimento</Label>
          <Input
            type="date"
            value={form.data_nascimento}
            onChange={(e) => setForm({ ...form, data_nascimento: e.target.value })}
          />
        </div>
        <div>
          <Label>Data de falecimento</Label>
          <Input
            type="date"
            value={form.data_falecimento}
            onChange={(e) => setForm({ ...form, data_falecimento: e.target.value })}
          />
        </div>
      </div>
      <div>
        <Label>Foto (URL)</Label>
        <Input
          value={form.foto_url}
          onChange={(e) => setForm({ ...form, foto_url: e.target.value })}
          placeholder="https://…"
        />
      </div>
      <div>
        <Label>Biografia</Label>
        <Textarea
          rows={4}
          value={form.descricao}
          onChange={(e) => setForm({ ...form, descricao: e.target.value })}
          placeholder="Breve descrição do autor…"
        />
      </div>
    </div>
  );

  // ── Grade ──────────────────────────────────────────────────
  const colunas: ColunaGrade<AutorDaGrade>[] = [
    {
      id: "foto",
      rotulo: <span className="sr-only">Foto</span>,
      className: "w-12",
      celula: (r) => <ImagemDaGrade url={r.foto_url} tipo="foto" alt={r.nome_completo} />,
    },
    {
      id: "nome",
      rotulo: "Nome",
      ordenavel: true,
      celula: (r) => <span className="font-medium">{r.nome_completo}</span>,
    },
    {
      id: "nacionalidade",
      rotulo: "Nacionalidade",
      ordenavel: true,
      className: "hidden md:table-cell text-sm text-muted-foreground",
      celula: (r) => r.nacionalidade ?? "—",
    },
    {
      id: "vida",
      rotulo: "Vida",
      ordenavel: true,
      className: "hidden lg:table-cell text-sm text-muted-foreground tabular-nums",
      celula: (r) =>
        ano(r.data_nascimento) || ano(r.data_falecimento)
          ? `${ano(r.data_nascimento) ?? "?"}${r.data_falecimento ? `–${ano(r.data_falecimento)}` : ""}`
          : "—",
    },
    {
      id: "obras",
      rotulo: "Obras",
      ordenavel: true,
      className: "text-right tabular-nums",
      celula: (r) => r.qtd_obras,
    },
    {
      id: "situacao",
      rotulo: "Conciliação",
      ordenavel: true,
      className: "hidden sm:table-cell",
      celula: (r) => {
        const s = SITUACAO[r.status_conciliacao ?? ""];
        return s ? <Badge variant={s.variante} className="font-normal">{s.rotulo}</Badge> : "—";
      },
    },
    {
      id: "acoes",
      rotulo: "Ações",
      className: "text-right",
      celula: (r) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => startEdit(r)} title="Editar" aria-label={`Editar ${r.nome_completo}`}>
            <Pencil className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleteTarget(r.id)} title="Excluir" aria-label={`Excluir ${r.nome_completo}`}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      ),
    },
  ];

  // ── Render ─────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <AdminSearchBar value={search} onChange={setSearch} placeholder="Buscar por nome ou nacionalidade..." />
        <Button size="sm" className="shrink-0" onClick={openCreate}>
          <Plus className="w-4 h-4" />Novo autor
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Autores{" "}
            {!grade.carregando && (
              <span className="text-muted-foreground font-normal text-sm">({grade.total.toLocaleString("pt-BR")})</span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {grade.erro && <p className="mb-3 text-sm text-destructive">Não foi possível carregar os autores: {grade.erro}</p>}
          <GradeAdmin
            colunas={colunas}
            linhas={grade.linhas}
            total={grade.total}
            controle={grade.controle}
            carregando={grade.carregando}
            idDaLinha={(r) => r.id}
            nome={{ singular: "autor", plural: "autores" }}
            vazio={
              <AdminEmptyState
                icon={User}
                title="Nenhum autor encontrado"
                description={search ? `Nenhum resultado para "${search}".` : "Ainda não há autores cadastrados."}
                actionLabel="Novo autor"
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
        title="Cadastrar autor"
        onConfirm={create}
        confirmLabel="Criar"
        isLoading={saving}
      >
        {formFields}
      </AdminModal>

      {/* Edit modal */}
      <AdminModal
        open={modalOpen === "edit"}
        onOpenChange={(o) => { if (!o) { setModalOpen(null); setEditing(null); } }}
        title="Editar autor"
        onConfirm={saveEdit}
        confirmLabel="Salvar"
        isLoading={saving}
      >
        {formFields}
      </AdminModal>

      <AdminConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Excluir autor?"
        description="Este autor será removido permanentemente."
        onConfirm={doDelete}
      />
    </div>
  );
};
