import { useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CapaEditor } from "@/components/clubes/shared/CapaEditor";
import {
  CAPA_LIVRO_ALTURA_MINIMA,
  CAPA_LIVRO_ASPECTO,
  CAPA_LIVRO_LARGURA_MINIMA,
  problemaDoArquivoEscolhido,
  tamanhoDaCapaDoLivro,
} from "@/lib/capaDoLivro";
import { arquivoParaDataUrl, converterHeicParaJpeg, ehHeic, tamanhoDaImagem } from "@/lib/imagemDoArquivo";
import { enviarCapaDoLivro } from "@/services/capaDoLivro";
import { registrarEvento } from "@/services/analytics";

interface Props {
  /** Título do livro, mostrado na janela para a pessoa conferir. */
  titulo: string;
  /** Texto do botão: "Enviar capa" ou "Trocar capa". */
  rotulo: string;
  /**
   * Livro que recebe a capa. Sem ele (livro ainda não cadastrado), a janela só
   * devolve o recorte em `aoRecortar` e quem chamou envia depois.
   */
  obraId?: string;
  /** Capa conferida e salva. */
  aoEnviar?: (capaUrl: string) => void;
  /** Recorte pronto, quando não há `obraId`. */
  aoRecortar?: (recorteDataUrl: string) => void;
  className?: string;
}

/**
 * Botão que abre a câmera ou a galeria, recorta a foto em 2:3 e envia para a
 * conferência por IA (docs/capa-do-livro.md). É uma ação rápida de um campo,
 * por isso é janela e não página.
 */
export const EnviarCapaDoLivro = ({ titulo, rotulo, obraId, aoEnviar, aoRecortar, className }: Props) => {
  const entrada = useRef<HTMLInputElement>(null);
  const [aberto, setAberto] = useState(false);
  const [origem, setOrigem] = useState("");
  const [recorte, setRecorte] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  const escolher = async (arquivo: File | null) => {
    if (!arquivo) return;
    const problema = problemaDoArquivoEscolhido(arquivo);
    if (problema) return toast.error(problema);
    setCarregando(true);
    try {
      const pronto = ehHeic(arquivo) ? await converterHeicParaJpeg(arquivo) : arquivo;
      const dataUrl = await arquivoParaDataUrl(pronto);
      const { largura, altura } = await tamanhoDaImagem(dataUrl);
      if (largura < CAPA_LIVRO_LARGURA_MINIMA || altura < CAPA_LIVRO_ALTURA_MINIMA) {
        throw new Error(`Imagem muito pequena. Use ao menos ${CAPA_LIVRO_LARGURA_MINIMA}×${CAPA_LIVRO_ALTURA_MINIMA} px.`);
      }
      setOrigem(dataUrl);
      setRecorte("");
      setErro("");
      setAberto(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir esta foto");
    } finally {
      setCarregando(false);
    }
  };

  const confirmar = async () => {
    if (!recorte) return;
    if (!obraId) {
      aoRecortar?.(recorte);
      setAberto(false);
      return;
    }
    setCarregando(true);
    setErro("");
    const resultado = await enviarCapaDoLivro(obraId, recorte);
    setCarregando(false);
    if (resultado.ok === false) {
      setErro(resultado.motivo);
      return;
    }
    registrarEvento("capa_do_livro_enviada", { props: { provisoria: resultado.provisoria } });
    toast.success("Capa salva. Obrigado por completar o acervo!");
    setAberto(false);
    aoEnviar?.(resultado.capaUrl);
  };

  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="hidden"
        onChange={(e) => {
          escolher(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={carregando}
        onClick={() => entrada.current?.click()}
        className={className}
      >
        {carregando && !aberto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
        {rotulo}
      </Button>

      <Dialog open={aberto} onOpenChange={(o) => !carregando && setAberto(o)}>
        <DialogContent className="max-w-sm max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Capa do livro</DialogTitle>
            <DialogDescription>
              Enquadre só a capa da frente de <span className="font-medium text-foreground">{titulo}</span>, com o título
              legível. A foto é conferida antes de ser salva.
            </DialogDescription>
          </DialogHeader>
          {origem && (
            <div className="mx-auto w-full max-w-[240px]">
              <CapaEditor
                src={origem}
                onCropped={setRecorte}
                aspecto={CAPA_LIVRO_ASPECTO}
                tamanho={tamanhoDaCapaDoLivro}
                semPrevias
              />
            </div>
          )}
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="ghost" onClick={() => setAberto(false)} disabled={carregando}>
              Cancelar
            </Button>
            <Button type="button" onClick={confirmar} disabled={carregando || !recorte}>
              {carregando && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
              {carregando ? "Conferindo…" : obraId ? "Enviar capa" : "Usar esta foto"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
