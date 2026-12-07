// Edge function: reprocessar-catalogo
// Preenche o que falta nas obras do catálogo (gênero, sinopse, capa, ano e
// páginas), passando por Google Books, Open Library e Wikipedia, nessa ordem.
// As execuções e a fila são criadas no banco (Admin > Reprocessamento ou o
// reprocessamento automático do dia); esta função só processa a fila.
// Chamada pela tela aberta e pelo pg_cron (job reprocessamento-catalogo).
// Regras em docs/reprocessamento-catalogo.md.
//
// Corpo: { "execucao_id"?: string, "tempo_ms"?: number }
// Sem execucao_id (agendador), pega a execução aberta mais antiga.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizarAdminOuCron } from "../_shared/auth.ts";
import { capaDoOpenLibrary, diaDaCota, lerConfig, reservaDaEdicaoOpenLibrary } from "../_shared/importacaoAcervo.ts";
import {
  type Achado,
  achadoDoGoogle,
  achadoDoOpenLibrary,
  aproveitar,
  type Campo,
  CAMPO_DA_LACUNA,
  CAMPOS,
  camposDoAchado,
  candidatoDaEntidade,
  type CandidatoDoWikidata,
  capaPorIdDoOpenLibrary,
  escolherCandidato,
  type Fonte,
  fonteAjuda,
  generosConhecidos,
  lerLacunas,
  notaDaObra,
  type ObraAlvo,
  ordenarFontes,
  rotulosDasEntidades,
  sinopseDaWikipedia,
  sinopseDoOpenLibrary,
  slugDoGenero,
  urlDaBuscaNoWikidata,
  urlDasEntidadesDoWikidata,
  urlDoGoogle,
  urlDoOpenLibrary,
  urlDoResumoDaWikipedia,
} from "../_shared/reprocessamentoCatalogo.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** O agendador usa o tempo todo; a tela pede lotes curtos para o andamento aparecer logo. */
const TEMPO_PADRAO_MS = 100_000;
const TEMPO_MAXIMO_MS = 110_000;
const TEMPO_MINIMO_MS = 5_000;
const ITENS_POR_VEZ = 5;
/** Pausa entre obras, para não passar do ritmo que o Open Library e o Wikidata aceitam. */
const PAUSA_ENTRE_OBRAS_MS = 250;
const CABECALHO = { "User-Agent": "NAMZU/1.0 (https://namzu.com.br; reprocessamento do catalogo)" };

class CotaDoGoogleAcabou extends Error {}
const NOME_DA_FONTE: Record<Fonte, string> = { google_books: "Google Books", open_library: "Open Library", wikipedia: "Wikipedia" };

interface Edicao {
  id: string;
  isbn_13: string | null;
  editora: string | null;
  num_paginas: number | null;
  capa_url: string | null;
}

interface ObraDoBanco {
  id: string;
  titulo_original: string;
  sinopse_padrao: string | null;
  capa_padrao_url: string | null;
  idioma_original: string | null;
  ano_primeira_publicacao: number | null;
  metadata_source: string | null;
  edicoes: Edicao[];
  obra_autores: { ordem: number | null; autores: { nome_completo: string } | null }[];
  obra_generos: { genero_id: string }[];
}

const isbnLimpo = (e: Edicao) => String(e.isbn_13 ?? "").replace(/[-\s]/g, "");

async function lerJson(url: string): Promise<{ status: number; dados: unknown }> {
  const res = await fetch(url, { headers: CABECALHO });
  const dados = res.ok ? await res.json().catch(() => null) : null;
  return { status: res.status, dados };
}

// ── Cota do Google Books (a mesma conta da importação do acervo) ──

class Cota {
  private sobra = 0;
  constructor(private db: SupabaseClient) {}

  async carregar() {
    const [{ data: config }, { data: consumo }] = await Promise.all([
      this.db.from("app_settings").select("value").eq("key", "importacao_acervo").maybeSingle(),
      this.db.from("google_books_consumo").select("consultas").eq("dia", diaDaCota()).maybeSingle(),
    ]);
    const c = lerConfig(config?.value);
    this.sobra = Math.max(0, c.limite_diario - c.reserva - (consumo?.consultas ?? 0));
  }

  get livre() {
    return this.sobra;
  }

  async gastar() {
    this.sobra = Math.max(0, this.sobra - 1);
    await this.db.rpc("registrar_consulta_google_books", { p_qtd: 1, p_importacao: false });
  }

  zerar() {
    this.sobra = 0;
  }
}

// ── Fontes ──

async function consultarGoogle(obra: ObraAlvo, cota: Cota): Promise<Achado | null> {
  if (cota.livre <= 0) throw new CotaDoGoogleAcabou();
  const { status, dados } = await lerJson(urlDoGoogle(obra, Deno.env.get("GOOGLE_BOOKS_API_KEY")));
  await cota.gastar();
  if (status === 429 || status === 403) {
    cota.zerar();
    throw new CotaDoGoogleAcabou();
  }
  if (status !== 200) throw new Error(`resposta ${status}`);
  return achadoDoGoogle(dados, obra);
}

async function consultarOpenLibrary(obra: ObraAlvo, procurando: Campo[]): Promise<Achado | null> {
  const busca = await lerJson(urlDoOpenLibrary(obra));
  if (busca.status !== 200) throw new Error(`resposta ${busca.status}`);
  const resultado = achadoDoOpenLibrary(busca.dados, obra);
  if (!resultado) return null;
  const achado = resultado.achado;

  if (procurando.includes("sinopse") && resultado.obra) {
    const ficha = await lerJson(`https://openlibrary.org${resultado.obra}.json`).catch(() => null);
    achado.sinopse = sinopseDoOpenLibrary(ficha?.dados);
  }
  if (obra.isbn && procurando.includes("paginas")) {
    const edicao = await lerJson(`https://openlibrary.org/isbn/${obra.isbn}.json`).catch(() => null);
    const reserva = reservaDaEdicaoOpenLibrary(edicao?.dados);
    achado.paginas = reserva.paginas ?? null;
    achado.editora = reserva.editora ?? null;
  }
  if (procurando.includes("capa")) {
    // Primeiro a capa da própria edição; sem ela, a capa da obra.
    if (obra.isbn) {
      const url = capaDoOpenLibrary(obra.isbn);
      const res = await fetch(url, { method: "HEAD", headers: CABECALHO }).catch(() => null);
      if (res?.ok) achado.capa = url.replace("?default=false", "");
    }
    if (!achado.capa && resultado.capaId) achado.capa = capaPorIdDoOpenLibrary(resultado.capaId);
  }
  return achado;
}

async function consultarWikipedia(obra: ObraAlvo): Promise<Achado | null> {
  const qids: string[] = [];
  for (const idioma of ["pt", "en"] as const) {
    if (qids.length >= 2) break;
    const busca = await lerJson(urlDaBuscaNoWikidata(obra.titulo, idioma));
    if (busca.status !== 200) throw new Error(`resposta ${busca.status}`);
    for (const r of ((busca.dados as Record<string, unknown>)?.search as { id?: string }[] | undefined) ?? []) {
      if (r?.id && !qids.includes(r.id)) qids.push(r.id);
    }
  }
  if (!qids.length) return null;

  const detalhes = await lerJson(urlDasEntidadesDoWikidata(qids.slice(0, 8)));
  if (detalhes.status !== 200) throw new Error(`resposta ${detalhes.status}`);
  const entidades = ((detalhes.dados as Record<string, unknown>)?.entities ?? {}) as Record<string, unknown>;
  const candidatos = Object.values(entidades).map(candidatoDaEntidade).filter((c): c is CandidatoDoWikidata => !!c);
  if (!candidatos.length) return null;

  // Nomes dos autores e dos gêneros citados pelos candidatos, numa consulta só.
  const citados = [...new Set(candidatos.flatMap((c) => [...c.autores.slice(0, 3), ...c.generos.slice(0, 5)]))];
  let rotulos: Record<string, string> = {};
  if (citados.length) {
    const r = await lerJson(urlDasEntidadesDoWikidata(citados, "rotulos"));
    rotulos = rotulosDasEntidades(r.dados);
  }

  const escolhido = escolherCandidato(obra, candidatos, rotulos);
  if (!escolhido) return null;

  const achado: Achado = {
    generos: generosConhecidos(escolhido.generos.map((q) => rotulos[q]).filter(Boolean)),
    ano: escolhido.ano,
    id_externo: escolhido.qid,
  };
  if (escolhido.paginaPt) {
    const resumo = await lerJson(urlDoResumoDaWikipedia(escolhido.paginaPt)).catch(() => null);
    achado.sinopse = sinopseDaWikipedia(resumo?.dados);
  }
  return achado;
}

// ── Gravação ──

async function gravarGeneros(db: SupabaseClient, obraId: string, nomes: string[]): Promise<boolean> {
  const ids: string[] = [];
  for (const nome of nomes) {
    const slug = slugDoGenero(nome);
    if (!slug) continue;
    const { data: existente } = await db.from("generos").select("id").eq("slug", slug).maybeSingle();
    let id: string | null = existente?.id ?? null;
    if (!id) {
      const { data: novo } = await db.from("generos").insert({ nome, slug }).select("id").maybeSingle();
      // Outra execução pode ter criado o gênero no mesmo instante.
      id = novo?.id ?? (await db.from("generos").select("id").eq("slug", slug).maybeSingle()).data?.id ?? null;
    }
    if (id) ids.push(id);
  }
  if (!ids.length) return false;
  const { error } = await db
    .from("obra_generos")
    .upsert(ids.map((genero_id) => ({ obra_id: obraId, genero_id })), { onConflict: "obra_id,genero_id", ignoreDuplicates: true });
  return !error;
}

interface ResultadoDoItem {
  status: "melhorou" | "sem_mudanca";
  preencheu: Partial<Record<Campo, Fonte>>;
  consultou: Fonte[];
  nota_depois: number;
  observacao: string | null;
}

async function processarObra(
  db: SupabaseClient,
  obraId: string,
  pedidos: Campo[],
  fontes: Fonte[],
  cota: Cota,
): Promise<ResultadoDoItem> {
  const { data, error } = await db
    .from("obras")
    .select(
      `id, titulo_original, sinopse_padrao, capa_padrao_url, idioma_original, ano_primeira_publicacao, metadata_source,
       edicoes(id, isbn_13, editora, num_paginas, capa_url),
       obra_autores(ordem, autores(nome_completo)),
       obra_generos(genero_id)`,
    )
    .eq("id", obraId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("A obra não existe mais.");
  const o = data as unknown as ObraDoBanco;

  const edicoes = o.edicoes ?? [];
  const edicaoComIsbn = edicoes.find((e) => /^\d{13}$/.test(isbnLimpo(e))) ?? null;
  const edicaoAlvo = edicaoComIsbn ?? edicoes[0] ?? null;
  const obra: ObraAlvo = {
    titulo: o.titulo_original,
    autores: [...(o.obra_autores ?? [])]
      .sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99))
      .map((a) => a.autores?.nome_completo)
      .filter((n): n is string => !!n),
    isbn: edicaoComIsbn ? isbnLimpo(edicaoComIsbn) : null,
    ano: o.ano_primeira_publicacao,
  };

  const tem: Record<Campo, boolean> = {
    generos: (o.obra_generos ?? []).length > 0,
    sinopse: (o.sinopse_padrao ?? "").trim().length >= 40,
    capa: !!o.capa_padrao_url?.trim(),
    ano: o.ano_primeira_publicacao != null,
    paginas: edicoes.some((e) => (e.num_paginas ?? 0) > 0),
  };
  const emFalta = () => CAMPOS.filter((c) => !tem[c]);
  const procurando = () => pedidos.filter((c) => !tem[c]);

  const novo: Achado = {};
  const preencheu: Partial<Record<Campo, Fonte>> = {};
  const consultou: Fonte[] = [];
  const avisos: string[] = [];
  let editora: string | null = null;

  if (!procurando().length) avisos.push("Já estava completa quando chegou a vez dela.");
  if (!obra.isbn && procurando().length) avisos.push("Sem ISBN: busca pelo título e pelo autor.");

  for (const fonte of fontes) {
    if (!fonteAjuda(fonte, procurando(), obra)) continue;
    let achado: Achado | null = null;
    try {
      if (fonte === "google_books") achado = await consultarGoogle(obra, cota);
      else if (fonte === "open_library") achado = await consultarOpenLibrary(obra, emFalta());
      else achado = await consultarWikipedia(obra);
    } catch (e) {
      if (e instanceof CotaDoGoogleAcabou) throw e;
      avisos.push(`${NOME_DA_FONTE[fonte]} falhou: ${(e as Error).message}.`);
      continue;
    }
    consultou.push(fonte);
    // Aproveita tudo o que a consulta trouxe e está em falta, não só o que foi pedido.
    const util = aproveitar(emFalta(), achado);
    for (const campo of camposDoAchado(util)) {
      (novo as Record<string, unknown>)[campo] = util[campo];
      preencheu[campo] = fonte;
      tem[campo] = true;
    }
    if (!editora && achado?.editora) editora = achado.editora;
  }

  // Gênero é gravado primeiro: se falhar, não conta como preenchido.
  if (novo.generos && !(await gravarGeneros(db, o.id, novo.generos))) {
    delete preencheu.generos;
    tem.generos = false;
  }

  const mudouAlgo = Object.keys(preencheu).length > 0;
  const paraObra: Record<string, unknown> = { metadata_checked_at: new Date().toISOString() };
  if (preencheu.sinopse) paraObra.sinopse_padrao = novo.sinopse;
  if (preencheu.capa) paraObra.capa_padrao_url = novo.capa;
  if (preencheu.ano) paraObra.ano_primeira_publicacao = novo.ano;
  if (mudouAlgo && !o.metadata_source) paraObra.metadata_source = Object.values(preencheu)[0];
  const { error: erroObra } = await db.from("obras").update(paraObra).eq("id", o.id);
  if (erroObra) throw new Error(erroObra.message);

  if (edicaoAlvo) {
    const paraEdicao: Record<string, unknown> = {};
    if (preencheu.paginas) paraEdicao.num_paginas = novo.paginas;
    if (preencheu.capa && !edicaoAlvo.capa_url) paraEdicao.capa_url = novo.capa;
    const semEditora = !edicaoAlvo.editora?.trim() || edicaoAlvo.editora === "Não informada";
    if (semEditora && editora && obra.isbn) paraEdicao.editora = editora;
    if (Object.keys(paraEdicao).length) {
      paraEdicao.atualizado_em = new Date().toISOString();
      const { error: erroEdicao } = await db.from("edicoes").update(paraEdicao).eq("id", edicaoAlvo.id);
      if (erroEdicao) throw new Error(erroEdicao.message);
    }
  } else if (preencheu.paginas) {
    delete preencheu.paginas;
  }

  return {
    status: Object.keys(preencheu).length ? "melhorou" : "sem_mudanca",
    preencheu,
    consultou,
    nota_depois: notaDaObra({
      titulo: !!o.titulo_original?.trim(),
      idioma: !!o.idioma_original?.trim(),
      sinopse: tem.sinopse,
      capa: tem.capa,
      ano: tem.ano,
      generos: tem.generos,
    }),
    observacao: avisos.length ? avisos.join(" ").slice(0, 500) : null,
  };
}

// ── Handler ──

interface Execucao {
  id: string;
  lacunas: string[];
  fontes: string[];
  status: string;
  motivo_pausa: string | null;
}

async function escolherExecucao(db: SupabaseClient, id: string | null): Promise<Execucao | null> {
  const campos = "id, lacunas, fontes, status, motivo_pausa";
  if (id) {
    const { data } = await db.from("reprocessamento_execucoes").select(campos).eq("id", id).maybeSingle();
    return (data as Execucao | null) ?? null;
  }
  const { data } = await db
    .from("reprocessamento_execucoes")
    .select(campos)
    .or("status.eq.em_andamento,and(status.eq.pausada,motivo_pausa.eq.cota_google)")
    .order("status", { ascending: true })
    .order("criado_em", { ascending: true })
    .limit(1);
  return ((data ?? [])[0] as Execucao | undefined) ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // Grava no acervo com a chave de serviço: só o pg_cron ou um admin podem disparar.
    const aut = await autorizarAdminOuCron(req);
    if (!aut.ok) return json({ error: aut.erro }, aut.status);

    let body: Record<string, unknown> = {};
    try {
      body = await req.json();
    } catch {
      /* sem corpo */
    }
    const inicio = Date.now();
    const pedido = Number(body?.tempo_ms);
    const tempo = Number.isFinite(pedido) && pedido > 0 ? Math.min(TEMPO_MAXIMO_MS, Math.max(TEMPO_MINIMO_MS, pedido)) : TEMPO_PADRAO_MS;

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const execucao = await escolherExecucao(db, typeof body?.execucao_id === "string" ? body.execucao_id : null);
    if (!execucao) return json({ execucao_id: null, processados: 0, status: null });

    const cota = new Cota(db);
    await cota.carregar();
    const fontes = ordenarFontes(execucao.fontes);
    const pedidos = lerLacunas(execucao.lacunas).map((l) => CAMPO_DA_LACUNA[l]);

    const mudarExecucao = (campos: Record<string, unknown>) =>
      db.from("reprocessamento_execucoes").update({ ...campos, atualizado_em: new Date().toISOString() }).eq("id", execucao.id);

    // Pausada por cota: volta sozinha quando a cota do dia seguinte abre.
    if (execucao.status === "pausada" && execucao.motivo_pausa === "cota_google" && cota.livre > 0) {
      await mudarExecucao({ status: "em_andamento", motivo_pausa: null });
      execucao.status = "em_andamento";
    }
    if (execucao.status !== "em_andamento") {
      return json({ execucao_id: execucao.id, processados: 0, status: execucao.status, motivo_pausa: execucao.motivo_pausa });
    }

    const resumo = { processados: 0, melhoraram: 0, sem_mudanca: 0, erros: 0 };
    let pausouPorCota = false;

    lote: while (Date.now() - inicio < tempo) {
      // Para se o admin pausou ou cancelou no meio.
      const { data: atual } = await db.from("reprocessamento_execucoes").select("status").eq("id", execucao.id).maybeSingle();
      if (atual?.status !== "em_andamento") break;

      const { data: itens, error } = await db.rpc("reprocessamento_pegar_itens", { p_execucao: execucao.id, p_qtd: ITENS_POR_VEZ });
      if (error) throw new Error(error.message);
      if (!itens?.length) break;

      for (let i = 0; i < itens.length; i++) {
        const item = itens[i] as { obra_id: string };
        const chave = { execucao_id: execucao.id, obra_id: item.obra_id };
        const devolver = (lista: { obra_id: string }[]) =>
          db
            .from("reprocessamento_itens")
            .update({ status: "pendente", pego_em: null })
            .eq("execucao_id", execucao.id)
            .eq("status", "processando")
            .in("obra_id", lista.map((x) => x.obra_id));

        if (Date.now() - inicio >= tempo) {
          await devolver(itens.slice(i));
          break lote;
        }
        try {
          const r = await processarObra(db, item.obra_id, pedidos, fontes, cota);
          await db
            .from("reprocessamento_itens")
            .update({
              status: r.status,
              preencheu: r.preencheu,
              consultou: r.consultou,
              nota_depois: r.nota_depois,
              observacao: r.observacao,
              processado_em: new Date().toISOString(),
            })
            .match(chave);
          resumo.processados++;
          if (r.status === "melhorou") resumo.melhoraram++;
          else resumo.sem_mudanca++;
        } catch (e) {
          if (e instanceof CotaDoGoogleAcabou) {
            await devolver(itens.slice(i));
            pausouPorCota = true;
            break lote;
          }
          await db
            .from("reprocessamento_itens")
            .update({ status: "erro", observacao: String((e as Error).message ?? e).slice(0, 500), processado_em: new Date().toISOString() })
            .match(chave);
          resumo.processados++;
          resumo.erros++;
        }
        await new Promise((r) => setTimeout(r, PAUSA_ENTRE_OBRAS_MS));
      }
    }

    const { count: restantes } = await db
      .from("reprocessamento_itens")
      .select("obra_id", { count: "exact", head: true })
      .eq("execucao_id", execucao.id)
      .in("status", ["pendente", "processando"]);

    let status = "em_andamento";
    let motivo: string | null = null;
    const { data: agora } = await db.from("reprocessamento_execucoes").select("status, motivo_pausa").eq("id", execucao.id).maybeSingle();
    if (agora?.status !== "em_andamento") {
      status = agora?.status ?? "cancelada";
      motivo = agora?.motivo_pausa ?? null;
    } else if ((restantes ?? 0) === 0) {
      status = "concluida";
      await mudarExecucao({ status, terminado_em: new Date().toISOString() });
    } else if (pausouPorCota) {
      status = "pausada";
      motivo = "cota_google";
      await mudarExecucao({ status, motivo_pausa: motivo });
    } else {
      await mudarExecucao({});
    }

    return json({ execucao_id: execucao.id, ...resumo, restantes: restantes ?? 0, status, motivo_pausa: motivo });
  } catch (err) {
    return json({ error: (err as Error)?.message ?? "internal" }, 500);
  }
});
