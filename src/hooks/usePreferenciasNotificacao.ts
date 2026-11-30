import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { comPadroes, type PreferenciasNotificacao } from "@/lib/preferenciasNotificacao";

// Preferências de notificação: e-mail por grupo e lembrete de leitura
// (src/lib/preferenciasNotificacao.ts, docs/notificacoes-email.md).

const chave = (userId: string) => ["preferencias-notificacao", userId] as const;

export function usePreferenciasNotificacao() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const consulta = useQuery({
    queryKey: chave(user?.id ?? ""),
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("preferencias_notificacao")
        .select("email,email_encontros,email_avisos,email_leitura_clube,email_conversas,email_novos_membros,email_lembretes,lembrete_leitura")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return comPadroes(data as Partial<PreferenciasNotificacao> | null);
    },
  });

  const alterar = useMutation({
    mutationFn: async (mudanca: Partial<PreferenciasNotificacao>) => {
      const { error } = await supabase
        .from("preferencias_notificacao")
        .upsert({ user_id: user!.id, ...mudanca, atualizado_em: new Date().toISOString() }, { onConflict: "user_id" });
      if (error) throw error;
      return mudanca;
    },
    onMutate: (mudanca) => {
      const anterior = qc.getQueryData<PreferenciasNotificacao>(chave(user?.id ?? ""));
      if (anterior) qc.setQueryData(chave(user?.id ?? ""), { ...anterior, ...mudanca });
      return { anterior };
    },
    onError: (_e, _m, contexto) => {
      if (contexto?.anterior) qc.setQueryData(chave(user?.id ?? ""), contexto.anterior);
      toast.error("Não foi possível salvar agora. Tente de novo.");
    },
  });

  return { preferencias: consulta.data ?? comPadroes(null), carregando: consulta.isLoading, alterar };
}
