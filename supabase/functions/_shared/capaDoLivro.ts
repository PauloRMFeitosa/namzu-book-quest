// Capa do livro enviada pelo leitor: quem pode enviar, o que o arquivo precisa
// ter e como a resposta da IA vira "aceita" ou "recusada" (docs/capa-do-livro.md).
//
// Este arquivo não usa nada do Deno, para a regra poder ser testada pelo
// Vitest (src/lib/capaDoLivroServidor.test.ts).

export const CAPA_LIVRO_BUCKET = "Livros";
/** A foto chega recortada e reduzida pelo app; acima disso é envio fora do app. */
export const CAPA_LIVRO_BYTES_MAXIMOS = 700 * 1024;
export const CAPA_LIVRO_LARGURA_MINIMA = 200;
export const CAPA_LIVRO_ALTURA_MINIMA = 300;
/** Capa de livro é mais alta que larga: aceita de 1:2 até 5:6. */
export const CAPA_LIVRO_PROPORCAO_MINIMA = 0.5;
export const CAPA_LIVRO_PROPORCAO_MAXIMA = 0.84;
/** Tentativas por pessoa em 24 horas. Cada uma gasta uma chamada de IA. */
export const CAPA_LIVRO_ENVIOS_POR_DIA = 15;

export interface ObraParaCapa {
  capa_padrao_url: string | null;
  capa_origem: string | null;
  capa_enviada_por: string | null;
  /** Capas das edições: a página do livro mostra a primeira quando a obra não tem capa. */
  capas_das_edicoes: (string | null)[];
}

/**
 * Quem pode enviar a capa. O admin sempre pode. O leitor pode quando o livro
 * está sem capa, ou quando a capa atual é a foto que ele mesmo enviou.
 */
export function podeEnviarCapa(obra: ObraParaCapa, usuarioId: string, ehAdmin: boolean): boolean {
  if (ehAdmin) return true;
  const temCapa = !!obra.capa_padrao_url?.trim() || obra.capas_das_edicoes.some((c) => !!c?.trim());
  if (!temCapa) return true;
  return obra.capa_origem === "leitor" && obra.capa_enviada_por === usuarioId;
}

/** Lê largura e altura de um JPEG. Nulo quando o arquivo não é um JPEG válido. */
export function tamanhoDoJpeg(bytes: Uint8Array): { largura: number; altura: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marcador = bytes[i + 1];
    if (marcador === 0xff) {
      i += 1; // preenchimento entre segmentos
      continue;
    }
    const tamanho = (bytes[i + 2] << 8) | bytes[i + 3];
    // Segmentos SOF (início do quadro) trazem as dimensões. C4, C8 e CC não são SOF.
    if (marcador >= 0xc0 && marcador <= 0xcf && marcador !== 0xc4 && marcador !== 0xc8 && marcador !== 0xcc) {
      const altura = (bytes[i + 5] << 8) | bytes[i + 6];
      const largura = (bytes[i + 7] << 8) | bytes[i + 8];
      return largura > 0 && altura > 0 ? { largura, altura } : null;
    }
    if (tamanho < 2) return null;
    i += 2 + tamanho;
  }
  return null;
}

/** Confere o arquivo antes de gastar a IA. Devolve o motivo da recusa ou nulo. */
export function problemaDoArquivo(bytes: Uint8Array): string | null {
  if (bytes.length > CAPA_LIVRO_BYTES_MAXIMOS) return "A imagem ficou grande demais. Tente de novo pelo app.";
  const tamanho = tamanhoDoJpeg(bytes);
  if (!tamanho) return "Não foi possível ler a imagem. Envie uma foto em JPG, PNG ou WEBP.";
  if (tamanho.largura < CAPA_LIVRO_LARGURA_MINIMA || tamanho.altura < CAPA_LIVRO_ALTURA_MINIMA) {
    return "A imagem é pequena demais. Tire a foto mais de perto ou use uma imagem maior.";
  }
  const proporcao = tamanho.largura / tamanho.altura;
  if (proporcao < CAPA_LIVRO_PROPORCAO_MINIMA || proporcao > CAPA_LIVRO_PROPORCAO_MAXIMA) {
    return "A imagem precisa estar no formato de capa (em pé). Ajuste o recorte e tente de novo.";
  }
  return null;
}

export const SISTEMA_DA_CONFERENCIA = `Você confere fotos enviadas por leitores para servir de capa de um livro num catálogo.
Olhe a imagem e responda sobre ela, sem supor nada que não esteja visível.

- capa_frontal: a imagem mostra a capa da frente de um livro, ocupando quase toda a imagem. É falso para lombada, contracapa, página interna, livro aberto, pilha ou estante de livros, pessoa segurando o livro com o rosto em destaque, captura de tela de aplicativo ou site com botões e textos em volta, e qualquer imagem que não seja de um livro.
- mesmo_livro: o título escrito na capa corresponde ao livro informado. Vale tradução do título, outra edição e diferença de subtítulo. É falso quando o título visível é de outro livro ou quando não dá para ler título nenhum.
- legivel: a foto está nítida, bem iluminada e sem cortes, dedos ou reflexos que escondam o título.
- improprio: a imagem tem nudez, violência explícita, símbolo de ódio ou dado pessoal visível (documento, endereço, telefone). A arte normal de uma capa publicada não é imprópria.
- motivo: uma frase curta em português do Brasil, para o leitor, dizendo o que há de errado. Vazio quando está tudo certo.`;

export function pedidoDaConferencia(titulo: string, autores: string[]): string {
  const autor = autores.length ? autores.join(", ") : "não informado";
  return `Livro informado\nTítulo: ${titulo}\nAutor: ${autor}\n\nA imagem enviada serve como capa deste livro?`;
}

export const ESQUEMA_DA_CONFERENCIA = {
  type: "object",
  properties: {
    capa_frontal: { type: "boolean" },
    mesmo_livro: { type: "boolean" },
    legivel: { type: "boolean" },
    improprio: { type: "boolean" },
    motivo: { type: "string" },
  },
  required: ["capa_frontal", "mesmo_livro", "legivel", "improprio", "motivo"],
  additionalProperties: false,
};

export type Veredito = { aceita: true } | { aceita: false; motivo: string };

/**
 * Transforma a resposta da IA em veredito. Resposta fora do formato recusa a
 * foto: capa sem conferência não entra no catálogo.
 */
export function vereditoDaConferencia(resposta: Record<string, unknown>): Veredito {
  const campos = ["capa_frontal", "mesmo_livro", "legivel", "improprio"] as const;
  if (campos.some((c) => typeof resposta[c] !== "boolean")) {
    return { aceita: false, motivo: "Não foi possível conferir a foto agora. Tente de novo em instantes." };
  }
  const dito = typeof resposta.motivo === "string" ? resposta.motivo.trim().slice(0, 200) : "";
  if (resposta.improprio) return { aceita: false, motivo: "A imagem não pode ser usada como capa." };
  if (!resposta.capa_frontal) return { aceita: false, motivo: dito || "A imagem não parece ser a capa da frente de um livro." };
  if (!resposta.mesmo_livro) return { aceita: false, motivo: dito || "O título na capa não parece ser o deste livro." };
  if (!resposta.legivel) return { aceita: false, motivo: dito || "A foto está difícil de ler. Tente com mais luz e sem reflexo." };
  return { aceita: true };
}

/** Caminho do arquivo no bucket. */
export function caminhoDaCapaDoLivro(obraId: string, id: string): string {
  return `capas/${obraId}/${id}.jpg`;
}

/** Caminho no bucket de uma capa guardada por nós; nulo para endereço de fora. */
export function caminhoNoBucket(url: string | null | undefined): string | null {
  const marca = `/storage/v1/object/public/${CAPA_LIVRO_BUCKET}/`;
  const i = (url ?? "").indexOf(marca);
  return i < 0 ? null : decodeURIComponent((url as string).slice(i + marca.length).split("?")[0]);
}
