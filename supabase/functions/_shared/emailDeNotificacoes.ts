// Montagem do e-mail de notificações e assinatura do link de cancelamento
// (docs/notificacoes-email.md). Sem dependências: roda no Deno (Edge
// Functions) e nos testes do app (src/lib/emailDeNotificacoes.test.ts).

export const SITE = "https://www.namzu.com.br";

export interface LivroDoLembrete {
  leitura_id: string;
  titulo: string;
  autor?: string | null;
  capa_url?: string | null;
  percentual?: number | null;
  dias?: number | null;
}

export interface ItemDoEmail {
  titulo: string;
  mensagem: string | null;
  link_url: string | null;
  tipo?: string | null;
  /** notificacoes.detalhes: lista de livros do lembrete de leitura ou números do resumo semanal. */
  detalhes?: ({ livros?: LivroDoLembrete[] | null; total?: number | null } & Partial<ResumoDaSemana>) | null;
}

export interface ResumoDaSemana {
  paginas: number;
  minutos: number;
  dias: number;
  concluidos: number;
  ofensiva: number;
  variacao: number | null;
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

// Cores da logo: cada grupo de notificação usa uma.
const AZUL = "#1A3B8B";
const COR = {
  azul: { forte: AZUL, fundo: "#E8EEFB" },
  laranja: { forte: "#D97400", fundo: "#FFF3E2" },
  verde: { forte: "#00875F", fundo: "#E2F5EE" },
  roxo: { forte: "#6A1B6E", fundo: "#F3E6F4" },
};

interface Estilo {
  grupo: string;
  icone: string;
  cor: { forte: string; fundo: string };
  acao: string;
}

/** Rótulo, ícone, cor e chamada de cada tipo. Os grupos seguem grupo_de_email_da_notificacao (banco). */
export function estiloDoTipo(tipo: string | null | undefined): Estilo {
  switch (tipo) {
    case "clube_novo_evento":
    case "clube_lembrete_evento":
      return { grupo: "Encontros", icone: "📅", cor: COR.laranja, acao: "Ver encontro" };
    case "clube_votacao_data":
      return { grupo: "Encontros", icone: "🗳️", cor: COR.laranja, acao: "Votar na data" };
    case "clube_aviso":
      return { grupo: "Avisos do clube", icone: "📣", cor: COR.azul, acao: "Ler aviso" };
    case "clube_edicao_convite":
      return { grupo: "Avisos do clube", icone: "🗓️", cor: COR.azul, acao: "Responder ao convite" };
    case "clube_novo_livro_trilha":
      return { grupo: "Leitura do clube", icone: "📖", cor: COR.verde, acao: "Ver a trilha" };
    case "clube_meta_leitura":
      return { grupo: "Leitura do clube", icone: "🎯", cor: COR.verde, acao: "Registrar progresso" };
    case "clube_novo_post":
    case "clube_novo_comentario":
      return { grupo: "Conversas", icone: "💬", cor: COR.roxo, acao: "Ver conversa" };
    case "clube_novo_membro":
      return { grupo: "Novos membros", icone: "👋", cor: COR.roxo, acao: "Ver membros" };
    case "lembrete_leitura":
      return { grupo: "Sua leitura", icone: "📚", cor: COR.azul, acao: "Abrir minhas leituras" };
    case "lembrete_diario":
      return { grupo: "Sua leitura", icone: "📚", cor: COR.azul, acao: "Ler agora" };
    case "streak_risco":
      return { grupo: "Ofensiva", icone: "🔥", cor: COR.laranja, acao: "Registrar leitura" };
    case "resumo_semanal":
      return { grupo: "Resumo da semana", icone: "📊", cor: COR.verde, acao: "Ver minhas leituras" };
    case "conquista":
    case "ranking":
      return { grupo: "Conquistas", icone: "🏆", cor: COR.laranja, acao: "Ver conquistas" };
    default:
      return { grupo: "NAMZU", icone: "🔔", cor: COR.azul, acao: "Ver no NAMZU" };
  }
}

/** Só imagem https vai no e-mail; capa do Google Books sai sem a dobra de página. */
export function capaParaEmail(url: string | null | undefined): string | null {
  if (!url) return null;
  const segura = url.replace(/^http:\/\//, "https://");
  if (!/^https:\/\//.test(segura)) return null;
  return segura.replace(/&edge=curl/g, "");
}

const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** Autor como na capa: "Dostoiévski, Fiódor" vira "Fiódor Dostoiévski". */
const autorLegivel = (a: string) => {
  const partes = a.split(",").map((p) => p.trim());
  return partes.length === 2 && partes[0] && partes[1] ? `${partes[1]} ${partes[0]}` : a;
};

function htmlDoLivro(l: LivroDoLembrete, ultimo: boolean): string {
  const link = escapar(linkDoItem(`/leituras/${l.leitura_id}`));
  const capa = capaParaEmail(l.capa_url);
  const pct = typeof l.percentual === "number" ? Math.max(0, Math.min(100, Math.round(l.percentual))) : null;
  const imagem = capa
    ? `<img src="${escapar(capa)}" width="56" height="84" alt="" style="display:block;width:56px;height:84px;object-fit:cover;border-radius:6px;background:#E6ECF5;border:0">`
    : `<div style="width:56px;height:84px;border-radius:6px;background:#E8EEFB;text-align:center;line-height:84px;font-size:24px">📖</div>`;
  const barra =
    pct === null
      ? `<div style="font-size:13px;color:#8090A8;margin-top:8px">Sem progresso registrado</div>`
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px"><tr>
<td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E6ECF5;border-radius:4px"><tr>${
          pct > 0 ? `<td width="${pct}%" height="6" style="background:${AZUL};border-radius:4px;font-size:0;line-height:0">&nbsp;</td>` : ""
        }<td height="6" style="font-size:0;line-height:0">&nbsp;</td></tr></table></td>
<td width="48" align="right" style="font-size:13px;font-weight:700;color:${AZUL}">${pct}%</td>
</tr></table>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${ultimo ? "" : "border-bottom:1px solid #EEF2F8;"}"><tr>
<td width="64" valign="top" style="padding:14px 0"><a href="${link}">${imagem}</a></td>
<td valign="top" style="padding:14px 0 14px 12px">
<a href="${link}" style="font-size:15px;font-weight:700;color:#0F2747;text-decoration:none">${escapar(l.titulo)}</a>
${l.autor ? `<div style="font-size:12px;color:#8090A8;margin-top:2px">${escapar(autorLegivel(l.autor))}</div>` : ""}
${barra}
${typeof l.dias === "number" ? `<div style="font-size:12px;color:#B4560A;margin-top:6px">Sem registro há ${dias(l.dias)}</div>` : ""}
</td></tr></table>`;
}

/** Lembrete com a lista de livros (precisa de detalhes.livros). */
function htmlDoLembrete(i: ItemDoEmail, sozinho: boolean): string {
  const livros = i.detalhes?.livros ?? [];
  const total = i.detalhes?.total ?? livros.length;
  const lista = livros.map((l, n) => htmlDoLivro(l, n === livros.length - 1)).join("\n");
  const resto = total > livros.length ? `<p style="margin:10px 0 0;font-size:13px;color:#4A5B7A">E mais ${total - livros.length} ${total - livros.length === 1 ? "livro" : "livros"} em Minhas leituras.</p>` : "";
  const cabeca = sozinho
    ? ""
    : `<div style="font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:${AZUL};padding-top:16px">📚 Sua leitura</div>
<div style="font-size:15px;font-weight:700;color:#0F2747;margin-top:3px">${escapar(i.titulo)}</div>`;
  return `<tr><td style="${sozinho ? "" : "border-bottom:1px solid #EEF2F8;"}padding-bottom:${sozinho ? 0 : 12}px">${cabeca}${lista}${resto}</td></tr>`;
}

function htmlDoItem(i: ItemDoEmail, ultimo: boolean): string {
  const e = estiloDoTipo(i.tipo);
  const link = escapar(linkDoItem(i.link_url));
  return `<tr><td style="${ultimo ? "" : "border-bottom:1px solid #EEF2F8;"}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="48" valign="top" style="padding:16px 0"><div style="width:40px;height:40px;border-radius:12px;background:${e.cor.fundo};text-align:center;line-height:40px;font-size:20px">${e.icone}</div></td>
<td valign="top" style="padding:16px 0 16px 12px">
<div style="font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:${e.cor.forte}">${escapar(e.grupo)}</div>
<div style="font-size:15px;font-weight:700;color:#0F2747;margin-top:3px">${escapar(i.titulo)}</div>
${i.mensagem ? `<div style="font-size:14px;line-height:1.5;color:#4A5B7A;margin-top:3px">${escapar(i.mensagem)}</div>` : ""}
${temResumo(i) ? htmlDoResumo(i) : ""}
<a href="${link}" style="display:inline-block;margin-top:8px;font-size:13px;font-weight:700;color:${e.cor.forte};text-decoration:none">${escapar(e.acao)} &rarr;</a>
</td></tr></table>
</td></tr>`;
}

const temResumo = (i: ItemDoEmail) => i.tipo === "resumo_semanal" && typeof i.detalhes?.dias === "number";

/** Números da semana em quadros, abaixo do texto do resumo. */
function htmlDoResumo(i: ItemDoEmail): string {
  const d = i.detalhes!;
  const quadros = [
    { valor: d.paginas ?? 0, rotulo: "páginas" },
    { valor: d.minutos ?? 0, rotulo: "minutos" },
    { valor: d.dias ?? 0, rotulo: (d.dias ?? 0) === 1 ? "dia com leitura" : "dias com leitura" },
    { valor: d.ofensiva ?? 0, rotulo: "🔥 ofensiva" },
  ];
  const celulas = quadros
    .map(
      (q) =>
        `<td width="25%" align="center" style="padding:4px"><div style="background:#E2F5EE;border-radius:12px;padding:12px 4px"><div style="font-size:22px;font-weight:800;color:#0F2747">${q.valor}</div><div style="font-size:11px;color:#4A5B7A;margin-top:2px">${escapar(q.rotulo)}</div></div></td>`,
    )
    .join("");
  const extra = (d.concluidos ?? 0) > 0 ? `<p style="margin:10px 0 0;font-size:13px;color:#00875F;font-weight:600">🎉 ${d.concluidos} ${d.concluidos === 1 ? "livro concluído" : "livros concluídos"} na semana!</p>` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr>${celulas}</tr></table>${extra}`;
}

const temLista = (i: ItemDoEmail) => i.tipo === "lembrete_leitura" && (i.detalhes?.livros?.length ?? 0) > 0;

export function montarEmail(dados: { nome: string | null; itens: ItemDoEmail[]; linkCancelar: string }): EmailMontado {
  const primeiroNome = (dados.nome ?? "").trim().split(/\s+/)[0] ?? "";
  const ola = primeiroNome ? `Olá, ${primeiroNome}!` : "Olá!";
  const configuracoes = `${SITE}/configuracoes`;
  const assunto = assuntoDoEmail(dados.itens);
  const so = dados.itens.length === 1 ? dados.itens[0] : null;
  const lembreteSozinho = so && temLista(so);

  // Abertura: o lembrete sozinho fala dos livros; várias notificações, da contagem.
  const titulo = lembreteSozinho
    ? `${ola} ${(so.detalhes?.total ?? 0) > 1 ? "Seus livros estão esperando" : "Seu livro está esperando"} 📚`
    : so
      ? ola
      : `${ola} Você tem ${dados.itens.length} novidades`;
  const subtitulo = lembreteSozinho
    ? "Faz um tempo que você não registra estas leituras. Conte por onde está ou, se parou de ler, abandone o livro na página da leitura."
    : so
      ? "Tem novidade para você:"
      : "Veja o que aconteceu desde o último e-mail.";

  const corpo = dados.itens
    .map((i, n) => (temLista(i) ? htmlDoLembrete(i, !!lembreteSozinho) : htmlDoItem(i, n === dados.itens.length - 1)))
    .join("\n");

  const botao = lembreteSozinho
    ? { texto: "Abrir minhas leituras", link: `${SITE}/leituras` }
    : so
      ? null
      : { texto: "Ver todas no NAMZU", link: `${SITE}/notificacoes` };

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapar(assunto)}</title></head>
<body style="margin:0;background:#EEF2F8;font-family:Inter,Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F8;padding:20px 10px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:${AZUL};padding:22px 24px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="background:#ffffff;border-radius:14px;padding:6px;line-height:0"><img src="${SITE}/email/logo-namzu-96.png" width="36" height="36" alt="NAMZU" style="display:block;border:0"></td>
<td style="padding-left:12px"><div style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.3px">NAMZU</div><div style="font-size:12px;color:#C9D6F2">Leia. Compartilhe. Evolua.</div></td>
</tr></table>
</td></tr>
<tr><td style="font-size:0;line-height:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td height="5" style="background:#0B4A6F;font-size:0;line-height:0">&nbsp;</td><td height="5" style="background:#F08A00;font-size:0;line-height:0">&nbsp;</td><td height="5" style="background:#6A1B6E;font-size:0;line-height:0">&nbsp;</td><td height="5" style="background:#00936A;font-size:0;line-height:0">&nbsp;</td>
</tr></table></td></tr>
<tr><td style="padding:24px 24px 6px">
<p style="margin:0 0 6px;font-size:20px;font-weight:700;color:#0F2747">${escapar(titulo)}</p>
<p style="margin:0;font-size:14px;line-height:1.55;color:#4A5B7A">${escapar(subtitulo)}</p>
</td></tr>
<tr><td style="padding:4px 24px ${botao ? 4 : 20}px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${corpo}
</table></td></tr>
${
  botao
    ? `<tr><td align="center" style="padding:18px 24px 26px"><a href="${escapar(botao.link)}" style="display:inline-block;background:${AZUL};color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:13px 28px;border-radius:12px">${escapar(botao.texto)}</a></td></tr>`
    : ""
}
<tr><td style="background:#F6F8FC;padding:16px 24px;font-size:12px;line-height:1.55;color:#8090A8;border-top:1px solid #E6ECF5">
Você recebe este e-mail porque as notificações por e-mail estão ligadas na sua conta do NAMZU.<br>
<a href="${escapar(dados.linkCancelar)}" style="color:#5B6E8F">Não quero mais receber</a> · <a href="${configuracoes}" style="color:#5B6E8F">Configurações</a>
</td></tr>
</table>
<p style="margin:14px 0 0;font-size:11px;color:#8090A8">NAMZU · namzu.com.br</p>
</td></tr></table>
</body></html>`;

  const textoDoItem = (i: ItemDoEmail) => {
    if (temLista(i)) {
      const livros = i.detalhes!.livros!;
      return [
        i.titulo,
        ...livros.map(
          (l) =>
            `- ${l.titulo}${typeof l.percentual === "number" ? ` (${Math.round(l.percentual)}%)` : ""}${typeof l.dias === "number" ? `, sem registro há ${dias(l.dias)}` : ""}: ${linkDoItem(`/leituras/${l.leitura_id}`)}`,
        ),
        "",
      ];
    }
    return [i.titulo, ...(i.mensagem ? [i.mensagem] : []), linkDoItem(i.link_url), ""];
  };

  const texto = [
    ola,
    "",
    ...dados.itens.flatMap(textoDoItem),
    "Você recebe este e-mail porque as notificações por e-mail estão ligadas na sua conta do NAMZU.",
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
