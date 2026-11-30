import type { QueryClient } from "@tanstack/react-query";

// Consultas das telas de leitura (Minhas leituras, página da leitura,
// estante, página da obra). Elas fogem do padrão global do QueryClient, que
// guarda os dados por 5 minutos sem buscar de novo: aqui a pessoa acabou de
// registrar algo e espera ver na hora, inclusive em outro aparelho.
//
// O resto do app continua com o padrão global (ver CLAUDE.md, "Configuração do
// React Query"), para não multiplicar as consultas ao Supabase.

export const CHAVES_DE_LEITURA = [
  "livro-detalhe",
  "livro-header",
  "timeline-livro",
  "minha-resenha",
  "minhas-leituras-lendo",
  "minhas-leituras-concluidos",
  "minhas-leituras-ultima-sessao",
  "minhas-leituras-stats",
  "meus-livros",
  "livros-progresso",
  "ultimas-leituras",
  "meu-livro-obra",
  "obra-citacoes",
  "perfil-livros",
  "perfil-publico-livros",
] as const;

/**
 * Busca de novo sempre que a tela abre, quando a pessoa volta para o app
 * (troca de aba ou desbloqueia o celular) e quando a conexão volta. Duas
 * telas pedindo a mesma consulta ao mesmo tempo viram uma busca só.
 */
export const PADRAO_DAS_CONSULTAS_DE_LEITURA = {
  staleTime: 0,
  refetchOnMount: true,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
} as const;

export function aplicarPadraoDasConsultasDeLeitura(qc: QueryClient): void {
  for (const chave of CHAVES_DE_LEITURA) qc.setQueryDefaults([chave], PADRAO_DAS_CONSULTAS_DE_LEITURA);
}

/** Marca todas as consultas de leitura como desatualizadas; as que estão na tela são buscadas de novo na hora. */
export function invalidarConsultasDeLeitura(qc: QueryClient): void {
  qc.invalidateQueries({ predicate: (q) => (CHAVES_DE_LEITURA as readonly string[]).includes(q.queryKey[0] as string) });
}

/** A leitura (usuario_leituras.id) já aparece em alguma consulta guardada neste aparelho? */
export function leituraConhecida(qc: QueryClient, usuarioLeituraId: string): boolean {
  if (qc.getQueryData(["livro-detalhe", usuarioLeituraId]) !== undefined) return true;
  return qc
    .getQueriesData<unknown>({ predicate: (q) => ["minhas-leituras-lendo", "minhas-leituras-concluidos"].includes(q.queryKey[0] as string) })
    .some(([, dados]) => Array.isArray(dados) && dados.some((l) => (l as { usuario_leitura_id?: string })?.usuario_leitura_id === usuarioLeituraId));
}
