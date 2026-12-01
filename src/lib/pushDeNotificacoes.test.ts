import { describe, expect, it } from "vitest";
import { conteudoDoPush } from "../../supabase/functions/_shared/pushDeNotificacoes";

describe("conteúdo da notificação no celular", () => {
  const base = { id: "n1", tipo: "clube_aviso", titulo: "Aviso", mensagem: "Texto", link_url: "/clubes/1" };

  it("leva título, texto e link do app", () => {
    expect(conteudoDoPush(base)).toEqual({ titulo: "Aviso", corpo: "Texto", link: "/clubes/1", tag: "n1" });
  });

  it("link de fora vai para a lista de notificações", () => {
    expect(conteudoDoPush({ ...base, link_url: "https://golpe.exemplo" }).link).toBe("/notificacoes");
    expect(conteudoDoPush({ ...base, link_url: "//golpe.exemplo" }).link).toBe("/notificacoes");
  });

  it("lembretes substituem o anterior e texto longo é cortado", () => {
    const c = conteudoDoPush({ ...base, tipo: "lembrete_diario", mensagem: "x".repeat(400) });
    expect(c.tag).toBe("lembrete_diario");
    expect(c.corpo.length).toBe(240);
    expect(c.corpo.endsWith("…")).toBe(true);
  });
});
