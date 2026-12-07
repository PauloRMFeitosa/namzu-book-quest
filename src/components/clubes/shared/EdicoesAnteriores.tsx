import { BookOpen, CalendarDays } from "lucide-react";
import { periodoDaEdicao, type EdicaoAnterior } from "@/lib/edicoes";

// Histórico das edições encerradas: os livros lidos e os encontros de cada
// uma. Só leitura. Usado na página do clube e na página do convite de edição.
export const EdicoesAnteriores = ({ edicoes }: { edicoes: EdicaoAnterior[] }) => (
  <ul className="flex flex-col gap-4">
    {edicoes.map((e) => (
      <li key={e.id} className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
        <div>
          <p className="font-display font-semibold">{e.nome}</p>
          <p className="text-xs text-muted-foreground">
            {[periodoDaEdicao(e), `${e.membros} ${e.membros === 1 ? "membro" : "membros"}`, e.participou ? "você participou" : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {e.livros.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" /> Livros
            </p>
            <ul className="flex flex-col gap-1">
              {e.livros.map((l) => (
                <li key={l.trilha_id} className="text-sm">
                  {l.titulo}
                  {l.autor && <span className="text-muted-foreground"> · {l.autor}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {e.encontros.length > 0 && (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
            {e.encontros.length === 1 ? "1 encontro" : `${e.encontros.length} encontros`}
          </p>
        )}
        {!e.livros.length && !e.encontros.length && (
          <p className="text-sm text-muted-foreground">Sem livros nem encontros registrados.</p>
        )}
      </li>
    ))}
  </ul>
);
