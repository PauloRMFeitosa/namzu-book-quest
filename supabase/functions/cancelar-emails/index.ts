// Desliga as notificações por e-mail de uma pessoa a partir do link do
// e-mail (docs/notificacoes-email.md). Não pede login: o link leva o id e uma
// assinatura (HMAC com a chave de serviço) que só o envio sabe gerar.
//
// Atende a página do app /emails/cancelar (POST com { u, t } no corpo) e o
// cancelamento de um clique dos provedores de e-mail (POST com u e t no
// endereço, cabeçalho List-Unsubscribe).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { conferirCancelamento } from "../_shared/emailDeNotificacoes.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  const url = new URL(req.url);
  let u = url.searchParams.get("u") ?? "";
  let t = url.searchParams.get("t") ?? "";
  if (!u || !t) {
    try {
      const corpo = await req.json();
      u = String(corpo?.u ?? "");
      t = String(corpo?.t ?? "");
    } catch {
      // corpo do um clique (List-Unsubscribe=One-Click) não é JSON
    }
  }

  const chave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (!(await conferirCancelamento(u, t, chave))) return json({ erro: "Link inválido" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, chave);
  const { error } = await admin.rpc("desligar_email_de_notificacoes", { p_user_id: u });
  if (error) return json({ erro: "Não foi possível desligar agora" }, 500);
  return json({ ok: true });
});
