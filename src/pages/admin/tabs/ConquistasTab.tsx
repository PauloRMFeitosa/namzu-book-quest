import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Trophy } from "lucide-react";
import { AdminConfirmDialog } from "../components/AdminConfirmDialog";
import { AdminEmptyState } from "../components/AdminEmptyState";
import { AdminSearchBar } from "../components/AdminSearchBar";
import { AdminModal } from "../components/AdminModal";
import { GradeAdmin, type ColunaGrade } from "../components/GradeAdmin";
import { useGradeLocal } from "../hooks/useGradeAdmin";
import { contemBusca } from "@/lib/gradeAdmin";

const empty = { codigo: "", nome: "", descricao: "", icone_url: "", xp_recompensa: 50 };

export const ConquistasTab = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState<"create" | "edit" | null>(null);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const { data } = await (supabase as any).from("conquistas").select("*").order("nome");
    setRows(data ?? []);
  };
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => rows.filter((r) => contemBusca(search, r.nome, r.codigo)), [rows, search]);

  const valor = useCallback((r: any, coluna: string) => {
    switch (coluna) {
      case "codigo": return r.codigo ?? "";
      case "nome": return r.nome ?? "";
      case "xp_recompensa": return r.xp_recompensa ?? 0;
      default: return null;
    }
  }, []);
  const { controle, total, visiveis } = useGradeLocal({
    chave: "conquistas",
    linhas: filtered,
    valor,
    ordemPadrao: { coluna: "nome", direcao: "asc" },
    dependencias: [search],
  });

  const totalXP = filtered.reduce((acc, r) => acc + (r.xp_recompensa ?? 0), 0);

  const openCreate = () => {
    setEditing(null);
    setForm(empty);
    setModalOpen("create");
  };

  const startEdit = (r: any) => {
    setEditing(r);
    setForm({ codigo: r.codigo ?? "", nome: r.nome ?? "", descricao: r.descricao ?? "", icone_url: r.icone_url ?? "", xp_recompensa: r.xp_recompensa ?? 50 });
    setModalOpen("edit");
  };

  const create = async () => {
    if (!form.codigo || !form.nome) return toast.error("Código e nome obrigatórios");
    setSaving(true);
    const { error } = await (supabase as any).from("conquistas").insert({ ...form, xp_recompensa: Number(form.xp_recompensa), icone_url: form.icone_url || null });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Conquista criada");
    setModalOpen(null); setForm(empty); load();
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    const { error } = await (supabase as any).from("conquistas").update({ codigo: form.codigo, nome: form.nome, descricao: form.descricao, icone_url: form.icone_url || null, xp_recompensa: Number(form.xp_recompensa) }).eq("id", editing.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Conquista atualizada");
    setModalOpen(null); setEditing(null); setForm(empty); load();
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await (supabase as any).from("conquistas").delete().eq("id", deleteTarget);
    if (error) return toast.error(error.message);
    toast.success("Conquista excluída");
    setDeleteTarget(null); load();
  };

  const formFields = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Código <span className="text-destructive">*</span></Label><Input value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} /></div>
        <div><Label>XP recompensa</Label><Input type="number" value={form.xp_recompensa} onChange={(e) => setForm({ ...form, xp_recompensa: Number(e.target.value) })} /></div>
      </div>
      <div><Label>Nome <span className="text-destructive">*</span></Label><Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></div>
      <div><Label>Descrição</Label><Textarea rows={3} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></div>
      <div><Label>Ícone (URL)</Label><Input value={form.icone_url} onChange={(e) => setForm({ ...form, icone_url: e.target.value })} placeholder="https://…" /></div>
    </div>
  );

  const colunas: ColunaGrade<any>[] = [
    { id: "codigo", rotulo: "Código", ordenavel: true, className: "font-mono text-xs text-muted-foreground", celula: (r) => r.codigo },
    { id: "nome", rotulo: "Nome", ordenavel: true, className: "font-medium", celula: (r) => r.nome },
    { id: "xp_recompensa", rotulo: "XP", ordenavel: true, celula: (r) => r.xp_recompensa },
    {
      id: "acoes",
      rotulo: "Ações",
      celula: (r) => (
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => startEdit(r)} title="Editar"><Pencil className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleteTarget(r.id)} title="Excluir"><Trash2 className="w-4 h-4" /></Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <AdminSearchBar value={search} onChange={setSearch} placeholder="Buscar por nome ou código..." />
        <Button size="sm" className="shrink-0" onClick={openCreate}>
          <Plus className="w-4 h-4" />Nova conquista
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Conquistas <span className="text-muted-foreground font-normal text-sm">({filtered.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filtered.length > 0 && (
            <p className="mb-3 text-xs text-muted-foreground">{totalXP.toLocaleString("pt-BR")} XP acumulado</p>
          )}
          <GradeAdmin
            colunas={colunas}
            linhas={visiveis}
            total={total}
            controle={controle}
            idDaLinha={(r) => r.id}
            nome={{ singular: "conquista", plural: "conquistas" }}
            vazio={<AdminEmptyState icon={Trophy} title="Nenhuma conquista encontrada" description={search ? `Nenhum resultado para "${search}".` : "Ainda não há conquistas cadastradas."} actionLabel="Nova conquista" onAction={openCreate} />}
          />
        </CardContent>
      </Card>

      <AdminModal
        open={modalOpen === "create"}
        onOpenChange={(o) => !o && setModalOpen(null)}
        title="Cadastrar conquista"
        onConfirm={create}
        confirmLabel="Criar"
        isLoading={saving}
      >
        {formFields}
      </AdminModal>

      <AdminModal
        open={modalOpen === "edit"}
        onOpenChange={(o) => { if (!o) { setModalOpen(null); setEditing(null); } }}
        title="Editar conquista"
        onConfirm={saveEdit}
        confirmLabel="Salvar"
        isLoading={saving}
      >
        {formFields}
      </AdminModal>

      <AdminConfirmDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)} title="Excluir conquista?" description="Esta conquista será removida permanentemente." onConfirm={doDelete} />
    </div>
  );
};
