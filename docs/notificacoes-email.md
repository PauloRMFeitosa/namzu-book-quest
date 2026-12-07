# Notificações no celular, por e-mail e lembretes

As notificações do app (sino) vão também para o e-mail da pessoa. Em **Configurações > Notificações** ela escolhe:

- **Receber também por e-mail:** chave geral. Desligada, nenhum e-mail vai. O link "Não quero mais receber" no fim de cada e-mail desliga esta chave.
- **Por grupo** (só aparecem com a chave geral ligada): Encontros (novo encontro, lembrete da véspera, votação de data), Avisos do organizador (aviso e convite para a próxima edição do clube), Leitura do clube (novo livro na trilha, meta do clube terminando), Conversas (posts e comentários no seu post), Novos membros e Lembrete de leitura. Todos começam ligados.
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

## No celular (Web Push)

- Em **Configurações > Notificações**, "Ligar neste aparelho" pede a permissão do navegador e inscreve o aparelho (`src/lib/notificacoesNoCelular.ts`). A inscrição fica em `push_subscriptions` (funções `registrar_push_inscricao` e `remover_push_inscricao`). "Enviar um teste" chama `testar_notificacao_no_celular`.
- O service worker é `public/push-sw.js`, no escopo `/push/`: recebe o push mesmo sem controlar as páginas (o `/sw.js` continua sendo o kill-switch).
- Android: Chrome direto. iPhone: só com o NAMZU na Tela de Início (iOS 16.4 ou mais novo); a tela explica como.
- A cada minuto, o job `notificacoes-push` chama a Edge Function `enviar-notificacoes-push`, que pega `notificacoes_push_pendentes` (lida, com mais de 1 hora, grupo desligado ou sem aparelho viram `ignorado`) e envia. `notificacoes.push_situacao` guarda o resultado. Aparelho recusado (404/410) sai da lista.
- Chaves VAPID: a própria função gerou o par na primeira execução e guardou no Vault (`push_vapid_publica`, `push_vapid_privada`, função `guardar_chaves_push`, que nunca troca um par existente). O app lê só a pública (`chave_publica_push`). Trocar as chaves invalida todos os aparelhos inscritos.
- O que vai para o celular por grupo: `quer_push_do_grupo`. Padrões: tudo ligado no celular; no e-mail, conquistas e lembrete para ler começam desligados.

## Lembrete para ler (diário)

A cada 15 minutos, `processar_lembretes_diarios()` (job `lembretes-diarios`):

- Vai para quem tem livro em andamento, o dia marcado (`lembrete_dias`), algum canal ligado (celular com aparelho inscrito ou e-mail) e ainda não bateu a meta do dia (`meta_tipo`: qualquer registro, minutos ou páginas). Um por dia, numa janela de 2 horas a partir do horário.
- **Inteligente** (padrão): o horário é a hora em que a pessoa mais registrou leitura nos últimos 60 dias (`hora_habitual_de_leitura`, com pelo menos 3 registros); sem histórico, vale `lembrete_horario` (padrão 20h).
- A mensagem (`mensagem_do_lembrete_diario`) é a primeira destas que não repete o assunto do dia anterior: ofensiva de 2 dias ou mais; livro a até 50 páginas do fim; meta do clube terminando em até 3 dias; uma citação guardada; meta do dia começada; frase de incentivo (muda a cada dia).
- Notificação `lembrete_diario`, com `detalhes.motivo`.

## Ofensiva em perigo e resumo da semana

- `processar_ofensiva_em_perigo()` (job `ofensiva-em-perigo`, 21h30 de Brasília): quem leu ontem, ainda não leu hoje e tem aparelho inscrito recebe `streak_risco`. Não sai se o lembrete do dia já falou da ofensiva. Só no celular.
- `processar_resumo_semanal()` (job `resumo-semanal`, segunda 9h07): páginas, minutos, dias com leitura, livros concluídos e ofensiva da semana anterior, com a comparação de páginas. Notificação `resumo_semanal` com os números em `detalhes`; só por e-mail, que mostra os números em quadros.
- A ofensiva daqui conta os dias pelo horário de Brasília (`ofensiva_de_leitura`).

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

- Migração `notificacoes_celular_e_lembretes`: colunas novas de `preferencias_notificacao` e de `notificacoes`, `quer_push_do_grupo`, chaves e inscrições, lembrete diário, ofensiva, resumo e os jobs `lembretes-diarios`, `ofensiva-em-perigo`, `resumo-semanal` e `notificacoes-push` (os jobs antigos da meta diária saíram).
- `supabase/functions/enviar-notificacoes-push/` e `supabase/functions/_shared/pushDeNotificacoes.ts` (testes em `src/lib/pushDeNotificacoes.test.ts`).
- Telas: `src/pages/configuracoes/ConfigurarNotificacoes.tsx`, `LembreteParaLer.tsx` e `LivrosParados.tsx`, com as peças em `src/components/configuracoes/`.

- Migração `notificacoes_email`: tabela `preferencias_notificacao`, colunas `email_situacao` e `email_em`, funções `grupo_de_email_da_notificacao`, `quer_email_do_grupo`, `notificacoes_email_pendentes`, `desligar_email_de_notificacoes`, `processar_lembretes_leitura`, a nova `processar_avisos_meta_clube` e os jobs `notificacoes-email` e `lembretes-leitura`.
- `supabase/functions/enviar-notificacoes-email/` e `supabase/functions/cancelar-emails/`.
- Migração `lembrete_leitura_detalhes`: coluna `notificacoes.detalhes`, lembrete com a lista de livros e `notificacoes_email_pendentes` devolvendo os detalhes.
- `supabase/functions/_shared/emailDeNotificacoes.ts`: visual do e-mail (cabeçalho com a logo `public/email/logo-namzu-96.png`, ícone e cor de cada grupo em `estiloDoTipo`, lista de livros do lembrete), e assinatura do link (testes em `src/lib/emailDeNotificacoes.test.ts`).
- `src/lib/preferenciasNotificacao.ts`, `src/hooks/usePreferenciasNotificacao.ts` e `src/components/configuracoes/PreferenciasDeNotificacao.tsx`.
