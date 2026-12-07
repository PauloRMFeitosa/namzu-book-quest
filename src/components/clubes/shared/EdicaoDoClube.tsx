import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EdicoesAnteriores } from "@/components/clubes/shared/EdicoesAnteriores";
import { useEdicoesDoMembro } from "@/hooks/clubes/useEdicoes";
import { caminhoDoConviteDeEdicao } from "@/lib/convite";
import { mostrarEdicaoAoMembro, periodoDaEdicao } from "@/lib/edicoes";

// Faixa da página do clube com a edição em andamento, o convite para a
// próxima e o histórico. Não aparece enquanto o clube só tem a primeira
// edição, sem data de fim nem convite.
export const EdicaoDoClube = ({ clubeId, habilitado }: { clubeId: string; habilitado: boolean }) => {
  const { data } = useEdicoesDoMembro(clubeId, habilitado);
  const [vendoHistorico, setVendoHistorico] = useState(false);

  if (!data || !mostrarEdicaoAoMembro(data)) return null;
  const { atual, convite, anteriores } = data;
  const periodo = atual ? periodoDaEdicao(atual) : "";
  const convitePendente = convite?.status === "pendente";

  return (
    <section
      aria-label="Edição do clube"
      className="card-soft px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border border-border"
    >
      <div className="flex items-start gap-3 min-w-0">
        <span className="w-10 h-10 rounded-xl bg-secondary text-secondary-foreground flex items-center justify-center shrink-0">
          <CalendarRange className="w-5 h-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-sm break-words">{atual?.nome}</p>
          <p className="text-sm text-muted-foreground">
            {convitePendente
              ? `Vem aí "${convite.nome}". Confirme se você continua no clube.`
              : convite?.status === "aceito" && convite.edicao_status === "preparacao"
                ? `Você confirmou presença em "${convite.nome}".`
                : periodo || "Edição em andamento"}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {convitePendente && (
          <Button asChild size="sm">
            <Link to={caminhoDoConviteDeEdicao(clubeId)}>Responder ao convite</Link>
          </Button>
        )}
        {anteriores.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setVendoHistorico(true)}>
            Edições anteriores
          </Button>
        )}
      </div>

      <Dialog open={vendoHistorico} onOpenChange={setVendoHistorico}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edições anteriores</DialogTitle>
            <DialogDescription>O que o clube já leu e os encontros de cada edição.</DialogDescription>
          </DialogHeader>
          <EdicoesAnteriores edicoes={anteriores} />
        </DialogContent>
      </Dialog>
    </section>
  );
};
