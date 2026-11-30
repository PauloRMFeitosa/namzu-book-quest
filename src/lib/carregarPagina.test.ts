import { describe, expect, it } from "vitest";
import { esperarModulo } from "./carregarPagina";

describe("esperarModulo", () => {
  it("entrega o módulo carregado", async () => {
    const modulo = { default: () => null };
    await expect(esperarModulo(modulo)).resolves.toBe(modulo);
  });

  it("fica esperando quando o import termina sem módulo (recarga da versão nova)", async () => {
    const resultado = await Promise.race([
      esperarModulo(undefined).then(() => "resolveu"),
      new Promise((r) => setTimeout(() => r("esperando"), 20)),
    ]);
    expect(resultado).toBe("esperando");
  });
});
