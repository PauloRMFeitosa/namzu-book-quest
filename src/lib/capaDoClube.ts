// Capa do clube: tamanho do arquivo e onde ele fica (docs/pagina-publica.md).
//
// A capa é recortada em 16:10 e salva em JPEG de no máximo 1200x750, que é o
// que o topo do clube e a prévia de links (1200x630) precisam. Foto maior que
// isso só pesa para quem abre o app. O bucket Clubes recusa arquivo acima de
// 2 MB e o banco recusa capa guardada como texto (migração clube_capa_no_bucket).

export const CAPA_BUCKET = "Clubes";
export const CAPA_LARGURA_MAXIMA = 1200;
export const CAPA_PROPORCAO = 16 / 10;
export const CAPA_QUALIDADE = 0.82;

/** Tamanho final da capa: até 1200x750, sem ampliar foto pequena. */
export function tamanhoDaCapa(larguraDoRecorte: number, alturaDoRecorte: number) {
  const largura = Math.max(1, Math.round(Math.min(CAPA_LARGURA_MAXIMA, larguraDoRecorte, alturaDoRecorte * CAPA_PROPORCAO)));
  return { largura, altura: Math.max(1, Math.round(largura / CAPA_PROPORCAO)) };
}

/** Caminho do arquivo no bucket. A pasta do usuário é a que a regra de apagar confere. */
export function caminhoDaCapa(usuarioId: string, id: string = crypto.randomUUID()) {
  return `capas/${usuarioId}/${id}.jpg`;
}
