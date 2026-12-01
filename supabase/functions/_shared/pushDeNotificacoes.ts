// Conteúdo da notificação no celular (Web Push). Sem dependências: roda no
// Deno e nos testes do app (src/lib/pushDeNotificacoes.test.ts). O
// public/push-sw.js mostra o que vem aqui.

export interface ConteudoDoPush {
  titulo: string;
  corpo: string;
  link: string;
  tag: string;
}

/** Título e texto curtos o bastante para a tela de bloqueio; link só do próprio app. */
export function conteudoDoPush(n: { id: string; tipo: string; titulo: string; mensagem: string | null; link_url: string | null }): ConteudoDoPush {
  const corta = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);
  const link = n.link_url && /^\/(?!\/)/.test(n.link_url) ? n.link_url : "/notificacoes";
  return {
    titulo: corta(n.titulo.trim() || "NAMZU", 80),
    corpo: corta((n.mensagem ?? "").trim(), 240),
    link,
    // Lembretes do mesmo tipo substituem o anterior na bandeja do celular.
    tag: ["lembrete_diario", "streak_risco", "lembrete_leitura"].includes(n.tipo) ? n.tipo : n.id,
  };
}
