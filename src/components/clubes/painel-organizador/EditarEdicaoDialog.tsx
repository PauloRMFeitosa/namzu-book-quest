import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSalvarEdicao } from "@/hooks/clubes/useEdicoes";
import { MAXIMO_NOME_EDICAO, edicaoParaFormulario, validarEdicao, type EdicaoDoClube } from "@/lib/edicoes";

// Edição pontual do nome e do período de uma edição que já existe. Sem
// rascunho: carrega o que está no banco.
export const EditarEdicaoDialog = ({
  clubeId,
  edicao,
  outrosNomes,
  onFechar,
}: {
  clubeId: string;
  edicao: EdicaoDoClube | null;
  outrosNomes: string[];
  onFechar: () => void;
}) => {
  const salvar = useSalvarEdicao(clubeId);
  const [form, setForm] = useState(edicaoParaFormulario({ nome: "", data_inicio: null, data_fim: null }));
  const [tentou, setTentou] = useState(false);

  useEffect(() => {
    if (edicao) {
      setForm(edicaoParaFormulario(edicao));
      setTentou(false);
    }
  }, [edicao]);

  const erro = validarEdicao(form, outrosNomes);

  const confirmar = async () => {
    setTentou(true);
    if (erro || !edicao) return;
    try {
      await salvar.mutateAsync({ edicaoId: edicao.id, form });
    } catch {
      return;
    }
    onFechar();
  };

  return (
    <Dialog open={!!edicao} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar edição</DialogTitle>
          <DialogDescription>Nome e período. As datas são só informativas.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="editar-edicao-nome">Nome da edição</Label>
            <Input
              id="editar-edicao-nome"
              value={form.nome}
              maxLength={MAXIMO_NOME_EDICAO}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="grid gap-1.5 min-w-0">
              <Label htmlFor="editar-edicao-inicio">Início</Label>
              <Input
                id="editar-edicao-inicio"
                type="date"
                value={form.inicio}
                onChange={(e) => setForm({ ...form, inicio: e.target.value })}
                className="h-11 rounded-xl"
              />
            </div>
            <div className="grid gap-1.5 min-w-0">
              <Label htmlFor="editar-edicao-fim">Fim</Label>
              <Input
                id="editar-edicao-fim"
                type="date"
                value={form.fim}
                min={form.inicio || undefined}
                onChange={(e) => setForm({ ...form, fim: e.target.value })}
                className="h-11 rounded-xl"
              />
            </div>
          </div>
          {tentou && erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={salvar.isPending}>
            {salvar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
