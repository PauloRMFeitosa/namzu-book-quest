import { cn } from "@/lib/utils";
import { useVisivel } from "@/hooks/useVisivel";
import { PASSOS_DA_HISTORIA } from "@/lib/sobre";

// Argila → livro → digital → clube. Cada passo acende quando chega na tela.

const Passo = ({ passo, n, ultimo }: { passo: (typeof PASSOS_DA_HISTORIA)[number]; n: number; ultimo: boolean }) => {
  const { ref, visivel } = useVisivel<HTMLLIElement>();
  return (
    <li ref={ref} className="relative flex gap-4 pb-6 last:pb-0">
      {!ultimo && <span className="absolute left-[17px] top-10 bottom-0 w-0.5 bg-border" aria-hidden />}
      <span
        className={cn(
          "relative z-10 w-9 h-9 shrink-0 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-500",
          visivel ? (ultimo ? "bg-primary text-primary-foreground scale-100" : "bg-secondary text-[#00875F] scale-100") : "bg-muted text-muted-foreground scale-75",
        )}
      >
        {n}
      </span>
      <div className={cn("transition-all duration-500 motion-reduce:transition-none", visivel ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3")}>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{passo.ano}</p>
        <h3 className="font-display font-bold text-lg leading-tight mt-0.5">{passo.titulo}</h3>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{passo.texto}</p>
        <img
          src={passo.imagem}
          alt={passo.alt}
          loading="lazy"
          decoding="async"
          width={720}
          height={480}
          className="mt-3 w-full max-w-sm aspect-[3/2] object-cover rounded-2xl shadow-soft bg-muted"
        />
      </div>
    </li>
  );
};

export const LinhaDoTempo = () => (
  <ol className="mt-5">
    {PASSOS_DA_HISTORIA.map((p, i) => (
      <Passo key={p.titulo} passo={p} n={i + 1} ultimo={i === PASSOS_DA_HISTORIA.length - 1} />
    ))}
  </ol>
);
