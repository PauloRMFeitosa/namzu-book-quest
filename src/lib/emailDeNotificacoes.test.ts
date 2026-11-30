import { describe, expect, it } from "vitest";
import {
  assinarCancelamento,
  assuntoDoEmail,
  conferirCancelamento,
  linkDeCancelamento,
  linkDoItem,
  montarEmail,
} from "../../supabase/functions/_shared/emailDeNotificacoes";

// E-mail de notificações (supabase/functions/_shared/emailDeNotificacoes.ts).

const aviso = { titulo: "Segunda teremos um novo encontro", mensagem: 'Aviso do clube "Clube do Paullo"', link_url: "/clubes/abc?avisos=1" };
const lembrete = { titulo: "Lembrete de encontro", mensagem: "É amanhã, às 10:30.", link_url: "/clubes/abc?tab=eventos" };
const ID = "2b8a632f-faa6-4c59-8272-a867e1e7d5bc";

describe("montarEmail", () => {
  it("uma notificação usa o título como assunto", () => {
    expect(assuntoDoEmail([aviso])).toBe("Segunda teremos um novo encontro");
  });

  it("várias viram uma mensagem só, com a contagem no assunto", () => {
    const email = montarEmail({ nome: "Paullo Moura", itens: [aviso, lembrete], linkCancelar: "https://x/c" });
    expect(email.assunto).toBe("2 novidades no NAMZU");
    expect(email.html).toContain("Olá, Paullo!");
    expect(email.html).toContain("https://www.namzu.com.br/clubes/abc?tab=eventos");
    expect(email.texto).toContain("Lembrete de encontro");
    expect(email.texto).toContain("Não quero mais receber: https://x/c");
  });

  it("escapa o que vem das notificações", () => {
    const email = montarEmail({ nome: null, itens: [{ titulo: "<script>x</script>", mensagem: null, link_url: null }], linkCancelar: "https://x/c" });
    expect(email.html).not.toContain("<script>x");
    expect(email.html).toContain("Olá!");
  });

  it("link de fora do app vai para a lista de notificações", () => {
    expect(linkDoItem("https://golpe.exemplo")).toBe("https://www.namzu.com.br/notificacoes");
    expect(linkDoItem("//golpe.exemplo")).toBe("https://www.namzu.com.br/notificacoes");
    expect(linkDoItem(null)).toBe("https://www.namzu.com.br/notificacoes");
  });
});

describe("link de cancelamento", () => {
  it("confere a assinatura certa e recusa a de outra pessoa", async () => {
    const token = await assinarCancelamento(ID, "segredo");
    expect(await conferirCancelamento(ID, token, "segredo")).toBe(true);
    expect(await conferirCancelamento("11111111-1111-4111-8111-111111111111", token, "segredo")).toBe(false);
    expect(await conferirCancelamento(ID, token, "outro-segredo")).toBe(false);
    expect(await conferirCancelamento(ID, "", "segredo")).toBe(false);
  });

  it("aponta para a página do app", async () => {
    expect(linkDeCancelamento(ID, "abc")).toBe(`https://www.namzu.com.br/emails/cancelar?u=${ID}&t=abc`);
  });
});
