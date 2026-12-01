// Envia por e-mail as notificações do app (docs/notificacoes-email.md).
//
// Chamada pelo pg_cron a cada 10 minutos (job notificacoes-email). Pega as
// notificações prontas (função notificacoes_email_pendentes, que já descarta
// as lidas, os tipos sem e-mail e quem desligou), junta numa mensagem só por
// pessoa e envia pelo Resend. Cada notificação fica marcada como enviada ou
// erro, então nada vai duas vezes.
//
// Segredos: RESEND_API_KEY (sem ela, a função não envia nada) e EMAIL_FROM
// (opcional, padrão "NAMZU <notificacoes@namzu.com.br>").

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizarAdminOuCron } from "../_shared/auth.ts";
import { assinarCancelamento, linkDeCancelamento, montarEmail, type LivroDoLembrete } from "../_shared/emailDeNotificacoes.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Pendente = {
  id: string;
  user_id: string;
  email: string;
  nome: string | null;
  tipo: string;
  titulo: string;
  mensagem: string | null;
  link_url: string | null;
  detalhes: { livros?: LivroDoLembrete[] | null; total?: number | null } | null;
};

Deno.serve(async (req) => {
  const aut = await autorizarAdminOuCron(req);
  if (!aut.ok) return json({ erro: aut.erro }, aut.status);

  const chaveResend = Deno.env.get("RESEND_API_KEY");
  if (!chaveResend) return json({ enviados: 0, aviso: "RESEND_API_KEY não configurada" });
  const remetente = Deno.env.get("EMAIL_FROM") ?? "NAMZU <notificacoes@namzu.com.br>";
  const chaveServico = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, chaveServico);

  const { data, error } = await admin.rpc("notificacoes_email_pendentes", { p_limite: 300 });
  if (error) return json({ erro: error.message }, 500);

  const porPessoa = new Map<string, Pendente[]>();
  for (const n of (data ?? []) as Pendente[]) porPessoa.set(n.user_id, [...(porPessoa.get(n.user_id) ?? []), n]);

  let enviados = 0;
  let erros = 0;
  for (const [userId, itens] of porPessoa) {
    const ids = itens.map((i) => i.id);
    try {
      const token = await assinarCancelamento(userId, chaveServico);
      const linkCancelar = linkDeCancelamento(userId, token);
      const umClique = `${Deno.env.get("SUPABASE_URL")}/functions/v1/cancelar-emails?u=${userId}&t=${token}`;
      const email = montarEmail({ nome: itens[0].nome, itens, linkCancelar });
      const resposta = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${chaveResend}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: remetente,
          to: [itens[0].email],
          subject: email.assunto,
          html: email.html,
          text: email.texto,
          headers: {
            "List-Unsubscribe": `<${umClique}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        }),
      });
      if (!resposta.ok) throw new Error(`Resend ${resposta.status}: ${(await resposta.text()).slice(0, 200)}`);
      await admin.from("notificacoes").update({ email_situacao: "enviado", email_em: new Date().toISOString() }).in("id", ids);
      enviados++;
    } catch (e) {
      console.error("[enviar-notificacoes-email]", userId, String((e as Error)?.message ?? e));
      await admin.from("notificacoes").update({ email_situacao: "erro", email_em: new Date().toISOString() }).in("id", ids);
      erros++;
    }
    await esperar(600); // o Resend aceita 2 envios por segundo no plano grátis
  }

  return json({ enviados, erros, pessoas: porPessoa.size });
});
