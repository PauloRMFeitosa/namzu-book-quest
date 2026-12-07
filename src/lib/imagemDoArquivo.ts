// Leitura de fotos escolhidas no aparelho, usada pelos envios de capa
// (capa do clube e capa do livro).

export const ehHeic = (arquivo: File) => /heic|heif/i.test(arquivo.type) || /\.(heic|heif)$/i.test(arquivo.name);

/** Converte a foto do iPhone (HEIC) em JPEG. A biblioteca só é baixada quando precisa. */
export async function converterHeicParaJpeg(arquivo: File): Promise<File> {
  const { default: heic2any } = await import("heic2any");
  const convertido = await heic2any({ blob: arquivo, toType: "image/jpeg", quality: 0.9 });
  const blob = Array.isArray(convertido) ? convertido[0] : convertido;
  return new File([blob], arquivo.name.replace(/\.(heic|heif)$/i, ".jpg"), { type: "image/jpeg" });
}

export const arquivoParaDataUrl = (arquivo: File) =>
  new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(new Error("Não foi possível carregar a imagem"));
    leitor.readAsDataURL(arquivo);
  });

/** Largura e altura da imagem. Rejeita quando o navegador não consegue abrir. */
export const tamanhoDaImagem = (dataUrl: string) =>
  new Promise<{ largura: number; altura: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ largura: img.naturalWidth, altura: img.naturalHeight });
    img.onerror = () => reject(new Error("Não foi possível ler esta imagem"));
    img.src = dataUrl;
  });
