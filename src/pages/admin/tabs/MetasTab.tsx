import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Target } from "lucide-react";
import { AdminConfirmDialog } from "../components/AdminConfirmDialog";
import { AdminEmptyState } from "../components/AdminEmptyState";
import { AdminSearchBar } from "../components/AdminSearchBar";
import { AdminModal } from "../components/AdminModal";
import { GradeAdmin, type ColunaGrade } from "../components/GradeAdmin";
import { useGradeLocal } from "../hooks/useGradeAdmin";
import { contemBusca } from "@/lib/gradeAdmin";

const empty = { codigo: "", titulo: "", descricao: "", tipo: "diaria", meta_acao: "", meta_valor: 1, xp_recompensa: 50, ativo_de: "", ativo_ate: "" };

export const MetasTab = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState<"create" | "edit" | null>(null);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const { data } = await (supabase as any).from("missoes").select("*").order("ativo_ate", { ascending: false });
    setRows(data ?? []);
  };
  useEffect(() => { load(); }, []);

  const today = new Date().toISOString().slice(0, 10);
  const isActive = (r: any) => r.ativo_de <= today && r.ativo_ate >= today;

  const filtered = useMemo(() => rows.filter((r) => contemBusca(search, r.titulo, r.codigo)), [rows, search]);

  const valor = useCallback(
    (r: any, coluna: string) => {
      switch (coluna) {
        case "codigo": return r.codigo ?? "";
        case "titulo": return r.titulo ?? "";
        case "xp_recompensa": return r.xp_recompensa ?? 0;
        // Ativas primeiro na ordem crescente.
        case "status": return r.ativo_de <= today && r.ativo_ate >= today ? 0 : 1;
        default: return null;
      }
    },
    [today],
  );
  const { controle, total, visiveis } = useGradeLocal({
    chave: "missoes",
    linhas: filtered,
    valor,
    dependencias: [search],
  });

  const ativas = filtered.filter(isActive).length;
  const encerradas = filtered.length - ativas;
  const totalXP = filtered.reduce((acc, r) => acc + (r.xp_recompensa ?? 0), 0);

  const buildPayload = () => {
    const t = new Date().toISOString().slice(0, 10);
    return { ...form, ativo_de: form.ativo_de || t, ativo_ate: form.ativo_ate || t, meta_valor: Number(form.meta_valor), xp_recompensa: Number(form.xp_recompensa) };
  };

  const openCreate = () => {
    setEditing(null);
    setForm(empty);
    setModalOpen("create");
  };

  const startEdit = (r: any) => {
    setEditing(r);
    setForm({ codigo: r.codigo ?? "", titulo: r.titulo ?? "", descricao: r.descricao ?? "", tipo: r.tipo ?? "diaria", meta_acao: r.meta_acao ?? "", meta_valor: r.meta_valor ?? 1, xp_recompensa: r.xp_recompensa ?? 50, ativo_de: r.ativo_de ?? "", ativo_ate: r.ativo_ate ?? "" });
    setModalOpen("edit");
  };

  const create = async () => {
    if (!form.codigo || !form.titulo) return toast.error("Código e título obrigatórios");
    setSaving(true);
    const { error } = await (supabase as any).from("missoes").insert(buildPayload());
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Meta criada");
    setModalOpen(null); setForm(empty); load();
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    const { error } = await (supabase as any).from("missoes").update(buildPayload()).eq("id", editing.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Meta atualizada");
    setModalOpen(null); setEditing(null); setForm(empty); load();
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await (supabase as any).from("missoes").delete().eq("id", deleteTarget);
    if (error) return toast.error(error.message);
    toast.success("Meta excluída");
    setDeleteTarget(null); load();
  };

  const formFields = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Código <span className="text-destructive">*</span></Label><Input value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} /></div>
        <div><Label>Tipo</Label><Input value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} placeholder="diaria/semanal" /></div>
      </div>
      <div><Label>Título <span className="text-destructive">*</span></Label><Input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} /></div>
      <div><Label>Descrição</Label><Textarea rows={3} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Ação</Label><Input value={form.meta_acao} onChange={(e) => setForm({ ...form, meta_acao: e.target.value })} placeholder="ler_paginas…" /></div>
        <div><Label>Valor</Label><Input type="number" value={form.meta_valor} onChange={(e) => setForm({ ...form, meta_valor: Number(e.target.value) })} /></div>
      </div>
      <div><Label>XP recompensa</Label><Input type="number" value={form.xp_recompensa} onChange={(e) => setForm({ ...form, xp_recompensa: Number(e.target.value) })} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Ativo de</Label><Input type="date" value={form.ativo_de} onChange={(e) => setForm({ ...form, ativo_de: e.target.value })} /></div>
        <div><Label>Ativo até</Label><Input type="date" value={form.ativo_ate} onChange={(e) => setForm({ ...form, ativo_ate: e.target.value })} /></div>
      </div>
    </div>
  );

  const colunas: ColunaGrade<any>[] = [
    { id: "codigo", rotulo: "Código", ordenavel: true, className: "font-mono text-xs text-muted-foreground", celula: (r) => r.codigo },
    { id: "titulo", rotulo: "Título", ordenavel: true, className: "font-medium", celula: (r) => r.titulo },
    { id: "xp_recompensa", rotulo: "XP", ordenavel: true, celula: (r) => r.xp_recompensa },
    {
      id: "status",
      rotulo: "Status",
      ordenavel: true,
      celula: (r) =>
        isActive(r)
          ? <Badge variant="secondary" className="text-xs bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">Ativa</Badge>
          : <Badge variant="outline" className="text-xs text-muted-foreground">Encerrada</Badge>,
    },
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
        <AdminSearchBar value={search} onChange={setSearch} placeholder="Buscar por título ou código..." />
        <Button size="sm" className="shrink-0" onClick={openCreate}>
          <Plus className="w-4 h-4" />Nova meta
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Metas <span className="text-muted-foreground font-normal text-sm">({filtered.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filtered.length > 0 && (
            <p className="mb-3 text-xs text-muted-foreground">
              <span className="text-green-600 dark:text-green-400">{ativas} ativa{ativas !== 1 ? "s" : ""}</span>
              {" · "}
              {encerradas} encerrada{encerradas !== 1 ? "s" : ""} · {totalXP.toLocaleString("pt-BR")} XP total
            </p>
          )}
          <GradeAdmin
            colunas={colunas}
            linhas={visiveis}
            total={total}
            controle={controle}
            idDaLinha={(r) => r.id}
            nome={{ singular: "meta", plural: "metas" }}
            vazio={<AdminEmptyState icon={Target} title="Nenhuma meta encontrada" description={search ? `Nenhum resultado para "${search}".` : "Ainda não há metas cadastradas."} actionLabel="Nova meta" onAction={openCreate} />}
          />
        </CardContent>
      </Card>

      <AdminModal
        open={modalOpen === "create"}
        onOpenChange={(o) => !o && setModalOpen(null)}
        title="Cadastrar meta"
        onConfirm={create}
        confirmLabel="Criar"
        isLoading={saving}
      >
        {formFields}
      </AdminModal>

      <AdminModal
        open={modalOpen === "edit"}
        onOpenChange={(o) => { if (!o) { setModalOpen(null); setEditing(null); } }}
        title="Editar meta"
        onConfirm={saveEdit}
        confirmLabel="Salvar"
        isLoading={saving}
      >
        {formFields}
      </AdminModal>

      <AdminConfirmDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)} title="Excluir meta?" description="Esta meta será removida permanentemente." onConfirm={doDelete} />
    </div>
  );
};
