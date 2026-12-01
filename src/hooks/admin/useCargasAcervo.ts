import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "@/constants/queryKeys";
import type { AndamentoDaCarga, FiltrosDeCarga } from "@/lib/cargaAcervo";

export interface CargaDoAcervo extends AndamentoDaCarga {
  id: string;
  editora: string | null;
  autor: string | null;
  genero: string | null;
  encontrados: number;
  com_edicao_brasileira: number;
  ja_no_catalogo: number;
  criado_em: string;
}

export interface PreviaDaCarga {
  encontrados: number;
  com_edicao_brasileira: number;
  ja_no_catalogo: number;
  novos: number;
  amostra: { isbn13: string; titulo: string; autor: string | null; ano: number | null; capa: string }[];
}

export interface ResumoDaImportacao {
  consultasHoje: number;
  consultasDaImportacaoHoje: number;
  limiteDiario: number;
  reserva: number;
  ativa: boolean;
  pendentes: number;
}

/** Chama a Edge Function importar-acervo e devolve a mensagem de erro dela, quando houver. */
async function chamarImportacao<T>(corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("importar-acervo", { body: corpo });
  if (error) {
    const detalhe = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(detalhe?.error ?? error.message ?? "Não foi possível falar com a importação.");
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

/** Cargas preparadas no Admin, com o andamento de cada uma (view `admin_acervo_cargas`). */
export const useCargasAcervo = () =>
  useQuery({
    queryKey: queryKeys.admin.cargasAcervo,
    refetchOnMount: true,
    queryFn: async (): Promise<CargaDoAcervo[]> => {
      const { data, error } = await (supabase as any).from("admin_acervo_cargas").select("*").order("criado_em", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CargaDoAcervo[];
    },
  });

/** Cota do Google Books usada hoje, configuração e tamanho da fila. */
export const useResumoDaImportacao = () =>
  useQuery({
    queryKey: queryKeys.admin.importacaoHoje,
    refetchOnMount: true,
    queryFn: async (): Promise<ResumoDaImportacao> => {
      const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const [consumo, config, fila] = await Promise.all([
        (supabase as any).from("google_books_consumo").select("consultas, consultas_importacao").eq("dia", dia).maybeSingle(),
        supabase.from("app_settings").select("value").eq("key", "importacao_acervo").maybeSingle(),
        (supabase as any).from("acervo_candidatos").select("isbn13", { count: "exact", head: true }).eq("status", "pendente"),
      ]);
      const v = (config.data?.value ?? {}) as Record<string, unknown>;
      return {
        consultasHoje: consumo.data?.consultas ?? 0,
        consultasDaImportacaoHoje: consumo.data?.consultas_importacao ?? 0,
        limiteDiario: Number(v.limite_diario) || 1000,
        reserva: Number(v.reserva) || 150,
        ativa: v.ativa !== false,
        pendentes: fila.count ?? 0,
      };
    },
  });

export const usePreviaDaCarga = () =>
  useMutation({ mutationFn: (filtros: FiltrosDeCarga) => chamarImportacao<PreviaDaCarga>({ acao: "previa", ...filtros }) });

export const usePrepararCarga = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (filtros: FiltrosDeCarga) =>
      chamarImportacao<{ carga_id: string; enfileirados: number }>({ acao: "preparar", ...filtros }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.admin.cargasAcervo });
      qc.invalidateQueries({ queryKey: queryKeys.admin.importacaoHoje });
    },
  });
};

export interface ResultadoDoProcessamento {
  orcamento: number;
  consultas: number;
  importados: number;
  ja_existentes: number;
  incompletos: number;
  nao_encontrados: number;
  erros: number;
  parou_por: string | null;
}

/** Processa a carga agora, com a cota que sobrou hoje (no máximo uma execução). */
export const useProcessarCarga = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cargaId: string) => chamarImportacao<ResultadoDoProcessamento>({ acao: "processar", carga_id: cargaId }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: queryKeys.admin.cargasAcervo });
      qc.invalidateQueries({ queryKey: queryKeys.admin.importacaoHoje });
      qc.invalidateQueries({ queryKey: queryKeys.acervo.obras });
    },
  });
};
