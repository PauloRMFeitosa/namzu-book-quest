// Desenho da imagem de prévia do clube (1200x630), a mesma que o WhatsApp e as
// redes mostram quando alguém cola o link da página pública. A foto do clube
// ocupa o alto e a faixa de baixo leva o nome do clube e a marca do NAMZU.
// Ver docs/pagina-publica.md.
//
// O arquivo começa com "_" para o Vercel não publicá-lo como função; quem
// desenha é api/previa-clube-imagem.ts. Aqui fica só a montagem, sem
// dependência, para dar para testar.

export const LARGURA = 1200;
export const ALTURA = 630;
const ALTURA_DA_FAIXA = 170;
const BORDA = 6;

const AZUL = "#1A3B8B";
const TINTA = "#0F2747";
const CINZA = "#4A5B7A";
const MENTA = "#D1F2E5";

export interface DadosDaImagem {
  nome: string;
  capa: string;
  logo: string;
  endereco: string;
  membros?: number | null;
}

type Estilo = Record<string, string | number>;
export interface Elemento {
  type: string;
  props: { style?: Estilo; src?: string; width?: number; height?: number; children?: (Elemento | string)[] | Elemento | string };
}

const el = (type: string, style: Estilo, children?: Elemento["props"]["children"], extra: Partial<Elemento["props"]> = {}): Elemento => ({
  type,
  props: { style, children, ...extra },
});

const umaLinha: Estilo = { overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" };

/** A partir de quantos membros o número aparece na imagem. Clube pequeno mostra só o link. */
export const MEMBROS_PARA_MOSTRAR = 10;

/** Linha de baixo do nome: o link da página pública e, a partir de 10 membros, quantos são. */
export function linhaDeInformacao(dados: Pick<DadosDaImagem, "membros" | "endereco">): string {
  const link = `${dados.endereco}.namzu.com.br`;
  const membros = dados.membros ?? 0;
  return membros >= MEMBROS_PARA_MOSTRAR ? `${membros} membros · ${link}` : link;
}

/** Nome comprido diminui para caber numa linha. */
export const tamanhoDoNome = (nome: string) => (nome.length > 34 ? 36 : nome.length > 24 ? 42 : 50);

/** Altura da foto: o que sobra acima da faixa e da borda (454). */
export const ALTURA_DA_FOTO = ALTURA - ALTURA_DA_FAIXA - BORDA;

export function desenhoDaPrevia(dados: DadosDaImagem): Elemento {
  const alturaDaFoto = ALTURA_DA_FOTO;
  return el("div", { display: "flex", flexDirection: "column", width: LARGURA, height: ALTURA, backgroundColor: "#ffffff" }, [
    el("img", { width: LARGURA, height: alturaDaFoto, objectFit: "cover" }, undefined, { src: dados.capa, width: LARGURA, height: alturaDaFoto }),
    el("div", { display: "flex", width: LARGURA, height: BORDA, backgroundColor: MENTA }),
    el("div", { display: "flex", alignItems: "center", width: LARGURA, height: ALTURA_DA_FAIXA, padding: "0 48px" }, [
      el("img", { width: 96, height: 96 }, undefined, { src: dados.logo, width: 96, height: 96 }),
      el("div", { display: "flex", flexDirection: "column", marginLeft: 28, width: 640 }, [
        el("div", { ...umaLinha, width: 640, fontFamily: "Fraunces", fontWeight: 600, fontSize: tamanhoDoNome(dados.nome), color: TINTA, lineHeight: 1.1 }, dados.nome),
        el("div", { ...umaLinha, width: 640, fontFamily: "Inter", fontWeight: 500, fontSize: 22, color: CINZA, marginTop: 8 }, linhaDeInformacao(dados)),
      ]),
      el("div", { display: "flex", flexDirection: "column", alignItems: "flex-end", width: 290, marginLeft: 24 }, [
        el("div", { fontFamily: "Inter", fontWeight: 800, fontSize: 34, color: AZUL, letterSpacing: -0.5 }, "NAMZU"),
        el("div", { fontFamily: "Fraunces", fontWeight: 600, fontSize: 21, color: AZUL, marginTop: 6 }, "Leia. Compartilhe. Evolua."),
      ]),
    ]),
  ]);
}
