import { describe, expect, it } from "vitest";
import {
  FONTES,
  LACUNAS,
  PEDIDO_VAZIO,
  alternar,
  descricaoDasFontes,
  descricaoDasLacunas,
  estaAberta,
  estimativaEmMinutos,
  mesmoPedido,
  oQueAFonteTraz,
  progresso,
  resumoDoQuePreencheu,
  situacaoDaExecucao,
  type AndamentoDaExecucao,
} from "./reprocessamento";

const execucao = (parte: Partial<AndamentoDaExecucao> = {}): AndamentoDaExecucao => ({
  status: "em_andamento",
  motivo_pausa: null,
  total: 200,
  pendentes: 150,
  melhoraram: 30,
  sem_mudanca: 18,
  erros: 2,
  ...parte,
});

describe("pedido de reprocessamento", () => {
  it("começa com as três fontes e pulando o que já foi tentado", () => {
    expect(PEDIDO_VAZIO).toEqual({ lacunas: [], faixas: [], fontes: ["google_books", "open_library", "wikipedia"], pularRecentes: true });
  });

  it("liga e desliga mantendo a ordem padrão", () => {
    expect(alternar(["sem_capa"], "sem_genero", LACUNAS)).toEqual(["sem_genero", "sem_capa"]);
    expect(alternar(["google_books", "wikipedia"], "google_books", FONTES)).toEqual(["wikipedia"]);
  });

  it("compara pedidos sem ligar para a ordem das listas", () => {
    const a = { ...PEDIDO_VAZIO, lacunas: ["sem_capa", "sem_genero"] };
    expect(mesmoPedido(a, { ...a, lacunas: ["sem_genero", "sem_capa"] })).toBe(true);
    expect(mesmoPedido(a, { ...a, pularRecentes: false })).toBe(false);
    expect(mesmoPedido(null, a)).toBe(false);
  });

  it("descreve o que cada fonte traz", () => {
    expect(oQueAFonteTraz("wikipedia")).toBe("gênero, sinopse e ano");
    expect(oQueAFonteTraz("google_books")).toBe("gênero, sinopse, capa e páginas");
  });
});

describe("andamento", () => {
  it("calcula as obras feitas e o percentual", () => {
    expect(progresso(execucao())).toEqual({ feitas: 50, percentual: 25 });
    expect(progresso(execucao({ total: 0, melhoraram: 0, sem_mudanca: 0, erros: 0 }))).toEqual({ feitas: 0, percentual: 0 });
  });

  it("separa na fila, em andamento, pausada e esperando a cota", () => {
    expect(situacaoDaExecucao(execucao({ melhoraram: 0, sem_mudanca: 0, erros: 0 }))).toBe("na_fila");
    expect(situacaoDaExecucao(execucao())).toBe("em_andamento");
    expect(situacaoDaExecucao(execucao({ status: "pausada", motivo_pausa: "manual" }))).toBe("pausada");
    expect(situacaoDaExecucao(execucao({ status: "pausada", motivo_pausa: "cota_google" }))).toBe("aguardando_cota");
    expect(situacaoDaExecucao(execucao({ status: "concluida" }))).toBe("concluida");
    expect(estaAberta(execucao({ status: "pausada" }))).toBe(true);
    expect(estaAberta(execucao({ status: "cancelada" }))).toBe(false);
  });

  it("estima o tempo que falta pelo ritmo até aqui", () => {
    const inicio = "2026-12-06T12:00:00Z";
    const dezMinutosDepois = new Date("2026-12-06T12:10:00Z").getTime();
    expect(estimativaEmMinutos(execucao(), inicio, dezMinutosDepois)).toBe(30);
    expect(estimativaEmMinutos(execucao({ melhoraram: 2, sem_mudanca: 0, erros: 0 }), inicio, dezMinutosDepois)).toBeNull();
    expect(estimativaEmMinutos(execucao({ pendentes: 0 }), inicio, dezMinutosDepois)).toBeNull();
  });
});

describe("textos", () => {
  it("descreve as faltas e as fontes na ordem certa", () => {
    expect(descricaoDasLacunas(["sem_capa", "sem_genero"])).toBe("Sem gênero e sem capa");
    expect(descricaoDasLacunas(["sem_sinopse"])).toBe("Sem sinopse");
    expect(descricaoDasLacunas([])).toBe("Reprocessamento");
    expect(descricaoDasFontes(["wikipedia", "google_books"])).toBe("Google Books → Wikipedia");
  });

  it("resume o que entrou e de onde veio", () => {
    expect(resumoDoQuePreencheu({ sinopse: "wikipedia", generos: "google_books" })).toBe("Gênero (Google Books), Sinopse (Wikipedia)");
    expect(resumoDoQuePreencheu({})).toBe("");
    expect(resumoDoQuePreencheu(null)).toBe("");
  });
});
