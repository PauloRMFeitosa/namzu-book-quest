# Notificações por e-mail

As notificações do app (sino) vão também para o e-mail da pessoa. Ela pode desligar em **Configurações > Notificações > Receber também por e-mail** ou pelo link "Não quero mais receber" no fim de cada e-mail.

## Como funciona

1. As notificações continuam sendo criadas na tabela `notificacoes`, como antes.
2. A cada 10 minutos, o pg_cron (job `notificacoes-email`) chama a Edge Function `enviar-notificacoes-email`, com o segredo do agendador guardado no Vault.
3. A função pede ao banco as notificações prontas (`notificacoes_email_pendentes`), junta numa mensagem só o que chegou para cada pessoa e envia pelo Resend.
4. Cada notificação fica marcada em `notificacoes.email_situacao`: `enviado`, `ignorado`, `erro` ou `anterior` (já existia quando o envio começou). Nada vai duas vezes.

## O que vai e o que não vai

- Vai: avisos, lembretes e novos encontros, votação de data, metas de leitura do clube, novo livro na trilha, novo post, comentário no seu post e novo membro (lista em `notificacao_vai_por_email`).
- Não vai: curtidas, conquistas e pedidos de avaliação. Ficam só no app.
- O envio espera 5 minutos: o que a pessoa já leu no app nesse tempo não vai.
- Só notificações das últimas 24 horas; e-mail confirmado; preferência ligada (sem linha em `preferencias_notificacao`, vale ligado).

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

- Migração `notificacoes_email`: tabela `preferencias_notificacao`, colunas `email_situacao` e `email_em`, funções `notificacao_vai_por_email`, `notificacoes_email_pendentes`, `desligar_email_de_notificacoes` e o job.
- `supabase/functions/enviar-notificacoes-email/` e `supabase/functions/cancelar-emails/`.
- `supabase/functions/_shared/emailDeNotificacoes.ts`: texto do e-mail e assinatura do link (testes em `src/lib/emailDeNotificacoes.test.ts`).
- `src/hooks/usePreferenciaEmail.ts` e a opção em `src/pages/Configuracoes.tsx`.
