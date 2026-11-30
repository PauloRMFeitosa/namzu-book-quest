// Remover ou abandonar uma leitura em andamento. Lógica pura, testável sem React.
//
// - Remover: só quando nada foi registrado na leitura. Apaga a leitura, e o
//   livro volta para "Quero ler" (ou sai da estante, se a pessoa escolher).
// - Abandonar: quando já há algum registro. A leitura fica marcada como
//   abandonada, com tudo o que foi registrado guardado, e pode ser retomada.

export type AcaoDeEncerrar = "remover" | "abandonar";

/** O que o app sabe de uma sessão da leitura (`useLivroDetalhe`). */
export interface SessaoParaEncerrar {
  tipo: string;
  registros_progresso?: number;
  paginas_lidas: number | null;
  percentual_lido: number | null;
  leitura_pre: unknown | null;
  leitura_conteudo: unknown[];
  leitura_citacoes: unknown[];
  leitura_aplicacoes: unknown[];
  leitura_links: unknown[];
  leitura_tags: unknown[];
}

export interface RegistrosDaLeitura {
  progresso: number;
  citacoes: number;
  anotacoes: number;
  /** Pré-leitura, pós-leitura, tags e links. */
  outros: number;
}

export function registrosDaLeitura(sessoes: SessaoParaEncerrar[], temPosLeitura = false): RegistrosDaLeitura {
  let progresso = 0;
  let citacoes = 0;
  let anotacoes = 0;
  let outros = temPosLeitura ? 1 : 0;
  for (const s of sessoes) {
    // Sessão aberta e fechada sem marcar página não conta como registro.
    progresso += s.registros_progresso ?? ((s.paginas_lidas ?? 0) > 0 || (s.percentual_lido ?? 0) > 0 ? 1 : 0);
    citacoes += s.leitura_citacoes.length;
    anotacoes += s.leitura_conteudo.length + s.leitura_aplicacoes.length;
    outros += (s.leitura_pre ? 1 : 0) + s.leitura_tags.length + s.leitura_links.length;
  }
  return { progresso, citacoes, anotacoes, outros };
}

export const temRegistro = (r: RegistrosDaLeitura) => r.progresso + r.citacoes + r.anotacoes + r.outros > 0;

/** Qual opção a leitura oferece. Só leitura em andamento pode ser removida ou abandonada. */
export function acaoDeEncerrar(status: string, registros: RegistrosDaLeitura): AcaoDeEncerrar | null {
  if (status !== "lendo") return null;
  return temRegistro(registros) ? "abandonar" : "remover";
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "3 registros de progresso e 2 citações", para a confirmação de abandonar. */
export function textoDosRegistros(r: RegistrosDaLeitura): string {
  const partes: string[] = [];
  if (r.progresso) partes.push(plural(r.progresso, "registro de progresso", "registros de progresso"));
  if (r.citacoes) partes.push(plural(r.citacoes, "citação", "citações"));
  if (r.anotacoes) partes.push(plural(r.anotacoes, "anotação", "anotações"));
  if (r.outros && !partes.length) partes.push("suas anotações");
  if (partes.length <= 1) return partes[0] ?? "";
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

/**
 * Status do livro na estante (`usuario_livros`) a partir das leituras que
 * sobram: uma em andamento manda; senão, uma concluída; senão, uma
 * abandonada; sem nenhuma, o livro fica em "Quero ler".
 */
export function statusDoLivro(statusDasLeituras: string[]): "lendo" | "lido" | "abandonado" | "quero_ler" {
  if (statusDasLeituras.includes("lendo")) return "lendo";
  if (statusDasLeituras.includes("concluido")) return "lido";
  if (statusDasLeituras.includes("abandonado")) return "abandonado";
  return "quero_ler";
}
