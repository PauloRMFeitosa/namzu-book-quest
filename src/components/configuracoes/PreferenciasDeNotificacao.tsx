import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePreferenciasNotificacao } from "@/hooks/usePreferenciasNotificacao";
import {
  FREQUENCIAS_DE_LEMBRETE,
  GRUPOS_DE_EMAIL,
  explicarLembrete,
  type FrequenciaLembrete,
} from "@/lib/preferenciasNotificacao";

// Configurações > Notificações: lembrete de leitura parada e quais
// notificações vão também por e-mail (docs/notificacoes-email.md).

export const PreferenciasDeNotificacao = ({ email }: { email: string | null }) => {
  const { preferencias: p, carregando, alterar } = usePreferenciasNotificacao();
  const bloqueado = carregando;

  return (
    <>
      <div className="card-soft p-4 flex flex-col gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Notificações</p>
          <p className="font-semibold mt-1" id="titulo-lembrete">Lembrete de leitura</p>
          <p className="text-xs text-muted-foreground mt-0.5">{explicarLembrete(p.lembrete_leitura)}</p>
        </div>
        <ToggleGroup
          type="single"
          value={p.lembrete_leitura}
          onValueChange={(v) => v && alterar.mutate({ lembrete_leitura: v as FrequenciaLembrete })}
          disabled={bloqueado}
          aria-labelledby="titulo-lembrete"
          className="flex flex-wrap justify-start gap-2"
        >
          {FREQUENCIAS_DE_LEMBRETE.map((f) => (
            <ToggleGroupItem
              key={f.valor}
              value={f.valor}
              className="rounded-xl border border-border px-3 h-9 text-sm data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:border-primary"
            >
              {f.rotulo}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="card-soft p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground">Notificações</p>
            <p className="font-semibold mt-1">Receber também por e-mail</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {p.email
                ? `Chegam em ${email ?? "seu e-mail"}, juntas numa mensagem só. O que você já viu no app não vai.`
                : "As notificações ficam só no app."}
            </p>
          </div>
          <Switch
            checked={p.email}
            disabled={bloqueado}
            onCheckedChange={(v) => alterar.mutate({ email: v })}
            aria-label="Receber notificações também por e-mail"
          />
        </div>

        {p.email && (
          <ul className="flex flex-col gap-3 border-t border-border pt-4" aria-label="Quais notificações vão por e-mail">
            {GRUPOS_DE_EMAIL.map((g) => (
              <li key={g.chave} className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">{g.rotulo}</p>
                  <p className="text-xs text-muted-foreground">{g.descricao}</p>
                </div>
                <Switch
                  checked={p[g.chave]}
                  disabled={bloqueado}
                  onCheckedChange={(v) => alterar.mutate({ [g.chave]: v })}
                  aria-label={`E-mail de ${g.rotulo.toLowerCase()}`}
                />
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">Curtidas, conquistas e pedidos de avaliação ficam só no app.</p>
      </div>
    </>
  );
};
