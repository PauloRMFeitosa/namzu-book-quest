import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePreferenciasNotificacao } from "@/hooks/usePreferenciasNotificacao";
import {
  BotaoDeCanal,
  CabecalhoDeNotificacao,
  CartaoDeLinhas,
  Linha,
  TituloDeSecao,
} from "@/components/configuracoes/PecasDeNotificacao";
import { DIAS_DA_SEMANA, explicarMeta, horaCurta, type TipoDeMeta } from "@/lib/preferenciasNotificacao";
import { cn } from "@/lib/utils";

// Configurações > Notificações > Lembrete para ler: canais, lembrete
// inteligente, horário, meta do dia e dias (docs/notificacoes-email.md).

const META_PADRAO: Record<Exclude<TipoDeMeta, "registro">, number> = { minutos: 15, paginas: 10 };

const EXEMPLOS = [
  "🔥 12 dias seguidos! Não deixe a ofensiva acabar hoje: alguns minutos do seu livro já contam.",
  "📖 Faltam só 38 páginas para terminar o seu livro. Hoje é o dia?",
  "🎯 A meta do seu clube termina amanhã. Você está em 61% e a meta é 75%.",
  "✨ Uma frase que você guardou, para puxar você de volta para o livro.",
  "📚 Pequenos hábitos, grandes histórias. Que tal alguns minutos de leitura agora?",
];

const classeDoBotao =
  "rounded-xl border border-border px-3 h-9 text-sm data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:border-primary";

const LembreteParaLer = () => {
  const { preferencias: p, carregando, alterar, horaHabitual } = usePreferenciasNotificacao();
  const [valor, setValor] = useState(String(p.meta_valor ?? ""));
  useEffect(() => setValor(String(p.meta_valor ?? "")), [p.meta_valor]);

  const desligado = !p.lembrete_diario_push && !p.lembrete_diario_email;
  const horarioAutomatico = p.lembrete_inteligente && horaHabitual !== null;

  const salvarValor = () => {
    const n = Math.round(Number(valor));
    if (p.meta_tipo === "registro" || !Number.isFinite(n) || n < 1 || n > 1000 || n === p.meta_valor) {
      setValor(String(p.meta_valor ?? ""));
      return;
    }
    alterar.mutate({ meta_valor: n });
  };

  const alternarDia = (dia: number) => {
    const dias = p.lembrete_dias.includes(dia) ? p.lembrete_dias.filter((d) => d !== dia) : [...p.lembrete_dias, dia].sort();
    alterar.mutate({ lembrete_dias: dias });
  };

  return (
    <div className="flex flex-col gap-3 pb-6">
      <CabecalhoDeNotificacao titulo="Lembrete para ler" voltarPara="/configuracoes/notificacoes" />

      <CartaoDeLinhas>
        <Linha rotulo="Lembrete para ler" descricao={desligado ? "Desligado" : "Um por dia, só se você ainda não leu"}>
          <BotaoDeCanal
            canal="push"
            rotulo="Lembrete para ler"
            ligado={p.lembrete_diario_push}
            desabilitado={carregando}
            onAlternar={(v) => alterar.mutate({ lembrete_diario_push: v })}
          />
          <BotaoDeCanal
            canal="email"
            rotulo="Lembrete para ler"
            ligado={p.email && p.lembrete_diario_email}
            desabilitado={carregando || !p.email}
            onAlternar={(v) => alterar.mutate({ lembrete_diario_email: v })}
          />
        </Linha>
        <Linha
          rotulo="Lembretes inteligentes"
          descricao={
            !p.lembrete_inteligente
              ? "Desligado: o lembrete chega no horário abaixo, com a mensagem que mais combina com a sua leitura."
              : horaHabitual !== null
              ? `Chega perto das ${horaHabitual}h, quando você costuma registrar leitura, e a mensagem muda conforme a sua leitura.`
              : "Chega no horário em que você costuma ler. Enquanto o NAMZU aprende seu horário, vale o horário abaixo."
          }
        >
          <Switch
            checked={p.lembrete_inteligente}
            disabled={carregando}
            onCheckedChange={(v) => alterar.mutate({ lembrete_inteligente: v })}
            aria-label="Lembretes inteligentes"
          />
        </Linha>
        <Linha rotulo="Horário do lembrete" descricao={horarioAutomatico ? `Automático: perto das ${horaHabitual}h` : undefined}>
          <Input
            type="time"
            value={horaCurta(p.lembrete_horario)}
            disabled={carregando || horarioAutomatico}
            onChange={(e) => e.target.value && alterar.mutate({ lembrete_horario: e.target.value })}
            className="w-32 rounded-xl"
            aria-label="Horário do lembrete"
          />
        </Linha>
      </CartaoDeLinhas>

      <TituloDeSecao>Meta do dia</TituloDeSecao>
      <div className="card-soft p-4 flex flex-col gap-3">
        <ToggleGroup
          type="single"
          value={p.meta_tipo}
          disabled={carregando}
          onValueChange={(v) => {
            if (!v) return;
            const tipo = v as TipoDeMeta;
            alterar.mutate(tipo === "registro" ? { meta_tipo: tipo } : { meta_tipo: tipo, meta_valor: p.meta_valor ?? META_PADRAO[tipo] });
          }}
          className="flex flex-wrap justify-start gap-2"
          aria-label="Tipo de meta do dia"
        >
          <ToggleGroupItem value="registro" className={classeDoBotao}>Registrar algo</ToggleGroupItem>
          <ToggleGroupItem value="minutos" className={classeDoBotao}>Minutos</ToggleGroupItem>
          <ToggleGroupItem value="paginas" className={classeDoBotao}>Páginas</ToggleGroupItem>
        </ToggleGroup>
        {p.meta_tipo !== "registro" && (
          <div className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              onBlur={salvarValor}
              className="w-24 rounded-xl"
              aria-label={p.meta_tipo === "minutos" ? "Minutos por dia" : "Páginas por dia"}
            />
            <span className="text-sm text-muted-foreground">{p.meta_tipo === "minutos" ? "minutos por dia" : "páginas por dia"}</span>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{explicarMeta(p.meta_tipo, p.meta_valor)}</p>
      </div>

      <TituloDeSecao>Dias</TituloDeSecao>
      <div className="card-soft p-4 flex justify-between gap-1" role="group" aria-label="Dias do lembrete">
        {DIAS_DA_SEMANA.map((d) => {
          const ligado = p.lembrete_dias.includes(d.valor);
          return (
            <button
              key={d.valor}
              type="button"
              role="checkbox"
              aria-checked={ligado}
              aria-label={d.nome}
              disabled={carregando}
              onClick={() => alternarDia(d.valor)}
              className={cn(
                "w-10 h-10 rounded-full text-sm font-semibold border-2 transition-colors",
                ligado ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground",
              )}
            >
              {d.curto}
            </button>
          );
        })}
      </div>

      <TituloDeSecao>Exemplos do que chega</TituloDeSecao>
      <div className="card-soft p-4 flex flex-col gap-2">
        {EXEMPLOS.map((e) => (
          <p key={e} className="text-sm text-muted-foreground">{e}</p>
        ))}
        <p className="text-xs text-muted-foreground mt-1">
          A mensagem muda conforme o momento da sua leitura e não repete o mesmo assunto em dias seguidos.
        </p>
      </div>
    </div>
  );
};

export default LembreteParaLer;
