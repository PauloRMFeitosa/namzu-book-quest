// enviar-capa-livro — recebe a foto da capa enviada pelo leitor, confere com a
// IA se é mesmo a capa daquele livro e, se for, guarda no bucket `Livros` e
// grava em `obras.capa_padrao_url` (docs/capa-do-livro.md).
//
// A capa do leitor é provisória (`capa_origem = 'leitor'`): o reprocessamento
// do catálogo troca pela capa de uma fonte quando encontrar. A do admin fica.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autenticarUsuario, usuarioEhAdmin } from "../_shared/auth.ts";
import { chamarIA, ErroIA, lerConfiguracaoIA } from "../_shared/ia.ts";
import {
  caminhoDaCapaDoLivro,
  caminhoNoBucket,
  CAPA_LIVRO_BUCKET,
  CAPA_LIVRO_BYTES_MAXIMOS,
  CAPA_LIVRO_ENVIOS_POR_DIA,
  ESQUEMA_DA_CONFERENCIA,
  pedidoDaConferencia,
  podeEnviarCapa,
  problemaDoArquivo,
  SISTEMA_DA_CONFERENCIA,
  vereditoDaConferencia,
} from "../_shared/capaDoLivro.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

function lerBase64(texto: string): Uint8Array | null {
  try {
    const bin = atob(texto);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    const auth = await autenticarUsuario(req);
    if (!auth.ok) return json({ error: auth.erro }, auth.status);
    const usuarioId = auth.usuario.id;

    const corpo = await req.json().catch(() => null);
    const obraId = typeof corpo?.obra_id === "string" ? corpo.obra_id : "";
    const imagem = typeof corpo?.imagem_base64 === "string" ? corpo.imagem_base64 : "";
    if (!/^[0-9a-f-]{36}$/i.test(obraId) || !imagem) return json({ error: "Informe o livro e a imagem." }, 400);
    // Base64 ocupa 4/3 do arquivo: recusa antes de decodificar o que não cabe.
    if (imagem.length > CAPA_LIVRO_BYTES_MAXIMOS * 1.4) return json({ ok: false, motivo: "A imagem ficou grande demais. Tente de novo pelo app." });

    const { data: obra, error: erroObra } = await db
      .from("obras")
      .select("id, titulo_original, capa_padrao_url, capa_origem, capa_enviada_por, edicoes(capa_url), obra_autores(ordem, autores(nome_completo))")
      .eq("id", obraId)
      .maybeSingle();
    if (erroObra) throw new Error(erroObra.message);
    if (!obra) return json({ error: "Livro não encontrado." }, 404);

    const ehAdmin = await usuarioEhAdmin(usuarioId);
    // deno-lint-ignore no-explicit-any
    const o = obra as any;
    const paraRegra = {
      capa_padrao_url: o.capa_padrao_url,
      capa_origem: o.capa_origem,
      capa_enviada_por: o.capa_enviada_por,
      capas_das_edicoes: (o.edicoes ?? []).map((e: { capa_url: string | null }) => e.capa_url),
    };
    if (!podeEnviarCapa(paraRegra, usuarioId, ehAdmin)) {
      return json({ error: "Este livro já tem capa. Só a equipe do NAMZU pode trocar." }, 403);
    }

    if (!ehAdmin) {
      const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count } = await db
        .from("capa_envios")
        .select("id", { count: "exact", head: true })
        .eq("user_id", usuarioId)
        .gte("created_at", desde);
      if ((count ?? 0) >= CAPA_LIVRO_ENVIOS_POR_DIA) {
        return json({ ok: false, motivo: "Você chegou ao limite de envios de capa por hoje. Tente de novo amanhã." });
      }
    }

    const registrar = (aceita: boolean, motivo: string | null) =>
      db.from("capa_envios").insert({ user_id: usuarioId, obra_id: obraId, aceita, motivo });

    const bytes = lerBase64(imagem);
    const problema = bytes ? problemaDoArquivo(bytes) : "Não foi possível ler a imagem.";
    if (!bytes || problema) {
      await registrar(false, problema);
      return json({ ok: false, motivo: problema });
    }

    const autores = [...(o.obra_autores ?? [])]
      .sort((a: { ordem: number | null }, b: { ordem: number | null }) => (a.ordem ?? 99) - (b.ordem ?? 99))
      .map((a: { autores: { nome_completo: string } | null }) => a.autores?.nome_completo)
      .filter((n: string | undefined): n is string => !!n);

    const resposta = await chamarIA(lerConfiguracaoIA(), {
      nivel: "rapido",
      system: SISTEMA_DA_CONFERENCIA,
      user: pedidoDaConferencia(o.titulo_original, autores),
      imagem: { mime: "image/jpeg", base64: imagem },
      json_schema: ESQUEMA_DA_CONFERENCIA,
    });
    const veredito = vereditoDaConferencia(resposta);
    if (!veredito.aceita) {
      await registrar(false, veredito.motivo);
      return json({ ok: false, motivo: veredito.motivo });
    }

    const caminho = caminhoDaCapaDoLivro(obraId, crypto.randomUUID());
    const { error: erroEnvio } = await db.storage.from(CAPA_LIVRO_BUCKET).upload(caminho, bytes, {
      contentType: "image/jpeg",
      cacheControl: "31536000",
      upsert: false,
    });
    if (erroEnvio) throw new Error(`Falha ao guardar a capa: ${erroEnvio.message}`);
    const capaUrl = db.storage.from(CAPA_LIVRO_BUCKET).getPublicUrl(caminho).data.publicUrl;

    const { error: erroGravar } = await db
      .from("obras")
      .update({
        capa_padrao_url: capaUrl,
        capa_origem: ehAdmin ? null : "leitor",
        capa_enviada_por: usuarioId,
        capa_enviada_em: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", obraId);
    if (erroGravar) {
      await db.storage.from(CAPA_LIVRO_BUCKET).remove([caminho]);
      throw new Error(erroGravar.message);
    }

    // A foto anterior, quando era nossa, deixa de ser usada.
    const antiga = caminhoNoBucket(o.capa_padrao_url);
    if (antiga) await db.storage.from(CAPA_LIVRO_BUCKET).remove([antiga]);

    await registrar(true, null);
    return json({ ok: true, capa_url: capaUrl, provisoria: !ehAdmin });
  } catch (e) {
    if (e instanceof ErroIA) {
      // A IA fora do ar não é culpa da foto: a pessoa tenta de novo depois.
      return json({ ok: false, motivo: "Não foi possível conferir a foto agora. Tente de novo em instantes.", codigo: e.codigo });
    }
    console.error("[enviar-capa-livro]", e);
    return json({ error: "Não foi possível salvar a capa. Tente de novo." }, 500);
  }
});
