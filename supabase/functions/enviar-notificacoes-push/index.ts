// Envia para o celular (Web Push) as notificações do app
// (docs/notificacoes-email.md, seção "No celular").
//
// Chamada pelo pg_cron a cada minuto (job notificacoes-push). Pega as
// notificações prontas (função notificacoes_push_pendentes, que já descarta
// as lidas, as antigas, os grupos desligados e quem não tem aparelho), envia
// para cada aparelho da pessoa e marca a notificação como enviada ou erro.
// Aparelho que o navegador deu como inválido (404/410) sai da lista.
//
// As chaves VAPID ficam no Vault. Na primeira execução sem chave, a função
// gera o par e guarda (guardar_chaves_push); ninguém precisa copiar chave.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { autorizarAdminOuCron } from "../_shared/auth.ts";
import { conteudoDoPush } from "../_shared/pushDeNotificacoes.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

type Aparelho = { endpoint: string; p256dh: string; auth: string };
type Pendente = {
  id: string;
  user_id: string;
  tipo: string;
  titulo: string;
  mensagem: string | null;
  link_url: string | null;
  aparelhos: Aparelho[] | null;
};

// deno-lint-ignore no-explicit-any
async function chaves(admin: any): Promise<{ publica: string; privada: string } | null> {
  const { data } = await admin.rpc("chaves_push");
  const linha = Array.isArray(data) ? data[0] : data;
  if (linha?.publica && linha?.privada) return linha;

  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publica = base64url(new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey)));
  const privada = (await crypto.subtle.exportKey("jwk", par.privateKey)).d!;
  await admin.rpc("guardar_chaves_push", { p_publica: publica, p_privada: privada });
  const { data: depois } = await admin.rpc("chaves_push");
  const nova = Array.isArray(depois) ? depois[0] : depois;
  return nova?.publica && nova?.privada ? nova : null;
}

Deno.serve(async (req) => {
  const aut = await autorizarAdminOuCron(req);
  if (!aut.ok) return json({ erro: aut.erro }, aut.status);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const par = await chaves(admin);
  if (!par) return json({ erro: "sem chaves" }, 500);
  webpush.setVapidDetails("mailto:notificacoes@namzu.com.br", par.publica, par.privada);

  const { data, error } = await admin.rpc("notificacoes_push_pendentes", { p_limite: 200 });
  if (error) return json({ erro: error.message }, 500);

  let enviados = 0;
  let erros = 0;
  for (const n of (data ?? []) as Pendente[]) {
    const corpo = JSON.stringify(conteudoDoPush(n));
    let algum = false;
    for (const a of n.aparelhos ?? []) {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, corpo, {
          TTL: 4 * 60 * 60,
          urgency: "normal",
        });
        algum = true;
      } catch (e) {
        const status = (e as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await admin.from("push_subscriptions").delete().eq("endpoint", a.endpoint);
        } else {
          console.error("[enviar-notificacoes-push]", n.id, status, String((e as Error)?.message ?? e).slice(0, 200));
        }
      }
    }
    await admin
      .from("notificacoes")
      .update({ push_situacao: algum ? "enviado" : "erro", push_em: new Date().toISOString() })
      .eq("id", n.id);
    if (algum) enviados++;
    else erros++;
  }

  return json({ enviados, erros });
});
