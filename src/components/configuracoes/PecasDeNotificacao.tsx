import { type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, Mail, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

// Peças das telas de notificação (src/pages/configuracoes/).

export const CabecalhoDeNotificacao = ({ titulo, voltarPara }: { titulo: string; voltarPara: string }) => {
  const navigate = useNavigate();
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => navigate(voltarPara)}
        className="p-2 -ml-2 rounded-xl text-muted-foreground hover:bg-muted/60"
        aria-label="Voltar"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
      <h1 className="font-display text-xl font-semibold">{titulo}</h1>
    </div>
  );
};

export const TituloDeSecao = ({ children }: { children: ReactNode }) => (
  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mt-2 px-1">{children}</p>
);

export const CartaoDeLinhas = ({ children }: { children: ReactNode }) => (
  <div className="card-soft divide-y divide-border overflow-hidden">{children}</div>
);

/** Botão de canal (celular ou e-mail), aceso quando ligado. */
export const BotaoDeCanal = ({
  canal,
  ligado,
  desabilitado,
  rotulo,
  onAlternar,
}: {
  canal: "push" | "email";
  ligado: boolean;
  desabilitado?: boolean;
  rotulo: string;
  onAlternar: (v: boolean) => void;
}) => {
  const Icone = canal === "push" ? Smartphone : Mail;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={`${rotulo} ${canal === "push" ? "no celular" : "por e-mail"}`}
      disabled={desabilitado}
      onClick={() => onAlternar(!ligado)}
      className={cn(
        "w-10 h-10 shrink-0 rounded-xl border-2 flex items-center justify-center transition-colors disabled:opacity-40",
        ligado ? "bg-primary/15 border-primary text-primary" : "bg-background border-border text-muted-foreground",
      )}
    >
      <Icone className="w-[18px] h-[18px]" />
    </button>
  );
};

export const Linha = ({
  rotulo,
  descricao,
  destaque,
  children,
  onClick,
}: {
  rotulo: string;
  descricao?: string;
  destaque?: string;
  children?: ReactNode;
  onClick?: () => void;
}) => {
  const conteudo = (
    <>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm">{rotulo}</p>
        {descricao && <p className="text-xs text-muted-foreground mt-0.5">{descricao}</p>}
        {destaque && <p className="text-xs font-semibold text-primary mt-0.5">{destaque}</p>}
      </div>
      {children}
      {onClick && <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/40 transition-colors">
      {conteudo}
    </button>
  ) : (
    <div className="flex items-center gap-3 p-4">{conteudo}</div>
  );
};
