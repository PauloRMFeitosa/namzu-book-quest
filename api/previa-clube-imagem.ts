// Imagem de prévia do clube para o WhatsApp e as redes (docs/pagina-publica.md).
//
// A página da prévia (api/pagina-clube.ts) aponta para cá quando o clube tem
// capa. A imagem é desenhada na hora com a capa e os dados atuais (desenho em
// api/_previaImagem.ts) e sai em JPEG de uns 100 KB: em PNG passaria de 1 MB, e
// o WhatsApp não mostra prévia tão pesada. O endereço leva uma versão que muda
// com a capa, o nome e os membros, então não há arquivo para refazer quando o
// organizador troca a capa. Sem clube ou sem capa, vai para a imagem padrão.

import satori from "satori";
import sharp from "sharp";
import { buscarClube, enderecoPedido, imagemSegura, IMAGEM_PADRAO } from "./pagina-clube.js";
import { ALTURA, ALTURA_DA_FOTO, LARGURA, desenhoDaPrevia } from "./_previaImagem.js";

declare const process: { env: Record<string, string | undefined> };

type Fonte = { name: string; data: ArrayBuffer; weight: 500 | 600 | 800; style: "normal" };
let fontes: Promise<Fonte[]> | null = null;

async function baixar(url: string): Promise<ArrayBuffer> {
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`${url}: ${resposta.status}`);
  return resposta.arrayBuffer();
}

function carregarFontes(origem: string) {
  fontes ??= Promise.all(
    ([
      ["Inter", "inter-500.ttf", 500],
      ["Inter", "inter-800.ttf", 800],
      ["Fraunces", "fraunces-600.ttf", 600],
    ] as const).map(async ([name, arquivo, weight]): Promise<Fonte> => ({ name, data: await baixar(`${origem}/og/${arquivo}`), weight, style: "normal" })),
  ).catch((erro) => {
    fontes = null; // tenta de novo no próximo pedido
    throw erro;
  });
  return fontes;
}

const comoDataUrl = (dados: ArrayBuffer, tipo: string) => `data:${tipo};base64,${Buffer.from(dados).toString("base64")}`;

const padrao = () => Response.redirect(IMAGEM_PADRAO, 302);

export async function GET(pedido: Request): Promise<Response> {
  const url = new URL(pedido.url);
  const endereco = enderecoPedido(url);
  if (!endereco) return padrao();
  try {
    const clube = await buscarClube(
      endereco,
      {
        url: process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL,
        chave: process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY,
      },
      (u, init) => fetch(u, init),
    );
    const capa = imagemSegura(clube?.imagem_capa_url);
    if (!clube || !capa) return padrao();
    // A origem das fontes e do logo é sempre o site principal, mesmo vindo de um subdomínio.
    const origem = "https://namzu.com.br";
    const [foto, logo, listaDeFontes] = await Promise.all([
      // A capa passa pelo sharp antes: aceita JPEG, PNG ou WEBP e já sai no tamanho da foto.
      baixar(capa).then((b) => sharp(Buffer.from(b)).resize(LARGURA, ALTURA_DA_FOTO, { fit: "cover" }).jpeg({ quality: 85 }).toBuffer()),
      baixar(`${origem}/og/logo-namzu.png`),
      carregarFontes(origem),
    ]);
    const desenho = desenhoDaPrevia({
      nome: clube.nome,
      capa: comoDataUrl(foto.buffer.slice(foto.byteOffset, foto.byteOffset + foto.byteLength) as ArrayBuffer, "image/jpeg"),
      logo: comoDataUrl(logo, "image/png"),
      endereco,
      membros: clube.membros ?? null,
    });
    const svg = await satori(desenho as any, { width: LARGURA, height: ALTURA, fonts: listaDeFontes });
    const jpeg = await sharp(Buffer.from(svg)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    return new Response(new Uint8Array(jpeg), {
      headers: {
        "Content-Type": "image/jpeg",
        // O endereço muda quando a capa, o nome ou os membros mudam: pode guardar por bastante tempo.
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
      },
    });
  } catch {
    return padrao();
  }
}
