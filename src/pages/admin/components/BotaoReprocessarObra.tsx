import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useReprocessarObra } from "@/hooks/admin/useReprocessamento";
import { resumoDoQuePreencheu } from "@/lib/reprocessamento";

/**
 * Busca na hora, no Google Books, no Open Library e na Wikipedia, o que falta
 * em uma obra (docs/reprocessamento-catalogo.md). Só preenche o que está vazio.
 */
export const BotaoReprocessarObra = ({ obra, aoTerminar }: { obra: { id: string; titulo_original: string }; aoTerminar?: () => void }) => {
  const reprocessar = useReprocessarObra();
  const buscando = reprocessar.isPending && reprocessar.variables === obra.id;

  const buscar = () =>
    reprocessar.mutate(obra.id, {
      onSuccess: (r) => {
        if (r.status === "melhorou") toast.success(`${obra.titulo_original}: entrou ${resumoDoQuePreencheu(r.preencheu)}.`);
        else if (r.status === "erro") toast.error(`${obra.titulo_original}: ${r.observacao ?? "não foi possível buscar."}`);
        else toast.info(`${obra.titulo_original}: nada novo nas fontes.${r.observacao ? ` ${r.observacao}` : ""}`);
        aoTerminar?.();
      },
      onError: (e) => toast.error((e as Error).message),
    });

  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={buscar}
      disabled={reprocessar.isPending}
      title="Buscar o que falta nas fontes"
      aria-label={`Buscar o que falta em ${obra.titulo_original}`}
    >
      <Sparkles className={`w-4 h-4 ${buscando ? "animate-pulse" : ""}`} />
    </Button>
  );
};
