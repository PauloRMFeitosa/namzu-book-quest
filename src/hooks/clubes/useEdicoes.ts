import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "@/constants/queryKeys";
import { montarEdicao, type EdicoesDoMembro, type FormularioDaEdicao, type PainelDeEdicoes } from "@/lib/edicoes";
import { registrarEvento } from "@/services/analytics";

// Edições do clube (docs/edicoes.md). Toda a escrita passa pelas funções do
// banco, que conferem quem chama e o plano do organizador.

// As funções devolvem jsonb; o formato de cada resposta está em src/lib/edicoes.ts.
const rpc = (nome: string, args: Record<string, unknown>) => (supabase.rpc as any)(nome, args);

type Erro = { message?: string };
const avisarErro = (padrao: string) => (e: Erro) => toast.error(e.message ?? padrao);

/** Seção Edições do painel: edições, membros de agora e quem fica na próxima. */
export const usePainelDeEdicoes = (clubeId: string | undefined, habilitado = true) =>
  useQuery({
    queryKey: queryKeys.clubes.edicoesPainel(clubeId ?? ""),
    enabled: !!clubeId && habilitado,
    staleTime: 30 * 1000,
    refetchOnMount: true,
    queryFn: async (): Promise<PainelDeEdicoes> => {
      const { data, error } = await rpc("clube_edicoes_painel", { p_clube_id: clubeId });
      if (error) throw error;
      return data as PainelDeEdicoes;
    },
  });

/** O que o membro (ou quem já saiu) vê das edições: atual, convite e anteriores. */
export const useEdicoesDoMembro = (clubeId: string | undefined, habilitado = true) =>
  useQuery({
    queryKey: queryKeys.clubes.edicoesDoMembro(clubeId ?? ""),
    enabled: !!clubeId && habilitado,
    staleTime: 60 * 1000,
    refetchOnMount: true,
    retry: false,
    queryFn: async (): Promise<EdicoesDoMembro> => {
      const { data, error } = await rpc("clube_edicoes_do_membro", { p_clube_id: clubeId });
      if (error) throw error;
      return data as EdicoesDoMembro;
    },
  });

const useAtualizar = (clubeId: string | undefined) => {
  const qc = useQueryClient();
  return () => {
    if (!clubeId) return;
    qc.invalidateQueries({ queryKey: queryKeys.clubes.edicoesPainel(clubeId), refetchType: "all" });
    qc.invalidateQueries({ queryKey: queryKeys.clubes.edicoesDoMembro(clubeId), refetchType: "all" });
  };
};

export const useCriarEdicao = (clubeId: string | undefined) => {
  const atualizar = useAtualizar(clubeId);
  return useMutation({
    mutationFn: async (form: FormularioDaEdicao): Promise<string> => {
      const { data, error } = await rpc("clube_criar_edicao", { p_clube_id: clubeId, ...montarEdicao(form) });
      if (error) throw error;
      registrarEvento("edicao_criada", { clubeId, props: { com_periodo: !!(form.inicio || form.fim) } });
      return data as string;
    },
    onSuccess: () => {
      toast.success("Edição criada. Agora convide quem continua.");
      atualizar();
    },
    onError: avisarErro("Não foi possível criar a edição"),
  });
};

export const useSalvarEdicao = (clubeId: string | undefined) => {
  const atualizar = useAtualizar(clubeId);
  return useMutation({
    mutationFn: async (input: { edicaoId: string; form: FormularioDaEdicao }) => {
      const { error } = await rpc("clube_salvar_edicao", { p_edicao_id: input.edicaoId, ...montarEdicao(input.form) });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Edição salva");
      atualizar();
    },
    onError: avisarErro("Não foi possível salvar a edição"),
  });
};

export const useCancelarEdicao = (clubeId: string | undefined) => {
  const atualizar = useAtualizar(clubeId);
  return useMutation({
    mutationFn: async (edicaoId: string) => {
      const { error } = await rpc("clube_cancelar_edicao", { p_edicao_id: edicaoId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Edição cancelada. Os convites foram desfeitos.");
      atualizar();
    },
    onError: avisarErro("Não foi possível cancelar a edição"),
  });
};

/** Convida para a edição. Sem lista, vai para todos os membros que ainda não foram convidados. */
export const useConvidarParaEdicao = (clubeId: string | undefined) => {
  const atualizar = useAtualizar(clubeId);
  return useMutation({
    mutationFn: async (input: { edicaoId: string; userIds?: string[] }): Promise<number> => {
      const { data, error } = await rpc("clube_convidar_para_edicao", {
        p_edicao_id: input.edicaoId,
        p_user_ids: input.userIds ?? null,
      });
      if (error) throw error;
      registrarEvento("edicao_convites_enviados", { clubeId, props: { total: data as number, todos: !input.userIds } });
      return data as number;
    },
    onSuccess: (total) => {
      toast.success(
        total === 0 ? "Ninguém novo para convidar." : total === 1 ? "1 convite enviado." : `${total} convites enviados.`,
      );
      atualizar();
    },
    onError: avisarErro("Não foi possível enviar os convites"),
  });
};

export const useIniciarEdicao = (clubeId: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (edicaoId: string): Promise<{ ficaram: number; sairam: number }> => {
      const { data, error } = await rpc("clube_iniciar_edicao", { p_edicao_id: edicaoId });
      if (error) throw error;
      registrarEvento("edicao_iniciada", { clubeId, props: data });
      return data;
    },
    onSuccess: () => {
      toast.success("Nova edição iniciada.");
      // Muda membros, trilha, encontros e a visão geral: o que está na tela busca de novo.
      qc.invalidateQueries();
    },
    onError: avisarErro("Não foi possível iniciar a edição"),
  });
};

export const useTrazerLivroParaEdicaoAtual = (clubeId: string | undefined) => {
  const qc = useQueryClient();
  const atualizar = useAtualizar(clubeId);
  return useMutation({
    mutationFn: async (trilhaId: string) => {
      const { error } = await rpc("clube_trazer_livro_para_edicao_atual", { p_trilha_id: trilhaId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Livro trazido para a edição atual.");
      atualizar();
      qc.invalidateQueries({ queryKey: ["clube-trilhas-gestao", clubeId], refetchType: "all" });
      qc.invalidateQueries({ queryKey: ["clube-leituras", clubeId], refetchType: "all" });
    },
    onError: avisarErro("Não foi possível trazer o livro"),
  });
};

export const useResponderConviteDeEdicao = (clubeId: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { edicaoId: string; aceita: boolean }) => {
      const { error } = await rpc("clube_responder_convite_edicao", { p_edicao_id: input.edicaoId, p_aceita: input.aceita });
      if (error) throw error;
      registrarEvento("edicao_convite_respondido", { clubeId, props: { aceita: input.aceita } });
    },
    onSuccess: (_, input) => {
      toast.success(input.aceita ? "Presença confirmada na nova edição." : "Resposta registrada.");
      // Aceitar depois da virada devolve o acesso ao clube.
      qc.invalidateQueries();
    },
    onError: avisarErro("Não foi possível registrar a resposta"),
  });
};
