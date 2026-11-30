import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MailX, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { LogoNamzu } from "@/components/LogoNamzu";

// Página do link "Não quero mais receber" dos e-mails de notificação
// (docs/notificacoes-email.md). Abre sem login: o link leva o id da pessoa e
// uma assinatura, conferidos pela Edge Function cancelar-emails.

type Estado = "desligando" | "pronto" | "erro";

const CancelarEmails = () => {
  const [params] = useSearchParams();
  const [estado, setEstado] = useState<Estado>("desligando");

  useEffect(() => {
    const u = params.get("u") ?? "";
    const t = params.get("t") ?? "";
    if (!u || !t) {
      setEstado("erro");
      return;
    }
    supabase.functions
      .invoke("cancelar-emails", { body: { u, t } })
      .then(({ error }) => setEstado(error ? "erro" : "pronto"))
      .catch(() => setEstado("erro"));
  }, [params]);

  return (
    <div className="relative z-10 min-h-screen bg-background flex items-start justify-center px-4 pt-16">
      <div className="card-soft p-6 max-w-md w-full flex flex-col items-center gap-3 text-center">
        <LogoNamzu alt="NAMZU" className="w-10 h-10" />
        {estado === "desligando" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Desligando os e-mails...
          </p>
        )}
        {estado === "pronto" && (
          <>
            <MailX className="w-8 h-8 text-primary" aria-hidden="true" />
            <h1 className="font-semibold">Pronto, você não vai mais receber e-mails de notificação.</h1>
            <p className="text-sm text-muted-foreground">
              As notificações continuam no app. Para voltar a receber por e-mail, ligue em Configurações.
            </p>
            <Button asChild variant="outline" className="rounded-2xl">
              <Link to="/configuracoes">Abrir Configurações</Link>
            </Button>
          </>
        )}
        {estado === "erro" && (
          <>
            <h1 className="font-semibold">Não deu para desligar por este link.</h1>
            <p className="text-sm text-muted-foreground">
              O link pode estar incompleto. Você pode desligar os e-mails em Configurações, depois de entrar na sua conta.
            </p>
            <Button asChild variant="outline" className="rounded-2xl">
              <Link to="/configuracoes">Abrir Configurações</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default CancelarEmails;
