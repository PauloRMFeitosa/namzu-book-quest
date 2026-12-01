import { describe, expect, it } from "vitest";
import {
  PREFERENCIAS_PADRAO,
  SECOES_DE_NOTIFICACAO,
  comPadroes,
  explicarLembrete,
  explicarMeta,
  resumoDoLembrete,
  resumoDosLivrosParados,
} from "./preferenciasNotificacao";

describe("preferências de notificação", () => {
  it("sem linha, valem os padrões do banco", () => {
    const p = comPadroes(null);
    expect(p).toEqual(PREFERENCIAS_PADRAO);
    expect(p.lembrete_leitura).toBe("semanal");
    expect(p.email_conquistas).toBe(false);
    expect(p.lembrete_diario_email).toBe(false);
    expect(p.lembrete_diario_push).toBe(true);
  });

  it("o que veio do banco vence o padrão; null não apaga o padrão", () => {
    const p = comPadroes({ email_conversas: false, lembrete_leitura: "mensal", lembrete_horario: null as unknown as string });
    expect(p.email_conversas).toBe(false);
    expect(p.email_avisos).toBe(true);
    expect(p.lembrete_leitura).toBe("mensal");
    expect(p.lembrete_horario).toBe("20:00");
  });

  it("cada botão da tela aponta para uma preferência liga/desliga", () => {
    for (const s of SECOES_DE_NOTIFICACAO)
      for (const i of s.itens) {
        if (i.push) expect(typeof PREFERENCIAS_PADRAO[i.push]).toBe("boolean");
        if (i.email) expect(typeof PREFERENCIAS_PADRAO[i.email]).toBe("boolean");
        expect(i.push || i.email || i.pagina).toBeTruthy();
      }
  });

  it("explica o lembrete de livros parados", () => {
    expect(explicarLembrete("quinzenal")).toContain("15 dias");
    expect(explicarLembrete("desligado")).toContain("não recebe");
  });

  it("resume o lembrete para ler", () => {
    expect(resumoDoLembrete(PREFERENCIAS_PADRAO, 21)).toBe("Inteligente · perto das 21h");
    expect(resumoDoLembrete(PREFERENCIAS_PADRAO, null)).toContain("até aprender seu horário");
    expect(resumoDoLembrete({ ...PREFERENCIAS_PADRAO, lembrete_inteligente: false, lembrete_horario: "07:30:00" }, 21)).toBe("Às 07:30");
    expect(resumoDoLembrete({ ...PREFERENCIAS_PADRAO, lembrete_dias: [1, 2, 3, 4, 5] }, 21)).toContain("5 dias por semana");
    expect(resumoDoLembrete({ ...PREFERENCIAS_PADRAO, lembrete_diario_push: false }, 21)).toBe("Desligado");
  });

  it("resume os livros parados", () => {
    expect(resumoDosLivrosParados(PREFERENCIAS_PADRAO)).toBe("Semanal");
    expect(resumoDosLivrosParados({ ...PREFERENCIAS_PADRAO, push_lembretes: false, email_lembretes: false })).toBe("Desligado");
  });

  it("explica a meta do dia", () => {
    expect(explicarMeta("registro", null)).toContain("já registrou");
    expect(explicarMeta("minutos", 15)).toContain("15 minutos");
    expect(explicarMeta("paginas", 1)).toContain("1 página");
  });
});
