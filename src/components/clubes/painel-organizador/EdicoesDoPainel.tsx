import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarRange, Copy, Lock, Pencil, Play, Plus, Send, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EditarEdicaoDialog } from "@/components/clubes/painel-organizador/EditarEdicaoDialog";
import { EnviarNoWhatsApp } from "@/components/clubes/shared/EnviarNoWhatsApp";
import { Bloco } from "@/components/painel/PartesDoPainel";
import {
  useCancelarEdicao,
  useConvidarParaEdicao,
  useEdicoesDoMembro,
  useIniciarEdicao,
  usePainelDeEdicoes,
  useTrazerLivroParaEdicaoAtual,
} from "@/hooks/clubes/useEdicoes";
import {
  ROTULO_DO_STATUS,
  avisoDaVirada,
  contagemDaVirada,
  mensagemDoConviteDeEdicao,
  periodoDaEdicao,
  resumoDaEdicao,
  semConvite,
  situacaoNaVirada,
  type EdicaoDoClube,
} from "@/lib/edicoes";
import { linkDoConviteDeEdicao } from "@/lib/convite";
import { cn } from "@/lib/utils";

const TONS = {
  fica: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
  espera: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  sai: "bg-muted text-muted-foreground",
};

const Pessoa = ({ nome, avatar }: { nome: string | null; avatar: string | null }) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <Avatar className="w-8 h-8 shrink-0">
      <AvatarImage src={avatar ?? undefined} />
      <AvatarFallback>{(nome ?? "?").slice(0, 1).toUpperCase()}</AvatarFallback>
    </Avatar>
    <span className="text-sm truncate">{nome ?? "Sem nome"}</span>
  </div>
);

const Cabecalho = ({ edicao }: { edicao: EdicaoDoClube }) => (
  <div className="flex flex-col gap-1">
    <p className="text-sm text-muted-foreground flex items-center gap-1.5">
      <CalendarRange className="w-4 h-4 shrink-0" aria-hidden="true" />
      {periodoDaEdicao(edicao) || "Sem datas definidas"}
    </p>
    <p className="text-sm text-muted-foreground">{resumoDaEdicao(edicao)}</p>
  </div>
);

// Painel do organizador > Edições: a edição em andamento, a próxima (com os
// convites e a virada) e as anteriores. Recurso do plano Profissional.
export const EdicoesDoPainel = ({ clubeId, nomeClube }: { clubeId: string; nomeClube: string }) => {
  const { data: painel, isLoading, error } = usePainelDeEdicoes(clubeId);
  const { data: historico } = useEdicoesDoMembro(clubeId, !!painel?.liberado);
  const convidar = useConvidarParaEdicao(clubeId);
  const cancelar = useCancelarEdicao(clubeId);
  const iniciar = useIniciarEdicao(clubeId);
  const trazer = useTrazerLivroParaEdicaoAtual(clubeId);
  const [editando, setEditando] = useState<EdicaoDoClube | null>(null);
  const [confirmando, setConfirmando] = useState<"iniciar" | "cancelar" | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);

  if (isLoading) return <Skeleton className="h-48 rounded-xl max-w-3xl" />;
  if (error || !painel) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Não foi possível carregar as edições. Tente de novo em instantes.
      </p>
    );
  }

  const atual = painel.edicoes.find((e) => e.status === "andamento") ?? null;
  const proxima = painel.edicoes.find((e) => e.status === "preparacao") ?? null;
  const anteriores = painel.edicoes.filter((e) => e.status === "encerrada");

  if (!painel.liberado) {
    return (
      <div className="max-w-3xl">
        <Bloco
          titulo="Edições do clube"
          descricao="Divida o clube em períodos: o ano, o semestre ou o nome que você der."
        >
          <ul className="text-sm text-muted-foreground list-disc pl-5 flex flex-col gap-1">
            <li>Cada edição tem os seus membros, a sua trilha de livros e os seus encontros.</li>
            <li>Na virada, você convida quem participou da edição anterior e abre vaga para gente nova.</li>
            <li>As edições anteriores ficam guardadas como histórico do clube.</li>
          </ul>
          <p className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm flex items-start gap-2">
            <Lock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              As edições fazem parte do plano Profissional.
              {painel.plano ? ` O plano deste clube é o ${painel.plano}.` : ""}
            </span>
          </p>
        </Bloco>
      </div>
    );
  }

  const contagem = contagemDaVirada(painel.membros);
  const paraConvidar = semConvite(painel.membros);
  const mensagem = proxima
    ? mensagemDoConviteDeEdicao({
        nomeClube,
        nomeEdicao: proxima.nome,
        periodo: periodoDaEdicao(proxima),
        link: linkDoConviteDeEdicao(clubeId),
      })
    : "";
  const outrosNomes = painel.edicoes.filter((e) => e.id !== editando?.id).map((e) => e.nome);

  const copiarMensagem = async () => {
    try {
      await navigator.clipboard.writeText(mensagem);
      toast.success("Mensagem copiada. Cole no grupo do clube.");
    } catch {
      toast.error("Não foi possível copiar a mensagem");
    }
  };

  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      {atual && (
        <Bloco
          titulo={atual.nome}
          descricao="Edição em andamento"
          acao={
            <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => setEditando(atual)}>
              <Pencil className="w-3.5 h-3.5" /> Editar
            </Button>
          }
        >
          <Cabecalho edicao={atual} />
        </Bloco>
      )}

      {!proxima && (
        <Bloco
          titulo="Próxima edição"
          descricao="Crie a próxima edição quando quiser começar um novo período. Nada muda no clube até você iniciá-la."
        >
          <div>
            <Button asChild size="sm" className="gap-1.5">
              <Link to={`/clubes/${clubeId}/edicoes/nova`}>
                <Plus className="w-4 h-4" /> Nova edição
              </Link>
            </Button>
          </div>
        </Bloco>
      )}

      {proxima && (
        <Bloco
          titulo={proxima.nome}
          descricao="Próxima edição, em preparação"
          acao={
            <div className="flex gap-1.5 shrink-0">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditando(proxima)}>
                <Pencil className="w-3.5 h-3.5" /> Editar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 text-destructive hover:text-destructive"
                onClick={() => setConfirmando("cancelar")}
              >
                <Trash2 className="w-3.5 h-3.5" /> Cancelar
              </Button>
            </div>
          }
        >
          <Cabecalho edicao={proxima} />

          <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
            <h4 className="text-sm font-semibold">1. Convide quem continua</h4>
            <p className="text-sm text-muted-foreground">
              Cada membro recebe o convite no app, no celular e por e-mail, e responde se continua. Organizador e
              co-curadores continuam sem precisar de convite.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                className="gap-1.5"
                disabled={!paraConvidar.length || convidar.isPending}
                onClick={() => convidar.mutate({ edicaoId: proxima.id })}
              >
                <Send className="w-3.5 h-3.5" />
                {paraConvidar.length
                  ? `Convidar ${paraConvidar.length === 1 ? "1 membro" : `os ${paraConvidar.length} membros`} sem convite`
                  : "Todos já foram convidados"}
              </Button>
              <Button size="sm" variant="ghost" className="h-8" onClick={copiarMensagem}>
                <Copy className="w-3.5 h-3.5 mr-1" /> Copiar para o grupo
              </Button>
              <EnviarNoWhatsApp texto={mensagem} />
            </div>

            <ul className="flex flex-col divide-y divide-border/60" aria-label="Membros e a próxima edição">
              {painel.membros.map((m) => {
                const situacao = situacaoNaVirada(m);
                return (
                  <li key={m.user_id} className="py-2 flex items-center justify-between gap-3">
                    <Pessoa nome={m.nome} avatar={m.avatar_url} />
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs", TONS[situacao.tom])}>{situacao.texto}</span>
                      {!m.convite && !m.fica && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={convidar.isPending}
                          onClick={() => convidar.mutate({ edicaoId: proxima.id, userIds: [m.user_id] })}
                        >
                          Convidar
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
            <h4 className="text-sm font-semibold">2. Inicie a edição</h4>
            <p className="text-sm text-muted-foreground">{avisoDaVirada(contagem)}</p>
            {painel.pode_iniciar ? (
              <div>
                <Button size="sm" className="gap-1.5" disabled={iniciar.isPending} onClick={() => setConfirmando("iniciar")}>
                  <Play className="w-3.5 h-3.5" /> Iniciar "{proxima.nome}"
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Só o organizador do clube inicia a edição.</p>
            )}
          </div>
        </Bloco>
      )}

      {!proxima && atual && painel.ex_membros.length > 0 && (
        <Bloco
          titulo="Quem não continuou"
          descricao={`Participaram de edições anteriores e não estão em "${atual.nome}". O convite devolve o acesso quando a pessoa aceita.`}
        >
          <ul className="flex flex-col divide-y divide-border/60">
            {painel.ex_membros.map((p) => (
              <li key={p.user_id} className="py-2 flex items-center justify-between gap-3">
                <Pessoa nome={p.nome} avatar={p.avatar_url} />
                {p.convite === "pendente" ? (
                  <span className={cn("rounded-full px-2 py-0.5 text-xs shrink-0", TONS.espera)}>Convidado, ainda não respondeu</span>
                ) : p.convite === "recusado" ? (
                  <span className={cn("rounded-full px-2 py-0.5 text-xs shrink-0", TONS.sai)}>Não quis continuar</span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs gap-1 shrink-0"
                    disabled={convidar.isPending}
                    onClick={() => convidar.mutate({ edicaoId: atual.id, userIds: [p.user_id] })}
                  >
                    <Undo2 className="w-3 h-3" /> Convidar de volta
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Bloco>
      )}

      {anteriores.length > 0 && (
        <Bloco titulo="Edições anteriores" descricao="O histórico do clube. Os membros também veem pela página do clube.">
          <ul className="flex flex-col divide-y divide-border/60">
            {anteriores.map((e) => {
              const detalhes = historico?.anteriores.find((a) => a.id === e.id);
              const expandida = aberta === e.id;
              return (
                <li key={e.id} className="py-3 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm">{e.nome}</p>
                      <p className="text-xs text-muted-foreground">
                        {[periodoDaEdicao(e), resumoDaEdicao(e)].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditando(e)} aria-label={`Editar ${e.nome}`}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8"
                        aria-expanded={expandida}
                        onClick={() => setAberta(expandida ? null : e.id)}
                      >
                        {expandida ? "Fechar" : "Ver livros"}
                      </Button>
                    </div>
                  </div>
                  {expandida && (
                    <ul className="flex flex-col gap-1.5 pl-1">
                      {!detalhes?.livros.length && <li className="text-sm text-muted-foreground">Nenhum livro nesta edição.</li>}
                      {detalhes?.livros.map((l) => (
                        <li key={l.trilha_id} className="flex items-center justify-between gap-3">
                          <span className="text-sm min-w-0 truncate">
                            {l.titulo}
                            {l.autor && <span className="text-muted-foreground"> · {l.autor}</span>}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs shrink-0"
                            disabled={trazer.isPending}
                            onClick={() => trazer.mutate(l.trilha_id)}
                          >
                            Trazer para a edição atual
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </Bloco>
      )}

      <EditarEdicaoDialog clubeId={clubeId} edicao={editando} outrosNomes={outrosNomes} onFechar={() => setEditando(null)} />

      <AlertDialog open={confirmando === "iniciar"} onOpenChange={(aberto) => !aberto && setConfirmando(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Iniciar "{proxima?.nome}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {atual ? `A edição "${atual.nome}" é encerrada e vira histórico. ` : ""}
              {avisoDaVirada(contagem)} A trilha recomeça vazia; encontros futuros e livros com início depois de hoje
              passam para a nova edição. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (proxima) iniciar.mutate(proxima.id);
                setConfirmando(null);
              }}
            >
              Iniciar edição
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmando === "cancelar"} onOpenChange={(aberto) => !aberto && setConfirmando(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar "{proxima?.nome}"?</AlertDialogTitle>
            <AlertDialogDescription>
              A edição em preparação é apagada e os convites enviados deixam de valer. A edição em andamento continua
              como está.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (proxima) cancelar.mutate(proxima.id);
                setConfirmando(null);
              }}
            >
              Cancelar edição
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
