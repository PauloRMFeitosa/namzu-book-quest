import { describe, expect, it } from "vitest";
import { chaveParaBytes, estadoDoAmbiente, type Ambiente } from "./notificacoesNoCelular";

const android: Ambiente = {
  userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/120",
  instalado: false,
  temServiceWorker: true,
  temPush: true,
  temNotificacao: true,
  permissao: "default",
};

describe("notificações no celular", () => {
  it("Android com Chrome pode ligar", () => {
    expect(estadoDoAmbiente(android)).toBe("desligado");
  });

  it("iPhone fora da Tela de Início pede para instalar", () => {
    const iphone = { ...android, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari", temPush: false };
    expect(estadoDoAmbiente(iphone)).toBe("instalar_no_iphone");
    expect(estadoDoAmbiente({ ...iphone, instalado: true, temPush: true })).toBe("desligado");
  });

  it("sem suporte ou bloqueado", () => {
    expect(estadoDoAmbiente({ ...android, temPush: false })).toBe("sem_suporte");
    expect(estadoDoAmbiente({ ...android, permissao: "denied" })).toBe("bloqueado");
  });

  it("converte a chave pública", () => {
    const bytes = chaveParaBytes("BJ_V-VAvetiGe0OuoaDrRAtg4MzAvIM3S1t8bF66IFUFN_zfjTmTLg0yTur66-Yx5FscWzuS13mrQcYZJzyG3nU");
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(4);
  });
});
