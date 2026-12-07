import { supabase } from "@/integrations/supabase/client";
import { base64DoRecorte } from "@/lib/capaDoLivro";

export type ResultadoDoEnvio =
  | { ok: true; capaUrl: string; provisoria: boolean }
  /** `recusada`: a conferência não aceitou a foto e o motivo é para a pessoa ler. */
  | { ok: false; recusada: boolean; motivo: string };

const FALHA = "Não foi possível salvar a capa. Tente de novo.";

/** Envia a capa recortada para a conferência. Nunca lança: o motivo vem no resultado. */
export async function enviarCapaDoLivro(obraId: string, recorteDataUrl: string): Promise<ResultadoDoEnvio> {
  const { data, error } = await supabase.functions.invoke("enviar-capa-livro", {
    body: { obra_id: obraId, imagem_base64: base64DoRecorte(recorteDataUrl) },
  });
  if (error) {
    // Erros 4xx/5xx trazem a mensagem no corpo da resposta.
    let motivo = FALHA;
    try {
      const corpo = await (error as { context?: Response }).context?.json();
      if (typeof corpo?.error === "string") motivo = corpo.error;
    } catch {
      // mantém a mensagem padrão
    }
    return { ok: false, recusada: false, motivo };
  }
  if (data?.ok && typeof data.capa_url === "string") {
    return { ok: true, capaUrl: data.capa_url, provisoria: !!data.provisoria };
  }
  return { ok: false, recusada: true, motivo: typeof data?.motivo === "string" ? data.motivo : FALHA };
}
