import { BellRing, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotificacoesNoCelular } from "@/hooks/useNotificacoesNoCelular";

// Liga as notificações no celular neste aparelho
// (src/lib/notificacoesNoCelular.ts).

const TEXTOS = {
  sem_suporte: "Este navegador não recebe notificações. No celular, use o Chrome (Android) ou o NAMZU na Tela de Início (iPhone).",
  instalar_no_iphone:
    "No iPhone, as notificações só chegam com o NAMZU na Tela de Início: toque em Compartilhar e depois em \"Adicionar à Tela de Início\". Abra o NAMZU por lá e volte aqui.",
  bloqueado: "As notificações do NAMZU estão bloqueadas neste navegador. Libere nas configurações do site e volte aqui.",
  desligado: "Receba lembretes e as novidades dos seus clubes mesmo com o app fechado.",
  ligado: "Este aparelho recebe as notificações marcadas com o ícone do celular.",
};

export const CartaoNoCelular = () => {
  const { estado, carregando, ativar, desativar, testar } = useNotificacoesNoCelular();
  if (carregando || !estado) return null;

  return (
    <div className="card-soft p-4 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          {estado === "ligado" ? <BellRing className="w-5 h-5" /> : <Smartphone className="w-5 h-5" />}
        </div>
        <div>
          <p className="font-semibold text-sm">
            {estado === "ligado" ? "Notificações ligadas neste aparelho" : "Notificações no celular"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">{TEXTOS[estado]}</p>
        </div>
      </div>
      {estado === "desligado" && (
        <Button onClick={() => ativar.mutate()} disabled={ativar.isPending} className="rounded-xl">
          {ativar.isPending ? "Ligando..." : "Ligar neste aparelho"}
        </Button>
      )}
      {estado === "ligado" && (
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => testar.mutate()} disabled={testar.isPending} className="rounded-xl flex-1">
            Enviar um teste
          </Button>
          <Button variant="ghost" onClick={() => desativar.mutate()} disabled={desativar.isPending} className="rounded-xl">
            Desligar
          </Button>
        </div>
      )}
    </div>
  );
};
