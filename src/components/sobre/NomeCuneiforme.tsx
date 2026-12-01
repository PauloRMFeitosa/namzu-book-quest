import { useState } from "react";
import { cn } from "@/lib/utils";
import { useVisivel } from "@/hooks/useVisivel";
import { PARTES_DO_NOME, SIGNIFICADO } from "@/lib/sobre";

// NAM e ZU em cuneiforme, desenhados em SVG nas cores da marca. As cunhas
// aparecem uma a uma quando o bloco entra na tela, como se fossem marcadas
// na argila; tocar em NAM ou ZU destaca a parte e mostra o sentido.

type Cunha = { x: number; y: number; t: number; tipo: "h" | "v" };

// Horizontal: cabeça triangular à esquerda afinando para a direita (t = comprimento).
const horizontal = ({ x, y, t }: Cunha) => {
  const a = Math.min(18, t * 0.35);
  return `M${x} ${y - 9} L${x} ${y + 9} L${x + a} ${y + 1.2} L${x + t} ${y + 0.6} L${x + t} ${y - 0.6} L${x + a} ${y - 1.2} Z`;
};
// Vertical: cabeça no alto afinando para baixo.
const vertical = ({ x, y, t }: Cunha) =>
  `M${x - 9} ${y} L${x + 9} ${y} L${x + 1.2} ${y + 26} L${x + 0.6} ${y + t} L${x - 0.6} ${y + t} L${x - 1.2} ${y + 26} Z`;

const NAM: Cunha[] = [
  { tipo: "h", x: 20, y: 40, t: 104 },
  { tipo: "h", x: 18, y: 80, t: 30 },
  { tipo: "h", x: 46, y: 80, t: 30 },
  { tipo: "h", x: 74, y: 80, t: 50 },
  { tipo: "h", x: 20, y: 120, t: 84 },
  { tipo: "v", x: 112, y: 30, t: 120 },
  { tipo: "v", x: 132, y: 30, t: 120 },
  { tipo: "v", x: 152, y: 30, t: 120 },
  { tipo: "v", x: 172, y: 30, t: 120 },
];
const ZU: Cunha[] = [
  { tipo: "h", x: 218, y: 36, t: 80 },
  { tipo: "h", x: 220, y: 74, t: 40 },
  { tipo: "h", x: 252, y: 66, t: 40 },
  { tipo: "h", x: 252, y: 96, t: 38 },
  { tipo: "h", x: 218, y: 126, t: 72 },
  { tipo: "v", x: 296, y: 26, t: 128 },
];

const Grupo = ({ cunhas, inicio, visivel, apagado }: { cunhas: Cunha[]; inicio: number; visivel: boolean; apagado: boolean }) => (
  <g className={cn("transition-opacity duration-300", apagado && "opacity-25")}>
    {cunhas.map((c, i) => (
      <path
        key={i}
        d={c.tipo === "h" ? horizontal(c) : vertical(c)}
        fill="currentColor"
        className="cunha"
        style={{ animationDelay: `${(inicio + i) * 110}ms`, animationPlayState: visivel ? "running" : "paused" }}
      />
    ))}
  </g>
);

export const NomeCuneiforme = () => {
  const { ref, visivel } = useVisivel<HTMLDivElement>();
  const [escolhida, setEscolhida] = useState<"nam" | "zu" | null>(null);
  const parte = PARTES_DO_NOME.find((p) => p.id === escolhida);

  return (
    <div ref={ref} className="relative overflow-hidden rounded-3xl bg-primary text-white shadow-elevated">
      <style>{`
        .cunha { opacity: 0; transform-box: fill-box; transform-origin: left top; animation: marcar .45s cubic-bezier(.2,.8,.2,1) forwards; }
        @keyframes marcar { from { opacity: 0; transform: scale(.6) translate(-6px,-6px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .cunha { animation: none; opacity: 1; } }
      `}</style>
      <div className="px-5 pt-6 pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/70">De onde vem o nome</p>
        <svg viewBox="0 0 320 160" className="w-full mt-4 text-white" role="img" aria-label="NAM e ZU em escrita cuneiforme">
          <Grupo cunhas={NAM} inicio={0} visivel={visivel} apagado={escolhida === "zu"} />
          <circle cx="198" cy="82" r="5" fill="#F08A00" className="cunha" style={{ animationDelay: `${NAM.length * 110}ms`, animationPlayState: visivel ? "running" : "paused" }} />
          <Grupo cunhas={ZU} inicio={NAM.length + 1} visivel={visivel} apagado={escolhida === "nam"} />
        </svg>

        <div className="grid grid-cols-2 gap-2 mt-4">
          {PARTES_DO_NOME.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={escolhida === p.id}
              onClick={() => setEscolhida(escolhida === p.id ? null : p.id)}
              className={cn(
                "rounded-2xl px-3 py-3 text-left transition-colors border",
                escolhida === p.id ? "bg-white text-primary border-white" : "bg-white/10 border-white/20 hover:bg-white/15",
              )}
            >
              <span className="block font-display text-xl font-extrabold">{p.sumerio}</span>
              <span className={cn("text-sm", escolhida === p.id ? "text-primary/80" : "text-white/80")}>{p.sentido}</span>
            </button>
          ))}
        </div>
        <p className="text-sm text-white/80 mt-3 min-h-[40px]" aria-live="polite">
          {parte ? parte.detalhe : "Toque em NAM ou em ZU para ver o sentido de cada parte."}
        </p>
        <p className="mt-2 text-base">
          Em sumério, a primeira língua escrita da história: <strong className="text-[#7FE0BD]">NAMZU = {SIGNIFICADO}</strong>.
        </p>
      </div>
      <div className="flex h-2" aria-hidden>
        <span className="flex-1 bg-[#0B4A6F]" />
        <span className="flex-1 bg-[#F08A00]" />
        <span className="flex-1 bg-[#6A1B6E]" />
        <span className="flex-1 bg-[#00936A]" />
      </div>
    </div>
  );
};
