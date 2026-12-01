import { describe, expect, it } from "vitest";
import {
  assinarCancelamento,
  assuntoDoEmail,
  capaParaEmail,
  estiloDoTipo,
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

describe("lembrete de leitura com a lista de livros", () => {
  const lembreteLivros = {
    tipo: "lembrete_leitura",
    titulo: "Seus livros estão esperando",
    mensagem: "Faz um tempo que você não registra.",
    link_url: "/leituras",
    detalhes: {
      total: 7,
      livros: [
        { leitura_id: "l1", titulo: "Noites brancas", autor: "Dostoiévski, Fiódor", capa_url: "http://books.google.com/x?id=1&edge=curl&img=1", percentual: 30, dias: 181 },
        { leitura_id: "l2", titulo: "Sem capa", autor: null, capa_url: null, percentual: null, dias: 1 },
      ],
    },
  };

  it("mostra capa, autor, percentual e dias de cada livro", () => {
    const email = montarEmail({ nome: "Paullo", itens: [lembreteLivros], linkCancelar: "https://x/c" });
    expect(email.html).toContain("Seus livros estão esperando");
    expect(email.html).toContain("https://books.google.com/x?id=1&amp;img=1");
    expect(email.html).toContain("Fiódor Dostoiévski");
    expect(email.html).toContain("30%");
    expect(email.html).toContain("Sem registro há 181 dias");
    expect(email.html).toContain("Sem registro há 1 dia<");
    expect(email.html).toContain("Sem progresso registrado");
    expect(email.html).toContain("https://www.namzu.com.br/leituras/l1");
    expect(email.html).toContain("E mais 5 livros");
    expect(email.texto).toContain("- Noites brancas (30%), sem registro há 181 dias: https://www.namzu.com.br/leituras/l1");
  });

  it("sem detalhes (notificação antiga), cai no item comum", () => {
    const email = montarEmail({ nome: null, itens: [{ ...lembreteLivros, detalhes: null }], linkCancelar: "https://x/c" });
    expect(email.html).toContain("Faz um tempo que você não registra.");
    expect(email.html).not.toContain("Sem registro há");
  });

  it("junto com outras notificações, entra como um bloco do e-mail", () => {
    const email = montarEmail({ nome: null, itens: [{ ...aviso, tipo: "clube_aviso" }, lembreteLivros], linkCancelar: "https://x/c" });
    expect(email.assunto).toBe("2 novidades no NAMZU");
    expect(email.html).toContain("Avisos do clube");
    expect(email.html).toContain("Noites brancas");
  });
});

describe("resumo da semana", () => {
  it("mostra os números em quadros", () => {
    const email = montarEmail({
      nome: "Ana",
      itens: [{ tipo: "resumo_semanal", titulo: "Seu resumo da semana", mensagem: "Você leu em 3 dias.", link_url: "/leituras",
        detalhes: { paginas: 137, minutos: 55, dias: 3, concluidos: 1, ofensiva: 4, variacao: 30 } }],
      linkCancelar: "https://x/c",
    });
    expect(email.html).toContain("Resumo da semana");
    expect(email.html).toContain(">137<");
    expect(email.html).toContain("1 livro concluído");
  });
});

describe("estilo e capa", () => {
  it("cada grupo tem rótulo e chamada", () => {
    expect(estiloDoTipo("clube_lembrete_evento").grupo).toBe("Encontros");
    expect(estiloDoTipo("clube_meta_leitura").acao).toBe("Registrar progresso");
    expect(estiloDoTipo("desconhecido").grupo).toBe("NAMZU");
    expect(estiloDoTipo("conquista").grupo).toBe("Conquistas");
    expect(estiloDoTipo("streak_risco").grupo).toBe("Ofensiva");
  });

  it("só aceita capa https", () => {
    expect(capaParaEmail("javascript:alert(1)")).toBeNull();
    expect(capaParaEmail("/capas/x.jpg")).toBeNull();
    expect(capaParaEmail("http://a.com/x.jpg")).toBe("https://a.com/x.jpg");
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
