import { describe, expect, it } from "vitest";
import { GRUPOS_DE_EMAIL, PREFERENCIAS_PADRAO, comPadroes, explicarLembrete } from "./preferenciasNotificacao";

describe("preferências de notificação", () => {
  it("sem linha, vale tudo ligado e lembrete semanal", () => {
    expect(comPadroes(null)).toEqual(PREFERENCIAS_PADRAO);
    expect(comPadroes(null).lembrete_leitura).toBe("semanal");
  });

  it("o que veio do banco vence o padrão", () => {
    const p = comPadroes({ email_conversas: false, lembrete_leitura: "mensal" });
    expect(p.email_conversas).toBe(false);
    expect(p.email_avisos).toBe(true);
    expect(p.lembrete_leitura).toBe("mensal");
  });

  it("cada grupo da tela existe nas preferências", () => {
    for (const g of GRUPOS_DE_EMAIL) expect(PREFERENCIAS_PADRAO[g.chave]).toBe(true);
  });

  it("explica o lembrete", () => {
    expect(explicarLembrete("quinzenal")).toContain("15 dias");
    expect(explicarLembrete("desligado")).toContain("não recebe");
  });
});
