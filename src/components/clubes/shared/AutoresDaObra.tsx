import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import type { AutorDaObra } from "@/lib/trilha";

interface Props {
  autores: AutorDaObra[];
  ano?: number | null;
  className?: string;
}

/** Linha "Autor, Autor · ano" de um livro, com cada autor levando à página dele. */
export function AutoresDaObra({ autores, ano, className }: Props) {
  if (autores.length === 0 && !ano) return null;
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      {autores.map((a, i) => (
        <span key={a.id}>
          {i > 0 && ", "}
          <Link
            to={`/autores/${a.id}`}
            onClick={(e) => e.stopPropagation()}
            className="hover:underline hover:text-foreground transition-colors"
          >
            {a.nome}
          </Link>
        </span>
      ))}
      {ano ? <span>{autores.length > 0 ? " · " : ""}{ano}</span> : null}
    </p>
  );
}
