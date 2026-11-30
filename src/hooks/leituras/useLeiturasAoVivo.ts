import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { invalidarConsultasDeLeitura, leituraConhecida } from "@/lib/consultasDeLeitura";

/**
 * Atualiza as telas de leitura quando a pessoa registra algo em outro
 * aparelho (ou em outra aba): escuta, pelo Supabase Realtime, as mudanças nas
 * próprias leituras e no progresso. Montado uma vez, no AppLayout.
 *
 * Citação, insight e outras anotações não chegam por aqui; aparecem quando a
 * pessoa volta para o app, pela regra de src/lib/consultasDeLeitura.ts.
 */
export function useLeiturasAoVivo() {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();

  useEffect(() => {
    if (!userId) return;
    // Várias mudanças seguidas (registrar progresso grava em mais de uma tabela) viram uma atualização só.
    let espera: ReturnType<typeof setTimeout> | null = null;
    const atualizar = () => {
      if (espera) clearTimeout(espera);
      espera = setTimeout(() => invalidarConsultasDeLeitura(qc), 600);
    };

    // usuario_leituras não tem user_id: o Realtime entrega também leituras de
    // perfis públicos de outras pessoas. Só atualiza quando a leitura é desta pessoa.
    const mudouLeitura = async (payload: { new?: { id?: string }; old?: { id?: string } }) => {
      const id = payload.new?.id ?? payload.old?.id;
      if (!id) return;
      if (leituraConhecida(qc, id)) return atualizar();
      const { data } = await supabase
        .from("usuario_leituras")
        .select("id, usuario_livros!inner(user_id)")
        .eq("id", id)
        .eq("usuario_livros.user_id", userId)
        .maybeSingle();
      if (data) atualizar();
    };

    const canal = supabase
      .channel(`leituras-ao-vivo-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "leitura_progresso", filter: `user_id=eq.${userId}` }, atualizar)
      .on("postgres_changes", { event: "*", schema: "public", table: "leituras", filter: `user_id=eq.${userId}` }, atualizar)
      .on("postgres_changes", { event: "*", schema: "public", table: "usuario_leituras" }, (p) => void mudouLeitura(p as never))
      .subscribe();

    return () => {
      if (espera) clearTimeout(espera);
      supabase.removeChannel(canal);
    };
  }, [userId, qc]);
}
