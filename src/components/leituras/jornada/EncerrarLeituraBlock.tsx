import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookX, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { calcularProgresso, type LivroDetalhe } from "@/hooks/leituras/useLivroDetalhe";
import { useAbandonarLeitura, useRemoverLeitura } from "@/hooks/leituras/useEncerrarLeitura";
import { acaoDeEncerrar, registrosDaLeitura, textoDosRegistros } from "@/lib/encerrarLeitura";
import { useSessaoAtiva } from "@/stores/sessaoAtivaStore";

// Fim da página da leitura: "Remover leitura" quando nada foi registrado,
// "Abandonar leitura" quando já há registro (src/lib/encerrarLeitura.ts).
export const EncerrarLeituraBlock = ({ livro }: { livro: LivroDetalhe }) => {
  const navigate = useNavigate();
  const { sessao } = useSessaoAtiva();
  const [aberto, setAberto] = useState(false);
  const [tirarDaEstante, setTirarDaEstante] = useState(false);
  const remover = useRemoverLeitura();
  const abandonar = useAbandonarLeitura();

  const registros = registrosDaLeitura(livro.leituras, !!livro.leitura_pos);
  const acao = acaoDeEncerrar(livro.status, registros);
  const progresso = calcularProgresso(livro);

  // Tirar o livro da estante só faz sentido quando esta é a única leitura e ele não tem avaliação.
  const { data: outrasLeituras } = useQuery({
    queryKey: ["outras-leituras-do-livro", livro.usuario_livro_id, livro.id],
    enabled: aberto && acao === "remover",
    queryFn: async () => {
      const { count } = await supabase
        .from("usuario_leituras")
        .select("id", { count: "exact", head: true })
        .eq("usuario_livro_id", livro.usuario_livro_id)
        .neq("id", livro.id);
      return count ?? 0;
    },
  });
  // Enquanto a conferência não volta, a opção fica escondida.
  const podeTirarDaEstante = outrasLeituras === 0 && !livro.nota;

  if (!acao) return null;

  const alvo = { usuarioLeituraId: livro.id, usuarioLivroId: livro.usuario_livro_id, clubeId: livro.clube_id };
  const ocupado = remover.isPending || abandonar.isPending;
  const titulo = livro.obras?.titulo_original ?? "este livro";

  const abrir = () => {
    if (sessao?.usuarioLeituraId === livro.id) {
      toast.error("Há uma sessão de leitura aberta deste livro. Encerre a sessão antes.");
      return;
    }
    setTirarDaEstante(false);
    setAberto(true);
  };

  const confirmar = async () => {
    try {
      if (acao === "remover") {
        await remover.mutateAsync({ ...alvo, tirarDaEstante: tirarDaEstante && podeTirarDaEstante });
        setAberto(false);
        navigate("/leituras", { replace: true });
      } else {
        await abandonar.mutateAsync(alvo);
        setAberto(false);
      }
    } catch {
      /* o hook já mostrou o erro */
    }
  };

  return (
    <section className="card-soft p-4 flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Não vai continuar?</h2>
      <p className="text-sm text-muted-foreground">
        {acao === "remover"
          ? "Você ainda não registrou nada nesta leitura. Dá para removê-la sem perder nada."
          : "Abandone a leitura: o que você registrou fica guardado e dá para retomar depois."}
      </p>
      <Button variant="outline" className="rounded-xl h-9 self-start gap-1.5 text-destructive hover:text-destructive" onClick={abrir}>
        {acao === "remover" ? <Trash2 className="w-4 h-4" /> : <BookX className="w-4 h-4" />}
        {acao === "remover" ? "Remover leitura" : "Abandonar leitura"}
      </Button>

      <AlertDialog open={aberto} onOpenChange={(v) => !ocupado && setAberto(v)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{acao === "remover" ? "Remover esta leitura?" : "Abandonar esta leitura?"}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                {acao === "remover" ? (
                  <p>
                    A leitura de <span className="font-medium text-foreground">{titulo}</span> sai de Minhas leituras.
                    {outrasLeituras === undefined || tirarDaEstante
                      ? ""
                      : outrasLeituras > 0
                        ? " O livro continua na sua estante, com as outras leituras dele."
                        : " O livro volta para Quero ler na sua estante."}
                  </p>
                ) : (
                  <>
                    <p>
                      A leitura de <span className="font-medium text-foreground">{titulo}</span> sai de Em andamento
                      {progresso.paginasLidas > 0 ? `. Você parou na página ${progresso.paginasLidas}` : ""}.
                    </p>
                    <p>
                      Ficam guardados {textoDosRegistros(registros)}. Para retomar, abra o livro e toque em Retomar leitura.
                    </p>
                  </>
                )}
                {livro.clube_id && <p>Esta leitura é do clube: o organizador deixa de ver o seu progresso neste livro.</p>}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>

          {acao === "remover" && podeTirarDaEstante && (
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <Checkbox
                id="tirar-da-estante"
                checked={tirarDaEstante}
                onCheckedChange={(v) => setTirarDaEstante(v === true)}
                className="mt-0.5"
              />
              <Label htmlFor="tirar-da-estante" className="font-normal leading-snug cursor-pointer">
                Tirar o livro da minha estante também
              </Label>
            </label>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={ocupado}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" onClick={confirmar} disabled={ocupado}>
              {ocupado ? <Loader2 className="w-4 h-4 animate-spin" /> : acao === "remover" ? "Remover" : "Abandonar"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};
