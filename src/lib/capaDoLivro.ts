// Capa do livro enviada pelo leitor (docs/capa-do-livro.md).
//
// O leitor fotografa a capa, recorta em 2:3 e o app manda um JPEG de até
// 600x900 para a Edge Function `enviar-capa-livro`, que confere com a IA se a
// foto é mesmo a capa daquele livro antes de guardar. A regra que vale é a do
// servidor (supabase/functions/_shared/capaDoLivro.ts); aqui fica só o que a
// tela precisa: quando mostrar o botão e o tamanho do arquivo.

export const CAPA_LIVRO_ASPECTO = { w: 2, h: 3 };
export const CAPA_LIVRO_LARGURA_MAXIMA = 600;
export const CAPA_LIVRO_LARGURA_MINIMA = 200;
export const CAPA_LIVRO_ALTURA_MINIMA = 300;
export const CAPA_LIVRO_ARQUIVO_MAXIMO = 10 * 1024 * 1024;

/** Tamanho final da capa: até 600x900, sem ampliar foto pequena. */
export function tamanhoDaCapaDoLivro(larguraDoRecorte: number, alturaDoRecorte: number) {
  const proporcao = CAPA_LIVRO_ASPECTO.w / CAPA_LIVRO_ASPECTO.h;
  const largura = Math.max(1, Math.round(Math.min(CAPA_LIVRO_LARGURA_MAXIMA, larguraDoRecorte, alturaDoRecorte * proporcao)));
  return { largura, altura: Math.max(1, Math.round(largura / proporcao)) };
}

export interface CapaDaObra {
  capa_padrao_url?: string | null;
  capa_origem?: string | null;
  capa_enviada_por?: string | null;
  edicoes?: { capa_url?: string | null }[] | null;
}

export type SituacaoDaCapa =
  /** Livro sem capa: qualquer leitor pode enviar. */
  | "enviar"
  /** A capa é a foto do próprio leitor (ou quem vê é admin): pode trocar. */
  | "trocar"
  /** Já tem capa e quem vê não pode mexer. */
  | "nenhuma";

/** O que a página do livro oferece para quem está vendo. Espelha `podeEnviarCapa` do servidor. */
export function situacaoDaCapa(obra: CapaDaObra, usuarioId: string | null | undefined, ehAdmin: boolean): SituacaoDaCapa {
  if (!usuarioId) return "nenhuma";
  const temCapa = !!obra.capa_padrao_url?.trim() || (obra.edicoes ?? []).some((e) => !!e.capa_url?.trim());
  if (!temCapa) return "enviar";
  if (ehAdmin) return "trocar";
  return obra.capa_origem === "leitor" && obra.capa_enviada_por === usuarioId ? "trocar" : "nenhuma";
}

/** Motivo para recusar o arquivo escolhido, antes de abrir o recorte. Nulo quando serve. */
export function problemaDoArquivoEscolhido(arquivo: { type: string; name: string; size: number }): string | null {
  const tipoValido = /^image\/(jpeg|jpg|png|webp|heic|heif)$/i.test(arquivo.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(arquivo.name);
  if (!tipoValido) return "Formato inválido. Use JPG, PNG ou WEBP.";
  if (arquivo.size > CAPA_LIVRO_ARQUIVO_MAXIMO) return "Imagem muito grande (máximo 10 MB).";
  return null;
}

/** Tira o prefixo `data:image/jpeg;base64,` do recorte. */
export function base64DoRecorte(dataUrl: string): string {
  const i = dataUrl.indexOf(",");
  return i < 0 ? dataUrl : dataUrl.slice(i + 1);
}
