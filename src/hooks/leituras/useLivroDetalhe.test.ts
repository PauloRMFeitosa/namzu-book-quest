import { describe, expect, it } from "vitest";
import { ultimaAtualizacao, type LeituraFull } from "./useLivroDetalhe";

const sessao = (parte: Partial<LeituraFull>): LeituraFull => ({
  id: "s",
  tipo: "leitura",
  data_inicio: null,
  data_fim: null,
  created_at: "2026-09-10T16:00:00Z",
  paginas_lidas: null,
  registros_progresso: 0,
  ultimo_registro: null,
  percentual_lido: null,
  leitura_pre: null,
  leitura_conteudo: [],
  leitura_citacoes: [],
  leitura_aplicacoes: [],
  leitura_links: [],
  leitura_tags: [],
  ...parte,
});

describe("ultimaAtualizacao", () => {
  it("usa o registro mais novo, mesmo quando ele entrou numa sessão antiga", () => {
    const leituras = [
      sessao({ created_at: "2026-09-12T10:00:00Z", registros_progresso: 1, ultimo_registro: "2026-09-12T11:00:00Z" }),
      sessao({ created_at: "2026-09-15T11:00:00Z", registros_progresso: 2, ultimo_registro: "2026-11-30T10:22:13Z" }),
    ];
    expect(ultimaAtualizacao({ leituras })).toBe("2026-11-30T10:22:13Z");
  });

  it("ignora pré-leitura e sessão sem registro", () => {
    const leituras = [
      sessao({ registros_progresso: 1, ultimo_registro: "2026-09-10T16:01:00Z" }),
      sessao({ tipo: "pre_leitura", created_at: "2026-12-01T00:00:00Z" }),
      sessao({ created_at: "2026-12-02T00:00:00Z" }),
    ];
    expect(ultimaAtualizacao({ leituras })).toBe("2026-09-10T16:01:00Z");
    expect(ultimaAtualizacao({ leituras: [] })).toBeNull();
  });
});
