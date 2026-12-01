# Notificações por e-mail e lembretes

As notificações do app (sino) vão também para o e-mail da pessoa. Em **Configurações > Notificações** ela escolhe:

- **Receber também por e-mail:** chave geral. Desligada, nenhum e-mail vai. O link "Não quero mais receber" no fim de cada e-mail desliga esta chave.
- **Por grupo** (só aparecem com a chave geral ligada): Encontros (novo encontro, lembrete da véspera, votação de data), Avisos do organizador, Leitura do clube (novo livro na trilha, meta do clube terminando), Conversas (posts e comentários no seu post), Novos membros e Lembrete de leitura. Todos começam ligados.
- **Lembrete de leitura:** desligado, diário, semanal (padrão), quinzenal ou mensal.

Sem linha em `preferencias_notificacao`, valem os padrões. No app, todas as notificações continuam aparecendo; as opções por grupo valem só para o e-mail.

## Como funciona

1. As notificações continuam sendo criadas na tabela `notificacoes`, como antes.
2. A cada 10 minutos, o pg_cron (job `notificacoes-email`) chama a Edge Function `enviar-notificacoes-email`, com o segredo do agendador guardado no Vault.
3. A função pede ao banco as notificações prontas (`notificacoes_email_pendentes`), junta numa mensagem só o que chegou para cada pessoa e envia pelo Resend.
4. Cada notificação fica marcada em `notificacoes.email_situacao`: `enviado`, `ignorado`, `erro` ou `anterior` (já existia quando o envio começou). Nada vai duas vezes.

## O que vai e o que não vai

- O grupo de cada tipo está em `grupo_de_email_da_notificacao` (banco) e o rótulo de cada grupo em `src/lib/preferenciasNotificacao.ts`. Tipo novo que deva ir por e-mail entra nos dois.
- Não vão: curtidas, conquistas e pedidos de avaliação (este é repetido de hora em hora). Ficam só no app.
- O envio espera 5 minutos: o que a pessoa já leu no app nesse tempo não vai.
- Só notificações das últimas 24 horas; e-mail confirmado; preferência ligada (sem linha em `preferencias_notificacao`, vale ligado).

## Lembrete de leitura parada

Todo dia às 10h07 de Brasília, o job `lembretes-leitura` roda `processar_lembretes_leitura()`:

- Para cada leitura em andamento, a data do último registro de progresso (sem registro, a do início da leitura).
- Se passou do período escolhido sem registro, e a pessoa não recebeu lembrete no mesmo período, cria uma notificação `lembrete_leitura`, os livros mais parados primeiro. O texto do app cita até 3; `notificacoes.detalhes` guarda até 5 com capa, autor, último percentual e dias sem registro, e o e-mail mostra essa lista. Um livro só leva direto à página da leitura; vários, a Minhas leituras.
- A mensagem lembra que dá para abandonar o livro na página da leitura, para quem parou de vez.
- `preferencias_notificacao.lembrete_leitura_em` guarda o último envio.

## Meta do clube terminando

`processar_avisos_meta_clube()` (todo dia, job `avisos-meta-clube`) avisa quem ainda não atingiu a meta 2 dias antes do fim e, de novo, no último dia (`clube_metas_leitura.aviso_final_enviado_em`). O aviso do último dia só sai se o primeiro foi num dia anterior, para não repetir.

## Cancelar pelo e-mail

O link "Não quero mais receber" abre `/emails/cancelar?u=<id>&t=<assinatura>` (`src/pages/CancelarEmails.tsx`), que chama a Edge Function `cancelar-emails`. A assinatura é um HMAC do id com a chave de serviço: ninguém desliga o e-mail de outra pessoa trocando o id. O e-mail também leva o cabeçalho `List-Unsubscribe` de um clique, que o Gmail e outros mostram ao lado do remetente.

## Configuração (uma vez)

1. Conta no [Resend](https://resend.com). O plano grátis envia 3.000 e-mails por mês e 100 por dia, sobra para o volume atual (cerca de 130 notificações por mês).
2. No Resend, adicionar o domínio `namzu.com.br` e criar os registros DNS que ele pedir no Vercel (o DNS do domínio está lá). Os registros do Resend ficam no subdomínio `send` e em `resend._domainkey`, e não mexem no e-mail do Zoho.
3. Em Supabase > Edge Functions > Secrets: `RESEND_API_KEY` e, se quiser outro remetente, `EMAIL_FROM` (padrão `NAMZU <notificacoes@namzu.com.br>`).

Sem `RESEND_API_KEY`, a função não envia nada e as notificações passam de 24 horas e ficam como `ignorado`.

## Acompanhar

```sql
select email_situacao, count(*) from notificacoes
where created_at > now() - interval '7 days' group by 1;
```

Erros de envio aparecem nos logs da função `enviar-notificacoes-email`.

## Código

- Migração `notificacoes_email`: tabela `preferencias_notificacao`, colunas `email_situacao` e `email_em`, funções `grupo_de_email_da_notificacao`, `quer_email_do_grupo`, `notificacoes_email_pendentes`, `desligar_email_de_notificacoes`, `processar_lembretes_leitura`, a nova `processar_avisos_meta_clube` e os jobs `notificacoes-email` e `lembretes-leitura`.
- `supabase/functions/enviar-notificacoes-email/` e `supabase/functions/cancelar-emails/`.
- Migração `lembrete_leitura_detalhes`: coluna `notificacoes.detalhes`, lembrete com a lista de livros e `notificacoes_email_pendentes` devolvendo os detalhes.
- `supabase/functions/_shared/emailDeNotificacoes.ts`: visual do e-mail (cabeçalho com a logo `public/email/logo-namzu-96.png`, ícone e cor de cada grupo em `estiloDoTipo`, lista de livros do lembrete), e assinatura do link (testes em `src/lib/emailDeNotificacoes.test.ts`).
- `src/lib/preferenciasNotificacao.ts`, `src/hooks/usePreferenciasNotificacao.ts` e `src/components/configuracoes/PreferenciasDeNotificacao.tsx`.
