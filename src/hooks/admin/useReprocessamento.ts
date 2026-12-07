import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "@/constants/queryKeys";
import { estaAberta, type AndamentoDaExecucao, type PedidoDeReprocessamento } from "@/lib/reprocessamento";

export interface SaudeDoCatalogo {
  total: number;
  sem_genero: number;
  sem_sinopse: number;
  sem_capa: number;
  sem_ano: number;
  sem_idioma: number;
  sem_paginas: number;
  sem_isbn: number;
  sem_autor: number;
  idioma_nao_conferido: number;
  nota_media: number;
  excelente: number;
  bom: number;
  regular: number;
  ruim: number;
  origem_google: number;
  origem_open_library: number;
  origem_wikipedia: number;
  origem_manual: number;
}

export interface ExecucaoDeReprocessamento extends AndamentoDaExecucao {
  id: string;
  origem: "manual" | "automatica" | "obra";
  lacunas: string[];
  faixas: string[];
  fontes: string[];
  criado_em: string;
  atualizado_em: string;
  terminado_em: string | null;
  generos_preenchidos: number;
  sinopses_preenchidas: number;
  capas_preenchidas: number;
  anos_preenchidos: number;
  paginas_preenchidas: number;
  autores_preenchidos: number;
  isbns_preenchidos: number;
  idiomas_corrigidos: number;
}

export interface PreviaDoReprocessamento {
  total: number;
  sem_isbn: number;
  sem_genero: number;
  sem_sinopse: number;
  sem_capa: number;
  sem_ano: number;
  sem_paginas: number;
  sem_autor: number;
  idioma_nao_conferido: number;
  amostra: {
    id: string;
    titulo_original: string;
    capa_padrao_url: string | null;
    autor_principal: string | null;
    nota: number;
    tem_genero: boolean;
    tem_sinopse: boolean;
    tem_capa: boolean;
    tem_ano: boolean;
    tem_paginas: boolean;
  }[];
}

const db = supabase as any;
/** De quanto em quanto tempo a tela busca o andamento enquanto há execução aberta. */
const INTERVALO_DO_ANDAMENTO_MS = 5_000;
/** Lote curto: a tela chama de novo a cada lote, e o andamento aparece logo. */
const TEMPO_DO_LOTE_MS = 20_000;

const argumentos = (p: PedidoDeReprocessamento) => ({
  p_lacunas: p.lacunas,
  p_faixas: p.faixas,
  p_fontes: p.fontes,
  p_pular_recentes: p.pularRecentes,
});

/** Números reais do catálogo inteiro (view `admin_saude_catalogo`). */
export const useSaudeDoCatalogo = () =>
  useQuery({
    queryKey: queryKeys.admin.saudeDoCatalogo,
    refetchOnMount: true,
    queryFn: async (): Promise<SaudeDoCatalogo> => {
      const { data, error } = await db.from("admin_saude_catalogo").select("*").single();
      if (error) throw error;
      return data as SaudeDoCatalogo;
    },
  });

/** Execuções com o andamento. Atualiza sozinha enquanto alguma está aberta. */
export const useExecucoesDeReprocessamento = () =>
  useQuery({
    queryKey: queryKeys.admin.reprocessamentos,
    refetchOnMount: true,
    refetchInterval: (query) => ((query.state.data ?? []).some((e) => e.status === "em_andamento") ? INTERVALO_DO_ANDAMENTO_MS : false),
    queryFn: async (): Promise<ExecucaoDeReprocessamento[]> => {
      const { data, error } = await db.from("admin_reprocessamento_execucoes").select("*").order("criado_em", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as ExecucaoDeReprocessamento[];
    },
  });

export const useExecucaoDeReprocessamento = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.admin.reprocessamento(id ?? ""),
    enabled: !!id,
    refetchOnMount: true,
    refetchInterval: (query) => (query.state.data?.status === "em_andamento" ? INTERVALO_DO_ANDAMENTO_MS : false),
    queryFn: async (): Promise<ExecucaoDeReprocessamento | null> => {
      const { data, error } = await db.from("admin_reprocessamento_execucoes").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return (data as ExecucaoDeReprocessamento | null) ?? null;
    },
  });

/** Quantas obras entram com o pedido e uma amostra. Refaz a conta quando o pedido muda. */
export const usePreviaDoReprocessamento = (pedido: PedidoDeReprocessamento, habilitada: boolean) =>
  useQuery({
    queryKey: queryKeys.admin.previaDoReprocessamento(JSON.stringify(argumentos(pedido))),
    enabled: habilitada,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: true,
    placeholderData: (anterior) => anterior,
    queryFn: async (): Promise<PreviaDoReprocessamento> => {
      const { data, error } = await db.rpc("admin_previa_reprocessamento", argumentos(pedido));
      if (error) throw new Error(error.message);
      return data as PreviaDoReprocessamento;
    },
  });

export const useCriarReprocessamento = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pedido: PedidoDeReprocessamento): Promise<string> => {
      const { data, error } = await db.rpc("admin_criar_reprocessamento", argumentos(pedido));
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.admin.reprocessamentos }),
  });
};

export interface ResultadoDaObra {
  execucao_id: string;
  obra_id: string;
  status: "melhorou" | "sem_mudanca" | "erro";
  preencheu: Record<string, string>;
  consultou: string[];
  observacao: string | null;
}

/** A Edge Function devolve o motivo no corpo; o cliente só diz "non-2xx". */
async function chamarFuncao<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("reprocessar-catalogo", { body });
  if (error) {
    const corpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(corpo?.error ?? error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

/** Busca na hora, nas três fontes, tudo o que falta em uma obra. */
export const useReprocessarObra = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (obraId: string) => chamarFuncao<ResultadoDaObra>({ obra_id: obraId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.admin.reprocessamentos });
      qc.invalidateQueries({ queryKey: queryKeys.admin.saudeDoCatalogo });
    },
  });
};

export interface LimpezaDeGeneros {
  aplicado: boolean;
  generos: number;
  trocar: number;
  remover: number;
  obras_que_mudam: number;
  obras_sem_genero: number;
  exemplos_trocar: string[];
  exemplos_remover: string[];
}

/** Quantos gêneros estão fora da lista do catálogo e o que a limpeza faria. */
export const useLimpezaDeGeneros = () =>
  useQuery({
    queryKey: queryKeys.admin.limpezaDeGeneros,
    refetchOnMount: true,
    queryFn: () => chamarFuncao<LimpezaDeGeneros>({ acao: "limpar_generos" }),
  });

export const useLimparGeneros = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => chamarFuncao<LimpezaDeGeneros>({ acao: "limpar_generos", aplicar: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.admin.limpezaDeGeneros });
      qc.invalidateQueries({ queryKey: queryKeys.admin.saudeDoCatalogo });
    },
  });
};

export type AcaoDoReprocessamento = "pausar" | "continuar" | "continuar_sem_google" | "cancelar";

export const useMudarReprocessamento = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, acao }: { id: string; acao: AcaoDoReprocessamento }) => {
      const { error } = await db.rpc("admin_mudar_reprocessamento", { p_id: id, p_acao: acao });
      if (error) throw new Error(error.message);
    },
    onSettled: (_d, _e, { id }) => {
      qc.invalidateQueries({ queryKey: queryKeys.admin.reprocessamentos });
      qc.invalidateQueries({ queryKey: queryKeys.admin.reprocessamento(id) });
    },
  });
};

/**
 * Enquanto a tela está aberta e a execução em andamento, chama a Edge Function
 * um lote atrás do outro. Com a tela fechada, o agendador continua a cada 2
 * minutos; os dois nunca pegam a mesma obra.
 */
export function useConduzirReprocessamento(execucao: Pick<ExecucaoDeReprocessamento, "id" | "status"> | null | undefined) {
  const qc = useQueryClient();
  const id = execucao?.id;
  const ativa = execucao?.status === "em_andamento";
  const rodando = useRef(false);

  useEffect(() => {
    if (!id || !ativa) return;
    let cancelado = false;
    const atualizar = () => {
      qc.invalidateQueries({ queryKey: queryKeys.admin.reprocessamentos });
      qc.invalidateQueries({ queryKey: queryKeys.admin.reprocessamento(id) });
    };
    const conduzir = async () => {
      if (rodando.current) return;
      rodando.current = true;
      try {
        let falhas = 0;
        while (!cancelado && document.visibilityState === "visible") {
          const { data, error } = await supabase.functions.invoke("reprocessar-catalogo", {
            body: { execucao_id: id, tempo_ms: TEMPO_DO_LOTE_MS },
          });
          if (cancelado) break;
          atualizar();
          if (error || data?.error) {
            // Erro passageiro: tenta mais duas vezes e deixa o resto com o agendador.
            if (++falhas >= 3) break;
            await new Promise((r) => setTimeout(r, 5_000));
            continue;
          }
          falhas = 0;
          if (data?.status !== "em_andamento") break;
        }
      } finally {
        rodando.current = false;
      }
    };
    conduzir();
    const aoVoltar = () => document.visibilityState === "visible" && conduzir();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      cancelado = true;
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [id, ativa, qc]);
}

export { estaAberta };
