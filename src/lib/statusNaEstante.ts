// Em que prateleira o livro aparece (Lendo, Lidos, Abandonados, Quero ler),
// a partir do status do livro na estante (usuario_livros) e das leituras dele
// (usuario_leituras). As telas da estante, do perfil e do perfil público usam
// esta regra, para mostrarem a mesma coisa.
//
// Uma leitura em andamento manda: livro já lido que está sendo relido aparece
// em Lendo. Sem leitura em andamento, uma leitura concluída (ou o livro marcado
// como lido) leva a Lidos; depois vem Abandonados; sem leituras, vale o que
// está no livro.

export type StatusNaEstante = "lendo" | "lido" | "abandonado" | "quero_ler" | (string & {});

export function statusNaEstante(statusDoLivro: string | null | undefined, statusDasLeituras: (string | null | undefined)[] = []): StatusNaEstante {
  if (statusDasLeituras.includes("lendo")) return "lendo";
  if (statusDoLivro === "lido" || statusDoLivro === "concluido" || statusDasLeituras.includes("concluido")) return "lido";
  if (statusDoLivro === "abandonado" || statusDasLeituras.includes("abandonado")) return "abandonado";
  if (statusDoLivro === "lendo") return statusDasLeituras.length ? "abandonado" : "lendo";
  return statusDoLivro ?? "quero_ler";
}

/** Status das leituras vindas junto do livro (`usuario_leituras(status)` no select). */
export const statusDasLeiturasDo = (livro: { usuario_leituras?: { status: string }[] | null }) =>
  (livro.usuario_leituras ?? []).map((l) => l.status);
