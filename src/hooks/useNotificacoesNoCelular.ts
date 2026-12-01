import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { cancelarEsteAparelho, estadoNesteAparelho, inscreverEsteAparelho } from "@/lib/notificacoesNoCelular";

// Liga e desliga as notificações no celular neste aparelho
// (src/lib/notificacoesNoCelular.ts).

const chave = ["notificacoes-no-celular"] as const;

export function useNotificacoesNoCelular() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const estado = useQuery({ queryKey: chave, queryFn: estadoNesteAparelho, staleTime: 0, enabled: !!user });

  const ativar = useMutation({
    mutationFn: async () => {
      const { data: chavePublica, error } = await supabase.rpc("chave_publica_push");
      if (error || !chavePublica) throw new Error("chave");
      const i = await inscreverEsteAparelho(chavePublica);
      const { error: erro } = await supabase.rpc("registrar_push_inscricao", {
        p_endpoint: i.endpoint,
        p_p256dh: i.p256dh,
        p_auth: i.auth,
        p_user_agent: navigator.userAgent,
      });
      if (erro) throw erro;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave });
      toast.success("Notificações ligadas neste aparelho.");
    },
    onError: (e: Error) => {
      qc.invalidateQueries({ queryKey: chave });
      toast.error(
        e.message === "permissao"
          ? "Você não permitiu as notificações. Dá para liberar nas configurações do navegador."
          : "Não foi possível ligar agora. Tente de novo em instantes.",
      );
    },
  });

  const desativar = useMutation({
    mutationFn: async () => {
      const endpoint = await cancelarEsteAparelho();
      if (endpoint) await supabase.rpc("remover_push_inscricao", { p_endpoint: endpoint });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave });
      toast.success("Notificações desligadas neste aparelho.");
    },
    onError: () => toast.error("Não foi possível desligar agora. Tente de novo."),
  });

  const testar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("testar_notificacao_no_celular");
      if (error) throw error;
    },
    onSuccess: () => toast.success("Teste enviado. Deve chegar em até 1 minuto."),
    onError: () => toast.error("Não foi possível enviar o teste agora."),
  });

  return { estado: estado.data ?? null, carregando: estado.isLoading, ativar, desativar, testar };
}
