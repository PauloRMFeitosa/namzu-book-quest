// Edge function: importar-acervo
// Aumenta o acervo com os livros mais lidos em português, usando a cota do
// Google Books que o app não gastou no dia. Chamada pelo pg_cron de madrugada
// (job importacao-acervo) ou por um admin. Regras em docs/importacao-acervo.md.
//
// Ações (campo `acao` do corpo):
//   - "processar" (padrão): consulta a fila e grava os livros completos.
//     Com { "simular": true }, mostra o que entraria sem gravar livros; com
//     { "carga_id": "..." }, processa só aquela carga.
//   - "previa" (só admin): o que uma carga por editora/autor/gênero traria.
//   - "preparar" (só admin): cria a carga e põe os livros na fila, com prioridade.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizarAdminOuCron } from "../_shared/auth.ts";
import { persistGenresForObra } from "../_shared/generos.ts";
import {
  anoDaObra,
  avaliarVolume,
  type Candidato,
  capaDaPrevia,
  capaDoOpenLibrary,
  candidatosDoOpenLibrary,
  chaveDoTitulo,
  type ConfigImportacao,
  diaDaCota,
  type FiltrosDeCarga,
  lerConfig,
  normalizarNome,
  orcamentoDaExecucao,
  type Reserva,
  reservaDaEdicaoOpenLibrary,
  slugDaObra,
  urlDaCarga,
  urlMaisLidosOpenLibrary,
  validarFiltros,
} from "../_shared/importacaoAcervo.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** Para antes do limite de tempo da Edge Function. */
const TEMPO_MAXIMO_MS = 110_000;
/** Páginas do Open Library lidas por execução para abastecer a fila. */
const PAGINAS_POR_EXECUCAO = 3;
/** Uma carga do Admin lê até 10 páginas de 100 obras (as mais lidas primeiro). */
const PAGINAS_POR_CARGA = 10;
/** Prioridade das cargas do Admin sobre a lista geral de mais lidos. */
const PRIORIDADE_DA_CARGA = 10;
const CABECALHO_OPEN_LIBRARY = { "User-Agent": "NAMZU/1.0 (importacao de acervo)" };

type Situacao = "importado" | "ja_existe" | "incompleto" | "nao_encontrado" | "erro";

interface Resumo {
  dia: string;
  orcamento: number;
  consultas: number;
  importados: number;
  ja_existentes: number;
  incompletos: number;
  nao_encontrados: number;
  erros: number;
  candidatos_novos: number;
  parou_por: string | null;
  simulacao: boolean;
  exemplos: { titulo: string; situacao: Situacao; motivo?: string }[];
}

async function lerConfigDoBanco(db: SupabaseClient): Promise<ConfigImportacao> {
  const { data } = await db.from("app_settings").select("value").eq("key", "importacao_acervo").maybeSingle();
  return lerConfig(data?.value);
}

async function salvarPagina(db: SupabaseClient, config: ConfigImportacao, pagina: number) {
  await db.from("app_settings").upsert({ key: "importacao_acervo", value: { ...config, pagina_open_library: pagina } });
}

/** Busca páginas da lista de mais lidos até ter candidatos suficientes na fila. */
async function abastecerFila(db: SupabaseClient, config: ConfigImportacao, precisa: number): Promise<number> {
  const { count } = await db.from("acervo_candidatos").select("isbn13", { count: "exact", head: true }).eq("status", "pendente");
  if ((count ?? 0) >= precisa) return 0;

  let pagina = config.pagina_open_library;
  let novos = 0;
  for (let i = 0; i < PAGINAS_POR_EXECUCAO && (count ?? 0) + novos < precisa; i++) {
    const res = await fetch(urlMaisLidosOpenLibrary(pagina), { headers: CABECALHO_OPEN_LIBRARY }).catch(() => null);
    if (!res?.ok) break;
    const dados = await res.json().catch(() => null);
    const candidatos = candidatosDoOpenLibrary(dados?.docs);
    pagina++;
    if (!candidatos.length) continue;

    // Não enfileira livro cujo ISBN já está no catálogo.
    const { data: existentes } = await db.from("edicoes").select("isbn_13").in("isbn_13", candidatos.map((c) => c.isbn13));
    const noCatalogo = new Set((existentes ?? []).map((e) => e.isbn_13));
    const linhas = candidatos.filter((c) => !noCatalogo.has(c.isbn13));
    if (!linhas.length) continue;
    const { data: inseridos } = await db
      .from("acervo_candidatos")
      .upsert(linhas, { onConflict: "isbn13", ignoreDuplicates: true })
      .select("isbn13");
    novos += inseridos?.length ?? 0;
  }
  await salvarPagina(db, config, pagina);
  return novos;
}

async function obraJaExiste(db: SupabaseClient, titulo: string, autor: string): Promise<string | null> {
  const chave = chaveDoTitulo(titulo);
  if (!chave) return null;
  const { data: autores } = await db.from("autores").select("id").eq("nome_normalizado", normalizarNome(autor));
  const ids = (autores ?? []).map((a) => a.id);
  if (!ids.length) return null;
  const { data: obras } = await db
    .from("obra_autores")
    .select("obras(id, titulo_original)")
    .in("autor_id", ids);
  for (const linha of obras ?? []) {
    const obra = (linha as unknown as { obras: { id: string; titulo_original: string } | null }).obras;
    if (obra && chaveDoTitulo(obra.titulo_original) === chave) return obra.id;
  }
  return null;
}

async function autorId(db: SupabaseClient, nome: string): Promise<string | null> {
  const normalizado = normalizarNome(nome);
  if (!normalizado) return null;
  const { data: existente } = await db.from("autores").select("id").eq("nome_normalizado", normalizado).limit(1).maybeSingle();
  if (existente) return existente.id;
  const partes = nome.trim().split(/\s+/);
  const ordenacao = partes.length > 1 ? `${partes[partes.length - 1]}, ${partes.slice(0, -1).join(" ")}` : nome.trim();
  const { data, error } = await db
    .from("autores")
    .insert({ nome_completo: nome.trim(), nome_ordenacao: ordenacao, nome_normalizado: normalizado, nome_cadastro: nome.trim() })
    .select("id")
    .single();
  if (error) return null;
  return data.id;
}

/** Confere se o Open Library tem a capa desta edição (não gasta cota do Google). */
async function capaExiste(isbn13: string): Promise<string | null> {
  const url = capaDoOpenLibrary(isbn13);
  const res = await fetch(url, { method: "HEAD", redirect: "follow" }).catch(() => null);
  return res?.ok ? url.replace("?default=false", "") : null;
}

/** Capa, editora e páginas da edição no Open Library (não gasta cota do Google). */
async function reservaDoOpenLibrary(isbn13: string): Promise<Reserva> {
  const [ficha, capa] = await Promise.all([
    fetch(`https://openlibrary.org/isbn/${isbn13}.json`, { headers: CABECALHO_OPEN_LIBRARY })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    capaExiste(isbn13),
  ]);
  return { ...reservaDaEdicaoOpenLibrary(ficha), capa };
}

async function processar(
  db: SupabaseClient,
  c: Candidato,
  chave: string,
  simular: boolean,
  contar: () => Promise<void>,
): Promise<{ situacao: Situacao; motivo?: string; obraId?: string; titulo: string; quotaEsgotada?: boolean }> {
  // Pode ter entrado no catálogo depois de enfileirado.
  const { data: edicao } = await db.from("edicoes").select("obra_id").eq("isbn_13", c.isbn13).maybeSingle();
  if (edicao) return { situacao: "ja_existe", obraId: edicao.obra_id, titulo: c.titulo };

  const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${c.isbn13}&country=BR&key=${encodeURIComponent(chave)}`;
  const res = await fetch(url).catch(() => null);
  await contar();
  if (!res) return { situacao: "erro", motivo: "sem resposta do Google Books", titulo: c.titulo };
  if (res.status === 429 || res.status === 403) {
    return { situacao: "erro", motivo: `Google Books recusou (${res.status})`, titulo: c.titulo, quotaEsgotada: true };
  }
  if (!res.ok) return { situacao: "erro", motivo: `Google Books respondeu ${res.status}`, titulo: c.titulo };
  const dados = await res.json().catch(() => null);
  const item = dados?.items?.[0];
  if (!item) return { situacao: "nao_encontrado", titulo: c.titulo };

  let avaliacao = avaliarVolume(item, c.isbn13);
  if (!avaliacao.completo && ["sem capa", "sem número de páginas", "sem editora"].includes(avaliacao.motivo)) {
    avaliacao = avaliarVolume(item, c.isbn13, await reservaDoOpenLibrary(c.isbn13));
  }
  if (!avaliacao.completo) return { situacao: "incompleto", motivo: avaliacao.motivo, titulo: c.titulo };
  const livro = avaliacao.livro;

  const ano = anoDaObra(c.ano_original, livro.ano_edicao);
  if (!ano) return { situacao: "incompleto", motivo: "sem ano da primeira publicação", titulo: livro.titulo };

  const existente = await obraJaExiste(db, livro.titulo, livro.autores[0]);
  if (existente) return { situacao: "ja_existe", obraId: existente, titulo: livro.titulo };

  if (simular) return { situacao: "importado", titulo: livro.titulo };

  const { data: obra, error: erroObra } = await db
    .from("obras")
    .insert({
      titulo_original: livro.titulo,
      titulo_ordenacao: livro.titulo.toLowerCase(),
      idioma_original: livro.idioma,
      ano_primeira_publicacao: ano,
      sinopse_padrao: livro.sinopse,
      capa_padrao_url: livro.capa_url,
      slug: slugDaObra(livro.titulo, livro.isbn13),
      metadata_source: "google_books",
      metadata_checked_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (erroObra || !obra) return { situacao: "erro", motivo: erroObra?.message ?? "falha ao criar obra", titulo: livro.titulo };

  const { error: erroEdicao } = await db.from("edicoes").insert({
    obra_id: obra.id,
    titulo_edicao: livro.titulo,
    editora: livro.editora,
    formato: "fisico_brochura",
    idioma: livro.idioma,
    isbn_13: livro.isbn13,
    num_paginas: livro.num_paginas,
    capa_url: livro.capa_url,
    fonte_dados: "api",
  });
  if (erroEdicao) {
    await db.from("obras").delete().eq("id", obra.id);
    return { situacao: "erro", motivo: erroEdicao.message, titulo: livro.titulo };
  }

  let ordem = 1;
  for (const nome of livro.autores) {
    const id = await autorId(db, nome);
    if (id) await db.from("obra_autores").upsert({ obra_id: obra.id, autor_id: id, funcao: "autor", ordem: ordem++ }, { onConflict: "obra_id,autor_id,funcao" });
  }
  // deno-lint-ignore no-explicit-any
  await persistGenresForObra(db as any, obra.id, livro.categorias).catch(() => null);

  return { situacao: "importado", obraId: obra.id, titulo: livro.titulo };
}

// ── Cargas do Admin ──

function filtrosDoCorpo(corpo: Record<string, unknown>): FiltrosDeCarga {
  const texto = (v: unknown) => String(v ?? "").trim().slice(0, 120);
  return { editora: texto(corpo?.editora), autor: texto(corpo?.autor), genero: texto(corpo?.genero) };
}

/** Lê a busca da carga no Open Library e separa o que já está no catálogo. */
async function buscarCarga(db: SupabaseClient, filtros: FiltrosDeCarga) {
  let encontrados = 0;
  const candidatos: Candidato[] = [];
  const vistos = new Set<string>();
  for (let pagina = 1; pagina <= PAGINAS_POR_CARGA; pagina++) {
    const res = await fetch(urlDaCarga(filtros, pagina), { headers: CABECALHO_OPEN_LIBRARY }).catch(() => null);
    if (!res?.ok) {
      if (pagina === 1) throw new Error("O Open Library não respondeu. Tente de novo em alguns minutos.");
      break;
    }
    const dados = await res.json().catch(() => null);
    if (pagina === 1) encontrados = Number(dados?.numFound) || 0;
    const docs = Array.isArray(dados?.docs) ? dados.docs : [];
    for (const c of candidatosDoOpenLibrary(docs)) {
      if (vistos.has(c.isbn13)) continue;
      vistos.add(c.isbn13);
      candidatos.push(c);
    }
    if (docs.length < 100) break;
  }

  const noCatalogo = new Set<string>();
  for (let i = 0; i < candidatos.length; i += 100) {
    const lote = candidatos.slice(i, i + 100).map((c) => c.isbn13);
    const { data } = await db.from("edicoes").select("isbn_13").in("isbn_13", lote);
    for (const e of data ?? []) noCatalogo.add(e.isbn_13);
  }
  const novos = candidatos.filter((c) => !noCatalogo.has(c.isbn13));
  return { encontrados, comEdicaoBrasileira: candidatos.length, jaNoCatalogo: noCatalogo.size, novos };
}

async function previaDaCarga(db: SupabaseClient, filtros: FiltrosDeCarga) {
  const r = await buscarCarga(db, filtros);
  return {
    encontrados: r.encontrados,
    com_edicao_brasileira: r.comEdicaoBrasileira,
    ja_no_catalogo: r.jaNoCatalogo,
    novos: r.novos.length,
    amostra: r.novos.slice(0, 24).map((c) => ({
      isbn13: c.isbn13,
      titulo: c.titulo,
      autor: c.autor,
      ano: c.ano_original,
      capa: capaDaPrevia(c.isbn13),
    })),
  };
}

async function prepararCarga(db: SupabaseClient, filtros: FiltrosDeCarga, criadoPor: string | null) {
  const r = await buscarCarga(db, filtros);
  const { data: carga, error } = await db
    .from("acervo_cargas")
    .insert({
      editora: filtros.editora || null,
      autor: filtros.autor || null,
      genero: filtros.genero || null,
      encontrados: r.encontrados,
      com_edicao_brasileira: r.comEdicaoBrasileira,
      ja_no_catalogo: r.jaNoCatalogo,
      criado_por: criadoPor,
    })
    .select("id")
    .single();
  if (error || !carga) throw new Error(error?.message ?? "Não foi possível criar a carga.");

  // Livro que já estava na fila e ainda não foi consultado passa para esta carga;
  // o que já foi consultado antes fica como está.
  let enfileirados = 0;
  for (let i = 0; i < r.novos.length; i += 100) {
    const lote = r.novos.slice(i, i + 100);
    const isbns = lote.map((c) => c.isbn13);
    const { data: existentes } = await db.from("acervo_candidatos").select("isbn13, status").in("isbn13", isbns);
    const naFila = new Map((existentes ?? []).map((e) => [e.isbn13, e.status]));
    const pendentes = isbns.filter((i) => naFila.get(i) === "pendente");
    if (pendentes.length) {
      await db.from("acervo_candidatos").update({ carga_id: carga.id, prioridade: PRIORIDADE_DA_CARGA }).in("isbn13", pendentes);
      enfileirados += pendentes.length;
    }
    const inserir = lote
      .filter((c) => !naFila.has(c.isbn13))
      .map((c) => ({ ...c, carga_id: carga.id, prioridade: PRIORIDADE_DA_CARGA }));
    if (inserir.length) {
      const { data: inseridos } = await db
        .from("acervo_candidatos")
        .upsert(inserir, { onConflict: "isbn13", ignoreDuplicates: true })
        .select("isbn13");
      enfileirados += inseridos?.length ?? 0;
    }
  }
  await db.from("acervo_cargas").update({ enfileirados }).eq("id", carga.id);
  return { carga_id: carga.id, encontrados: r.encontrados, com_edicao_brasileira: r.comEdicaoBrasileira, ja_no_catalogo: r.jaNoCatalogo, enfileirados };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const inicio = Date.now();

  const auth = await autorizarAdminOuCron(req);
  if (!auth.ok) return json({ error: auth.erro }, auth.status);

  const corpo = await req.json().catch(() => ({}));
  const simular = corpo?.simular === true;
  const acao = String(corpo?.acao ?? "processar");
  const cargaId = typeof corpo?.carga_id === "string" ? corpo.carga_id : null;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (acao === "previa" || acao === "preparar") {
    if (auth.origem !== "admin") return json({ error: "Só um admin prepara cargas." }, 403);
    const filtros = filtrosDoCorpo(corpo);
    const problema = validarFiltros(filtros);
    if (problema) return json({ error: problema }, 400);
    try {
      return json(acao === "previa" ? await previaDaCarga(db, filtros) : await prepararCarga(db, filtros, auth.usuarioId));
    } catch (e) {
      return json({ error: String((e as Error)?.message ?? e) }, 502);
    }
  }
  if (acao !== "processar") return json({ error: `Ação desconhecida: ${acao}` }, 400);
  const chave = Deno.env.get("GOOGLE_BOOKS_API_KEY");
  if (!chave) return json({ error: "GOOGLE_BOOKS_API_KEY não configurada" }, 500);

  const config = await lerConfigDoBanco(db);
  if (!config.ativa && auth.origem === "cron") return json({ ok: true, desligada: true });

  const dia = diaDaCota();
  const { data: consumo } = await db.from("google_books_consumo").select("consultas").eq("dia", dia).maybeSingle();
  // Um teste manual pode pedir menos consultas com { "limite": n }.
  const limiteDoPedido = Number(corpo?.limite);
  const orcamento = Math.min(
    orcamentoDaExecucao(config, consumo?.consultas ?? 0),
    Number.isInteger(limiteDoPedido) && limiteDoPedido > 0 ? limiteDoPedido : Infinity,
  );

  const resumo: Resumo = {
    dia, orcamento, consultas: 0, importados: 0, ja_existentes: 0, incompletos: 0, nao_encontrados: 0,
    erros: 0, candidatos_novos: 0, parou_por: null, simulacao: simular, exemplos: [],
  };
  if (orcamento === 0) {
    resumo.parou_por = "cota do dia já usada";
    return json(resumo);
  }

  const { data: execucao } = simular
    ? { data: null }
    : await db.from("acervo_importacao_execucoes").insert({ dia, orcamento }).select("id").single();

  try {
    if (!cargaId) resumo.candidatos_novos = await abastecerFila(db, config, orcamento);

    // Cargas do Admin primeiro (prioridade), depois os mais lidos.
    let consultaDaFila = db
      .from("acervo_candidatos")
      .select("isbn13, ol_work, titulo, autor, ano_original, leituras")
      .eq("status", "pendente");
    if (cargaId) consultaDaFila = consultaDaFila.eq("carga_id", cargaId);
    const { data: fila } = await consultaDaFila
      .order("prioridade", { ascending: false })
      .order("leituras", { ascending: false })
      .limit(orcamento);

    const contar = async () => {
      resumo.consultas++;
      await db.rpc("registrar_consulta_google_books", { p_qtd: 1, p_importacao: true });
    };

    for (const c of (fila ?? []) as Candidato[]) {
      if (Date.now() - inicio > TEMPO_MAXIMO_MS) { resumo.parou_por = "tempo da execução"; break; }
      if (resumo.consultas >= orcamento) break;

      const r = await processar(db, c, chave, simular, contar).catch((e) => ({
        situacao: "erro" as Situacao, motivo: String(e?.message ?? e), titulo: c.titulo,
      }));

      if (r.situacao === "importado") resumo.importados++;
      else if (r.situacao === "ja_existe") resumo.ja_existentes++;
      else if (r.situacao === "incompleto") resumo.incompletos++;
      else if (r.situacao === "nao_encontrado") resumo.nao_encontrados++;
      else resumo.erros++;
      if (resumo.exemplos.length < 20) resumo.exemplos.push({ titulo: r.titulo, situacao: r.situacao, motivo: r.motivo });

      const quotaEsgotada = "quotaEsgotada" in r && r.quotaEsgotada;
      if (!simular && !quotaEsgotada) {
        await db
          .from("acervo_candidatos")
          .update({ status: r.situacao, motivo: r.motivo ?? null, obra_id: "obraId" in r ? r.obraId ?? null : null, consultado_em: new Date().toISOString() })
          .eq("isbn13", c.isbn13);
      }
      if (quotaEsgotada) { resumo.parou_por = "Google Books recusou por cota"; break; }
    }
  } catch (e) {
    resumo.parou_por = `erro: ${String((e as Error)?.message ?? e)}`;
  }

  if (execucao?.id) {
    await db.from("acervo_importacao_execucoes").update({
      terminado_em: new Date().toISOString(),
      consultas: resumo.consultas,
      importados: resumo.importados,
      ja_existentes: resumo.ja_existentes,
      incompletos: resumo.incompletos,
      nao_encontrados: resumo.nao_encontrados,
      erros: resumo.erros,
      candidatos_novos: resumo.candidatos_novos,
      parou_por: resumo.parou_por,
    }).eq("id", execucao.id);
  }

  return json(resumo);
});
