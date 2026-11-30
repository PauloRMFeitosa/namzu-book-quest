// Montagem do e-mail de notificações e assinatura do link de cancelamento
// (docs/notificacoes-email.md). Sem dependências: roda no Deno (Edge
// Functions) e nos testes do app (src/lib/emailDeNotificacoes.test.ts).

export const SITE = "https://www.namzu.com.br";

export interface ItemDoEmail {
  titulo: string;
  mensagem: string | null;
  link_url: string | null;
}

export interface EmailMontado {
  assunto: string;
  html: string;
  texto: string;
}

const escapar = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Link da notificação no site. Só aceita caminho do próprio app; o resto vai para a lista de notificações. */
export function linkDoItem(link: string | null | undefined): string {
  return link && /^\/(?!\/)/.test(link) ? `${SITE}${link}` : `${SITE}/notificacoes`;
}

/** Assunto: o título quando é uma só; a contagem quando são várias. */
export function assuntoDoEmail(itens: ItemDoEmail[]): string {
  if (itens.length === 1) return itens[0].titulo.trim().slice(0, 120) || "Novidade no NAMZU";
  return `${itens.length} novidades no NAMZU`;
}

export function montarEmail(dados: { nome: string | null; itens: ItemDoEmail[]; linkCancelar: string }): EmailMontado {
  const primeiroNome = (dados.nome ?? "").trim().split(/\s+/)[0] ?? "";
  const saudacao = primeiroNome ? `Olá, ${primeiroNome}!` : "Olá!";
  const configuracoes = `${SITE}/configuracoes`;
  const assunto = assuntoDoEmail(dados.itens);

  const blocos = dados.itens
    .map((i) => {
      const link = linkDoItem(i.link_url);
      return `<tr><td style="padding:16px 0;border-bottom:1px solid #E6ECF5">
<p style="margin:0 0 4px;font-size:16px;font-weight:600;color:#0F2747">${escapar(i.titulo)}</p>
${i.mensagem ? `<p style="margin:0 0 10px;font-size:14px;line-height:1.5;color:#4A5B7A">${escapar(i.mensagem)}</p>` : ""}
<a href="${escapar(link)}" style="font-size:14px;font-weight:600;color:#1A3B8B;text-decoration:none">Ver no NAMZU &rarr;</a>
</td></tr>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(assunto)}</title></head>
<body style="margin:0;background:#F4F7FB;font-family:Inter,Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F7FB;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:28px">
<tr><td style="padding-bottom:8px"><span style="font-size:22px;font-weight:800;color:#1A3B8B;letter-spacing:-0.5px">NAMZU</span></td></tr>
<tr><td style="padding-bottom:4px"><p style="margin:0;font-size:16px;color:#0F2747">${escapar(saudacao)}</p></td></tr>
<tr><td><p style="margin:0;font-size:14px;color:#4A5B7A">${dados.itens.length === 1 ? "Tem novidade para você:" : "Tem novidades para você:"}</p></td></tr>
${blocos}
<tr><td style="padding-top:20px;font-size:12px;line-height:1.5;color:#8090A8">
Você recebe este e-mail porque tem conta no NAMZU e as notificações por e-mail estão ligadas.
<a href="${escapar(dados.linkCancelar)}" style="color:#8090A8">Não quero mais receber</a> ·
<a href="${configuracoes}" style="color:#8090A8">Configurações</a>
</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#8090A8">Leia. Compartilhe. Evolua.</p>
</td></tr></table>
</body></html>`;

  const texto = [
    saudacao,
    "",
    ...dados.itens.flatMap((i) => [i.titulo, ...(i.mensagem ? [i.mensagem] : []), linkDoItem(i.link_url), ""]),
    "Você recebe este e-mail porque tem conta no NAMZU e as notificações por e-mail estão ligadas.",
    `Não quero mais receber: ${dados.linkCancelar}`,
    `Configurações: ${configuracoes}`,
  ].join("\n");

  return { assunto, html, texto };
}

// ── Link de cancelamento ──────────────────────────────────────────────────
// O link leva o id da pessoa e uma assinatura HMAC. Assim quem recebe o
// e-mail desliga com um clique, sem entrar no app, e ninguém consegue
// desligar o e-mail de outra pessoa trocando o id.

const base64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function assinarCancelamento(userId: string, chave: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const assinatura = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`cancelar-emails:${userId}`));
  return base64url(assinatura).slice(0, 32);
}

export async function conferirCancelamento(userId: string, token: string, chave: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !token) return false;
  const esperado = await assinarCancelamento(userId, chave);
  if (esperado.length !== token.length) return false;
  let diferenca = 0;
  for (let i = 0; i < esperado.length; i++) diferenca |= esperado.charCodeAt(i) ^ token.charCodeAt(i);
  return diferenca === 0;
}

/** Página do app que desliga os e-mails (src/pages/CancelarEmails.tsx). */
export const linkDeCancelamento = (userId: string, token: string) =>
  `${SITE}/emails/cancelar?u=${encodeURIComponent(userId)}&t=${encodeURIComponent(token)}`;
