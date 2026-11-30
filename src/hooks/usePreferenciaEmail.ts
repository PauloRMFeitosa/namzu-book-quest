import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

// Notificações por e-mail ligadas ou não (docs/notificacoes-email.md).
// Sem linha em preferencias_notificacao, vale ligado.

const chave = (userId: string) => ["preferencia-email", userId] as const;

export function usePreferenciaEmail() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const consulta = useQuery({
    queryKey: chave(user?.id ?? ""),
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("preferencias_notificacao").select("email").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data?.email ?? true;
    },
  });

  const alterar = useMutation({
    mutationFn: async (email: boolean) => {
      // Cast até os tipos serem regenerados depois da migração notificacoes_email.
      const { error } = await (supabase as any)
        .from("preferencias_notificacao")
        .upsert({ user_id: user!.id, email, atualizado_em: new Date().toISOString() }, { onConflict: "user_id" });
      if (error) throw error;
      return email;
    },
    onSuccess: (email) => {
      qc.setQueryData(chave(user?.id ?? ""), email);
      toast.success(email ? "Você vai receber as notificações também por e-mail." : "Pronto, as notificações ficam só no app.");
    },
    onError: () => toast.error("Não foi possível mudar agora. Tente de novo."),
  });

  return { ligado: consulta.data ?? true, carregando: consulta.isLoading, alterar };
}
