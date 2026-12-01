import { useNavigate } from "react-router-dom";
import { Mail, Smartphone } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { usePreferenciasNotificacao } from "@/hooks/usePreferenciasNotificacao";
import { CartaoNoCelular } from "@/components/configuracoes/CartaoNoCelular";
import {
  BotaoDeCanal,
  CabecalhoDeNotificacao,
  CartaoDeLinhas,
  Linha,
  TituloDeSecao,
} from "@/components/configuracoes/PecasDeNotificacao";
import {
  PAGINA_LEMBRETE,
  PAGINA_LIVROS_PARADOS,
  SECOES_DE_NOTIFICACAO,
  resumoDoLembrete,
  resumoDosLivrosParados,
} from "@/lib/preferenciasNotificacao";

// Configurações > Notificações: o que chega no celular e por e-mail, por grupo
// (docs/notificacoes-email.md). O sino do app mostra tudo.

const ConfigurarNotificacoes = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { preferencias: p, carregando, alterar, horaHabitual } = usePreferenciasNotificacao();

  const destaque = (pagina?: string) =>
    pagina === PAGINA_LEMBRETE ? resumoDoLembrete(p, horaHabitual) : pagina === PAGINA_LIVROS_PARADOS ? resumoDosLivrosParados(p) : undefined;

  return (
    <div className="flex flex-col gap-3 pb-6">
      <CabecalhoDeNotificacao titulo="Notificações" voltarPara="/configuracoes" />

      <CartaoNoCelular />

      <div className="card-soft p-4 flex items-center justify-between gap-4">
        <div>
          <p className="font-semibold text-sm">Receber por e-mail</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {p.email
              ? `Chegam em ${user?.email ?? "seu e-mail"}, juntas numa mensagem só. O que você já viu no app não vai.`
              : "Nenhum e-mail sai. Os botões de e-mail abaixo ficam desligados."}
          </p>
        </div>
        <Switch
          checked={p.email}
          disabled={carregando}
          onCheckedChange={(v) => alterar.mutate({ email: v })}
          aria-label="Receber notificações por e-mail"
        />
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><Smartphone className="w-3.5 h-3.5" /> no celular</span>
        <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> por e-mail</span>
        <span>O sino do app mostra tudo.</span>
      </div>

      {SECOES_DE_NOTIFICACAO.map((secao) => (
        <section key={secao.titulo} className="flex flex-col gap-2" aria-label={secao.titulo}>
          <TituloDeSecao>{secao.titulo}</TituloDeSecao>
          <CartaoDeLinhas>
            {secao.itens.map((item) => (
              <Linha
                key={item.id}
                rotulo={item.rotulo}
                descricao={item.descricao}
                destaque={destaque(item.pagina)}
                onClick={item.pagina ? () => navigate(item.pagina!) : undefined}
              >
                {item.push && (
                  <BotaoDeCanal
                    canal="push"
                    rotulo={item.rotulo}
                    ligado={p[item.push]}
                    desabilitado={carregando}
                    onAlternar={(v) => alterar.mutate({ [item.push!]: v })}
                  />
                )}
                {item.email && (
                  <BotaoDeCanal
                    canal="email"
                    rotulo={item.rotulo}
                    ligado={p.email && p[item.email]}
                    desabilitado={carregando || !p.email}
                    onAlternar={(v) => alterar.mutate({ [item.email!]: v })}
                  />
                )}
              </Linha>
            ))}
          </CartaoDeLinhas>
        </section>
      ))}

      <p className="text-xs text-muted-foreground px-1">Curtidas e pedidos de avaliação ficam só no app.</p>
    </div>
  );
};

export default ConfigurarNotificacoes;
