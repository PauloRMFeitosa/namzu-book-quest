import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePreferenciasNotificacao } from "@/hooks/usePreferenciasNotificacao";
import { BotaoDeCanal, CabecalhoDeNotificacao, CartaoDeLinhas, Linha, TituloDeSecao } from "@/components/configuracoes/PecasDeNotificacao";
import { FREQUENCIAS_DE_LEMBRETE, explicarLembrete, type FrequenciaLembrete } from "@/lib/preferenciasNotificacao";

// Configurações > Notificações > Livros parados: lembrete dos livros em
// andamento sem registro há um tempo (docs/notificacoes-email.md).

const LivrosParados = () => {
  const { preferencias: p, carregando, alterar } = usePreferenciasNotificacao();

  return (
    <div className="flex flex-col gap-3 pb-6">
      <CabecalhoDeNotificacao titulo="Livros parados" voltarPara="/configuracoes/notificacoes" />

      <CartaoDeLinhas>
        <Linha rotulo="Livros parados" descricao="Lista os livros que você está lendo e não registra há um tempo">
          <BotaoDeCanal
            canal="push"
            rotulo="Livros parados"
            ligado={p.push_lembretes}
            desabilitado={carregando}
            onAlternar={(v) => alterar.mutate({ push_lembretes: v })}
          />
          <BotaoDeCanal
            canal="email"
            rotulo="Livros parados"
            ligado={p.email && p.email_lembretes}
            desabilitado={carregando || !p.email}
            onAlternar={(v) => alterar.mutate({ email_lembretes: v })}
          />
        </Linha>
      </CartaoDeLinhas>

      <TituloDeSecao>Depois de quanto tempo</TituloDeSecao>
      <div className="card-soft p-4 flex flex-col gap-3">
        <ToggleGroup
          type="single"
          value={p.lembrete_leitura}
          onValueChange={(v) => v && alterar.mutate({ lembrete_leitura: v as FrequenciaLembrete })}
          disabled={carregando}
          aria-label="Frequência do lembrete de livros parados"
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
        <p className="text-xs text-muted-foreground">{explicarLembrete(p.lembrete_leitura)}</p>
      </div>
    </div>
  );
};

export default LivrosParados;
