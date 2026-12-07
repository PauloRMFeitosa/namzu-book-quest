import { describe, expect, it } from "vitest";
import {
  EDICAO_VAZIA,
  avisoDaVirada,
  contagemDaVirada,
  edicaoParaFormulario,
  mensagemDoConviteDeEdicao,
  montarEdicao,
  mostrarEdicaoAoMembro,
  periodoDaEdicao,
  planoTemEdicoes,
  resumoDaEdicao,
  semConvite,
  situacaoNaVirada,
  sugestoesDeNome,
  validarEdicao,
  type MembroNaVirada,
} from "@/lib/edicoes";

const membro = (parte: Partial<MembroNaVirada>): MembroNaVirada => ({
  user_id: "u",
  nome: "Ana",
  avatar_url: null,
  papel: "membro",
  convite: null,
  fica: false,
  motivo: null,
  ...parte,
});

describe("validarEdicao", () => {
  it("exige nome", () => {
    expect(validarEdicao(EDICAO_VAZIA)).toBe("Dê um nome à edição.");
    expect(validarEdicao({ ...EDICAO_VAZIA, nome: "   " })).toBe("Dê um nome à edição.");
  });

  it("limita o tamanho do nome", () => {
    expect(validarEdicao({ ...EDICAO_VAZIA, nome: "a".repeat(61) })).toMatch(/60 letras/);
    expect(validarEdicao({ ...EDICAO_VAZIA, nome: "a".repeat(60) })).toBeNull();
  });

  it("recusa nome repetido no clube, sem diferenciar maiúsculas", () => {
    expect(validarEdicao({ ...EDICAO_VAZIA, nome: "ano de 2026" }, ["Ano de 2026"])).toMatch(/já tem uma edição/);
  });

  it("aceita edição sem datas e com só uma delas", () => {
    expect(validarEdicao({ nome: "Edição de lançamento", inicio: "", fim: "" })).toBeNull();
    expect(validarEdicao({ nome: "2027", inicio: "2027-01-01", fim: "" })).toBeNull();
  });

  it("recusa fim antes do início e data inválida", () => {
    expect(validarEdicao({ nome: "2027", inicio: "2027-06-01", fim: "2027-01-01" })).toMatch(/antes do início/);
    expect(validarEdicao({ nome: "2027", inicio: "amanhã", fim: "" })).toMatch(/início não é válida/);
  });
});

describe("montarEdicao e edicaoParaFormulario", () => {
  it("limpa o nome e troca data vazia por null", () => {
    expect(montarEdicao({ nome: "  Ano de 2027 ", inicio: "2027-01-01", fim: "" })).toEqual({
      p_nome: "Ano de 2027",
      p_data_inicio: "2027-01-01",
      p_data_fim: null,
    });
  });

  it("preenche o formulário a partir da edição", () => {
    expect(edicaoParaFormulario({ nome: "2026", data_inicio: null, data_fim: "2026-12-31" })).toEqual({
      nome: "2026",
      inicio: "",
      fim: "2026-12-31",
    });
  });
});

describe("sugestoesDeNome", () => {
  it("usa o ano do início quando já foi escolhido", () => {
    expect(sugestoesDeNome("2028-03-01")[0]).toBe("Edição 2028");
  });

  it("no fim do ano sugere o ano seguinte", () => {
    expect(sugestoesDeNome("", new Date(2026, 11, 7))[0]).toBe("Edição 2027");
    expect(sugestoesDeNome("", new Date(2026, 3, 7))[0]).toBe("Edição 2026");
  });
});

describe("periodoDaEdicao e resumoDaEdicao", () => {
  it("monta o período conforme as datas que existem", () => {
    expect(periodoDaEdicao({ data_inicio: "2027-01-01", data_fim: "2027-12-31" })).toBe("01/01/2027 a 31/12/2027");
    expect(periodoDaEdicao({ data_inicio: "2027-01-01", data_fim: null })).toBe("a partir de 01/01/2027");
    expect(periodoDaEdicao({ data_inicio: null, data_fim: "2027-12-31" })).toBe("até 31/12/2027");
    expect(periodoDaEdicao({ data_inicio: null, data_fim: null })).toBe("");
  });

  it("não conta membros na edição em preparação", () => {
    expect(resumoDaEdicao({ membros: 12, livros: 1, encontros: 0, status: "encerrada" })).toBe("12 membros · 1 livro · 0 encontros");
    expect(resumoDaEdicao({ membros: 0, livros: 2, encontros: 1, status: "preparacao" })).toBe("2 livros · 1 encontro");
  });
});

describe("virada de edição", () => {
  const membros = [
    membro({ user_id: "1", fica: true, motivo: "organizador" }),
    membro({ user_id: "2", fica: true, motivo: "aceitou", convite: "aceito" }),
    membro({ user_id: "3", convite: "pendente" }),
    membro({ user_id: "4", convite: "recusado" }),
    membro({ user_id: "5" }),
    membro({ user_id: "6", fica: true, motivo: "entrou_agora" }),
  ];

  it("conta quem fica e por que os outros saem", () => {
    expect(contagemDaVirada(membros)).toEqual({ ficam: 3, saem: 3, semResposta: 1, semConvite: 1, recusaram: 1 });
  });

  it("avisa quantos saem e que podem voltar", () => {
    const aviso = avisoDaVirada(contagemDaVirada(membros));
    expect(aviso).toContain("3 pessoas continuam no clube e 3 saem");
    expect(aviso).toContain("1 não respondeu ao convite");
    expect(aviso).toContain("ainda pode aceitar o convite depois");
  });

  it("quando ninguém sai, diz isso", () => {
    expect(avisoDaVirada(contagemDaVirada(membros.filter((m) => m.fica)))).toBe("3 pessoas continuam no clube. Ninguém sai.");
  });

  it("descreve a situação de cada membro", () => {
    expect(situacaoNaVirada(membros[1])).toEqual({ texto: "Aceitou o convite", tom: "fica" });
    expect(situacaoNaVirada(membros[2]).tom).toBe("espera");
    expect(situacaoNaVirada(membros[3])).toEqual({ texto: "Não vai continuar", tom: "sai" });
    expect(situacaoNaVirada(membros[4])).toEqual({ texto: "Sem convite", tom: "sai" });
  });

  it("lista só quem ainda pode ser convidado", () => {
    expect(semConvite(membros).map((m) => m.user_id)).toEqual(["5"]);
  });
});

describe("planoTemEdicoes", () => {
  it("libera sem plano e com o recurso; barra plano sem o recurso", () => {
    expect(planoTemEdicoes(undefined)).toBe(true);
    expect(planoTemEdicoes(["trilha", "edicoes"])).toBe(true);
    expect(planoTemEdicoes(["trilha", "encontros"])).toBe(false);
  });
});

describe("mostrarEdicaoAoMembro", () => {
  const atual = { id: "e", nome: "Primeira edição", data_inicio: "2026-01-01", data_fim: null };

  it("esconde enquanto o clube só tem a primeira edição, sem fim nem convite", () => {
    expect(mostrarEdicaoAoMembro({ total: 1, atual, convite: null })).toBe(false);
    expect(mostrarEdicaoAoMembro(null)).toBe(false);
  });

  it("mostra quando há mais de uma edição, data de fim ou convite", () => {
    expect(mostrarEdicaoAoMembro({ total: 2, atual, convite: null })).toBe(true);
    expect(mostrarEdicaoAoMembro({ total: 1, atual: { ...atual, data_fim: "2026-12-31" }, convite: null })).toBe(true);
  });
});

describe("mensagemDoConviteDeEdicao", () => {
  it("leva o nome da edição, o período e o link", () => {
    const texto = mensagemDoConviteDeEdicao({
      nomeClube: "Clube dos Clássicos",
      nomeEdicao: "Ano de 2027",
      periodo: "01/01/2027 a 31/12/2027",
      link: "https://namzu.com.br/x",
    });
    expect(texto).toContain('edição "Ano de 2027" (01/01/2027 a 31/12/2027)');
    expect(texto.endsWith("https://namzu.com.br/x")).toBe(true);
  });
});
