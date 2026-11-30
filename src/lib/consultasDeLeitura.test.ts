import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  CHAVES_DE_LEITURA,
  PADRAO_DAS_CONSULTAS_DE_LEITURA,
  aplicarPadraoDasConsultasDeLeitura,
  invalidarConsultasDeLeitura,
  leituraConhecida,
} from "./consultasDeLeitura";

const novoCliente = () =>
  new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, refetchOnMount: false, refetchOnWindowFocus: false } } });

describe("padrão das consultas de leitura", () => {
  it("vale só para as chaves de leitura", () => {
    const qc = novoCliente();
    aplicarPadraoDasConsultasDeLeitura(qc);
    expect(qc.getQueryDefaults(["livro-detalhe", "x"])).toMatchObject(PADRAO_DAS_CONSULTAS_DE_LEITURA);
    expect(qc.getQueryDefaults(["minhas-leituras-lendo", "u1"])).toMatchObject({ refetchOnMount: true, refetchOnWindowFocus: true });
    expect(qc.getQueryDefaults(["clube-feed", "c1"]).refetchOnMount).toBeUndefined();
  });

  it("não repete chave", () => {
    expect(new Set(CHAVES_DE_LEITURA).size).toBe(CHAVES_DE_LEITURA.length);
  });
});

describe("invalidarConsultasDeLeitura", () => {
  it("marca só as de leitura", () => {
    const qc = novoCliente();
    qc.setQueryData(["livro-detalhe", "a"], { id: "a" });
    qc.setQueryData(["clube-feed", "c"], []);
    invalidarConsultasDeLeitura(qc);
    expect(qc.getQueryState(["livro-detalhe", "a"])?.isInvalidated).toBe(true);
    expect(qc.getQueryState(["clube-feed", "c"])?.isInvalidated).toBe(false);
  });
});

describe("leituraConhecida", () => {
  it("acha a leitura no detalhe ou nas listas guardadas", () => {
    const qc = novoCliente();
    expect(leituraConhecida(qc, "a")).toBe(false);
    qc.setQueryData(["livro-detalhe", "a"], { id: "a" });
    expect(leituraConhecida(qc, "a")).toBe(true);
    qc.setQueryData(["minhas-leituras-lendo", "u1"], [{ usuario_leitura_id: "b" }]);
    expect(leituraConhecida(qc, "b")).toBe(true);
    qc.setQueryData(["minhas-leituras-concluidos", "u1", 8], [{ usuario_leitura_id: "c" }]);
    expect(leituraConhecida(qc, "c")).toBe(true);
    expect(leituraConhecida(qc, "z")).toBe(false);
  });
});
