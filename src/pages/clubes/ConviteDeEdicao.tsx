import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarRange, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CarregandoCriacao } from "@/components/criacao/CarregandoCriacao";
import { EdicoesAnteriores } from "@/components/clubes/shared/EdicoesAnteriores";
import { useEdicoesDoMembro, useResponderConviteDeEdicao } from "@/hooks/clubes/useEdicoes";
import { periodoDaEdicao } from "@/lib/edicoes";

// Página em que o membro responde se continua na próxima edição do clube.
// Funciona também para quem já saiu (a edição começou sem a resposta) e para
// clube privado, porque lê tudo de `clube_edicoes_do_membro`.
const ConviteDeEdicao = () => {
  const { id: clubeId = "" } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, error } = useEdicoesDoMembro(clubeId);
  const responder = useResponderConviteDeEdicao(clubeId);

  if (isLoading) return <CarregandoCriacao />;

  const convite = data?.convite ?? null;
  const jaComecou = convite?.edicao_status === "andamento";
  const periodo = convite ? periodoDaEdicao(convite) : "";

  const enviar = async (aceita: boolean) => {
    if (!convite) return;
    try {
      await responder.mutateAsync({ edicaoId: convite.edicao_id, aceita });
    } catch {
      return;
    }
    // Aceitou uma edição que já começou: volta a ter acesso ao clube.
    if (aceita && jaComecou) navigate(`/clubes/${clubeId}`);
  };

  return (
    <div className="mx-auto w-full max-w-xl flex flex-col gap-5 pb-8">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild className="rounded-xl shrink-0" aria-label="Voltar para os clubes">
          <Link to={data?.membro ? `/clubes/${clubeId}` : "/clubes"}>
            <ArrowLeft className="w-5 h-5" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold leading-tight">Nova edição do clube</h1>
          {data?.clube.nome && <p className="text-sm text-muted-foreground truncate">{data.clube.nome}</p>}
        </div>
      </div>

      {(error || !data) && (
        <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">
          Não encontramos este clube ou você não tem convite para ele.
        </p>
      )}

      {data && !convite && (
        <p className="rounded-xl border border-border bg-card p-4 text-sm">
          Não há convite de edição para você neste clube agora.
          {data.membro ? " Você já faz parte da edição em andamento." : ""}
        </p>
      )}

      {data && convite && (
        <section className="rounded-xl border border-border bg-card p-4 flex flex-col gap-4" aria-label="Convite para a edição">
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium text-primary">{jaComecou ? "Edição em andamento" : "Próxima edição"}</p>
            <p className="font-display text-xl font-semibold break-words">{convite.nome}</p>
            <p className="text-sm text-muted-foreground flex items-center gap-1.5">
              <CalendarRange className="w-4 h-4 shrink-0" aria-hidden="true" /> {periodo || "Datas a definir"}
            </p>
          </div>

          {convite.status === "pendente" && (
            <p className="text-sm">
              {jaComecou
                ? `O clube "${data.clube.nome}" já começou esta edição. Se quiser continuar, é só confirmar e você volta a fazer parte.`
                : `O clube "${data.clube.nome}" vai começar uma nova edição. Confirme se você continua. Quem não confirmar deixa de fazer parte quando a edição começar, mas pode aceitar o convite depois.`}
            </p>
          )}
          {convite.status === "aceito" && (
            <p className="text-sm flex items-start gap-2 text-emerald-800 dark:text-emerald-300" role="status">
              <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              {jaComecou ? "Você faz parte desta edição." : "Você confirmou que continua. Quando a edição começar, é só seguir no clube."}
            </p>
          )}
          {convite.status === "recusado" && (
            <p className="text-sm" role="status">
              Você respondeu que não vai continuar. Se mudar de ideia, ainda dá para confirmar.
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {convite.status !== "recusado" && !(jaComecou && convite.status === "aceito") && (
              <Button variant="outline" className="rounded-xl" disabled={responder.isPending} onClick={() => enviar(false)}>
                Não vou continuar
              </Button>
            )}
            {convite.status !== "aceito" && (
              <Button className="rounded-xl" disabled={responder.isPending} onClick={() => enviar(true)}>
                {responder.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Continuo no clube"}
              </Button>
            )}
            {convite.status === "aceito" && data.membro && (
              <Button asChild className="rounded-xl">
                <Link to={`/clubes/${clubeId}`}>Ir para o clube</Link>
              </Button>
            )}
          </div>
        </section>
      )}

      {data && data.anteriores.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Edições anteriores">
          <h2 className="font-display text-lg font-semibold">Edições anteriores</h2>
          <EdicoesAnteriores edicoes={data.anteriores} />
        </section>
      )}
    </div>
  );
};

export default ConviteDeEdicao;
