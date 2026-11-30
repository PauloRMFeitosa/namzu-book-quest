import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidarConsultasDeLeitura } from "@/lib/consultasDeLeitura";
import { invalidateLeituras } from "@/lib/queryInvalidation";
import { registrarEvento } from "@/services/analytics";

// Remover, abandonar e retomar uma leitura (src/lib/encerrarLeitura.ts). O
// status do livro na estante o banco acerta sozinho a partir das leituras
// (gatilho da migração livro_status_pelas_leituras).

interface Alvo {
  /** usuario_leituras.id */
  usuarioLeituraId: string;
  usuarioLivroId: string;
  clubeId: string | null;
}

const hoje = () => new Date().toISOString().slice(0, 10);

function useAtualizarListas() {
  const qc = useQueryClient();
  return (alvo: Alvo) => {
    // As listas de leituras e a estante não estão na tela agora: busca de novo
    // mesmo assim, senão a leitura continua aparecendo como em andamento.
    for (const chave of ["minhas-leituras-lendo", "minhas-leituras-concluidos", "meus-livros", "minhas-leituras-stats", "meu-livro-obra"]) {
      qc.invalidateQueries({ queryKey: [chave], refetchType: "all" });
    }
    qc.invalidateQueries({ queryKey: ["livro-detalhe", alvo.usuarioLeituraId], refetchType: "all" });
    if (alvo.clubeId) qc.invalidateQueries({ queryKey: ["clube-leituras", alvo.clubeId], refetchType: "all" });
    invalidarConsultasDeLeitura(qc);
    invalidateLeituras(qc);
  };
}

/** Apaga a leitura. Só para leitura sem nenhum registro. */
export function useRemoverLeitura() {
  const atualizar = useAtualizarListas();
  return useMutation({
    mutationFn: async ({ tirarDaEstante, ...alvo }: Alvo & { tirarDaEstante: boolean }) => {
      const { error } = await supabase.from("usuario_leituras").delete().eq("id", alvo.usuarioLeituraId);
      if (error) throw error;
      if (tirarDaEstante) {
        const { error: erro } = await supabase.from("usuario_livros").delete().eq("id", alvo.usuarioLivroId);
        if (erro) throw erro;
      }
      return { alvo, tirarDaEstante };
    },
    onSuccess: ({ alvo, tirarDaEstante }) => {
      atualizar(alvo);
      registrarEvento("leitura_removida", { clubeId: alvo.clubeId, props: { tirou_da_estante: tirarDaEstante } });
      toast.success(tirarDaEstante ? "Leitura removida e livro tirado da estante." : "Leitura removida. O livro voltou para Quero ler.");
    },
    onError: (e: { message?: string }) => toast.error(e?.message ?? "Não foi possível remover a leitura."),
  });
}

/** Marca a leitura como abandonada, guardando tudo o que foi registrado. */
export function useAbandonarLeitura() {
  const atualizar = useAtualizarListas();
  return useMutation({
    mutationFn: async (alvo: Alvo) => {
      const { error } = await supabase
        .from("usuario_leituras")
        .update({ status: "abandonado", data_fim: hoje() })
        .eq("id", alvo.usuarioLeituraId);
      if (error) throw error;
      return alvo;
    },
    onSuccess: (alvo) => {
      atualizar(alvo);
      registrarEvento("leitura_abandonada", { clubeId: alvo.clubeId });
      toast.success("Leitura abandonada. Seus registros ficam guardados.");
    },
    onError: (e: { message?: string }) => toast.error(e?.message ?? "Não foi possível abandonar a leitura."),
  });
}

/** Volta a leitura abandonada para "lendo". */
export function useRetomarLeitura() {
  const atualizar = useAtualizarListas();
  return useMutation({
    mutationFn: async (alvo: Alvo) => {
      const { error } = await supabase
        .from("usuario_leituras")
        .update({ status: "lendo", data_fim: null })
        .eq("id", alvo.usuarioLeituraId);
      if (error) throw error;
      return alvo;
    },
    onSuccess: (alvo) => {
      atualizar(alvo);
      registrarEvento("leitura_retomada", { clubeId: alvo.clubeId });
      toast.success("Leitura retomada.");
    },
    onError: (e: { message?: string }) => toast.error(e?.message ?? "Não foi possível retomar a leitura."),
  });
}
