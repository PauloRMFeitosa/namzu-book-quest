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
import { capaDoOpenLibrary, diaDaCota, lerConfig, normalizarNome, reservaDaEdicaoOpenLibrary } from "../_shared/importacaoAcervo.ts";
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
  FONTES,
  generosConhecidos,
  lerLacunas,
  notaDaObra,
  type ObraAlvo,
  ordenarFontes,
  planoDeLimpezaDeGeneros,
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
  capa_origem: string | null;
  idioma_original: string | null;
  idioma_conferido_em: string | null;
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
    idioma: escolhido.idioma,
    id_externo: escolhido.qid,
  };
  if (escolhido.paginaPt) {
    const resumo = await lerJson(urlDoResumoDaWikipedia(escolhido.paginaPt)).catch(() => null);
    achado.sinopse = sinopseDaWikipedia(resumo?.dados);
  }
  return achado;
}

// ── Gravação ──

async function idDoGenero(db: SupabaseClient, nome: string): Promise<string | null> {
  const slug = slugDoGenero(nome);
  if (!slug) return null;
  const { data: existente } = await db.from("generos").select("id").eq("slug", slug).maybeSingle();
  if (existente?.id) return existente.id;
  const { data: novo } = await db.from("generos").insert({ nome, slug }).select("id").maybeSingle();
  // Outra execução pode ter criado o gênero no mesmo instante.
  return novo?.id ?? (await db.from("generos").select("id").eq("slug", slug).maybeSingle()).data?.id ?? null;
}

async function gravarGeneros(db: SupabaseClient, obraId: string, nomes: string[]): Promise<boolean> {
  const ids: string[] = [];
  for (const nome of nomes) {
    const id = await idDoGenero(db, nome);
    if (id) ids.push(id);
  }
  if (!ids.length) return false;
  const { error } = await db
    .from("obra_generos")
    .upsert(ids.map((genero_id) => ({ obra_id: obraId, genero_id })), { onConflict: "obra_id,genero_id", ignoreDuplicates: true });
  return !error;
}

/** Acha o autor pelo nome ou cadastra, como a importação do acervo faz. */
async function idDoAutor(db: SupabaseClient, nome: string): Promise<string | null> {
  const normalizado = normalizarNome(nome);
  if (!normalizado) return null;
  const { data: existente } = await db.from("autores").select("id").eq("nome_normalizado", normalizado).limit(1).maybeSingle();
  if (existente?.id) return existente.id;
  const partes = nome.trim().split(/\s+/);
  const ordenacao = partes.length > 1 ? `${partes[partes.length - 1]}, ${partes.slice(0, -1).join(" ")}` : nome.trim();
  const { data } = await db
    .from("autores")
    .insert({ nome_completo: nome.trim(), nome_ordenacao: ordenacao, nome_normalizado: normalizado, nome_cadastro: nome.trim() })
    .select("id")
    .maybeSingle();
  return data?.id ?? null;
}

async function gravarAutores(db: SupabaseClient, obraId: string, nomes: string[]): Promise<boolean> {
  let ordem = 1;
  for (const nome of nomes) {
    const id = await idDoAutor(db, nome);
    if (!id) continue;
    const { error } = await db
      .from("obra_autores")
      .upsert({ obra_id: obraId, autor_id: id, funcao: "autor", ordem }, { onConflict: "obra_id,autor_id,funcao" });
    if (!error) ordem++;
  }
  return ordem > 1;
}

const semEditoraInformada = (editora: string | null | undefined) => !editora?.trim() || editora.trim() === "Não informada";
const chaveDaEditora = (editora: string) => normalizarNome(editora.replace(/\b(editora|edicoes|edições|grupo|ltda|s\.?a\.?)\b/gi, ""));
/** A mesma editora, tolerando "Editora X" contra "X" e nomes que um contém o outro. */
function mesmaEditora(a: string, b: string): boolean {
  const [x, y] = [chaveDaEditora(a), chaveDaEditora(b)];
  return !!x && !!y && (x.includes(y) || y.includes(x));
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
      `id, titulo_original, sinopse_padrao, capa_padrao_url, capa_origem, idioma_original, idioma_conferido_em, ano_primeira_publicacao, metadata_source,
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
    // Foto enviada pelo leitor é provisória: a capa de uma fonte entra no lugar (docs/capa-do-livro.md).
    capa: !!o.capa_padrao_url?.trim() && o.capa_origem !== "leitor",
    ano: o.ano_primeira_publicacao != null,
    paginas: edicoes.some((e) => (e.num_paginas ?? 0) > 0),
    autores: obra.autores.length > 0,
    isbn: !!edicaoComIsbn,
    // Só o que está como português precisa ser conferido: obra traduzida nasce assim.
    idioma: !!o.idioma_conferido_em || !/^p[tr]/i.test(o.idioma_original ?? ""),
  };
  const emFalta = () => CAMPOS.filter((c) => !tem[c]);
  const procurando = () => pedidos.filter((c) => !tem[c]);

  const novo: Achado = {};
  const preencheu: Partial<Record<Campo, Fonte>> = {};
  const consultou: Fonte[] = [];
  const avisos: string[] = [];
  let editora: string | null = null;

  if (!procurando().length) avisos.push("Já estava completa quando chegou a vez dela.");
  if (!obra.isbn && procurando().some((c) => c !== "idioma")) avisos.push("Sem ISBN: busca pelo título e pelo autor.");
  if (!obra.isbn && procurando().includes("autores")) avisos.push("O autor só é buscado pelo ISBN.");
  if (!obra.isbn && !obra.autores.length && procurando().includes("isbn")) avisos.push("O ISBN só é buscado para obra com autor.");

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

  if (novo.autores && !(await gravarAutores(db, o.id, novo.autores))) {
    delete preencheu.autores;
    tem.autores = false;
  }

  // ISBN: entra na edição que a obra já tem, se for da mesma editora e se o
  // número não estiver em outra edição do catálogo (seria obra repetida).
  if (novo.isbn) {
    let motivo: string | null = null;
    if (!edicaoAlvo) motivo = "a obra não tem edição cadastrada";
    else if (!semEditoraInformada(edicaoAlvo.editora) && editora && !mesmaEditora(edicaoAlvo.editora!, editora)) {
      motivo = `é da editora ${editora}, e a edição do catálogo é da ${edicaoAlvo.editora}`;
    } else {
      const { data: repetida } = await db.from("edicoes").select("id").eq("isbn_13", novo.isbn).limit(1).maybeSingle();
      if (repetida) motivo = "já está em outra edição do catálogo (pode ser obra repetida)";
    }
    if (motivo) {
      avisos.push(`ISBN ${novo.isbn} não entrou: ${motivo}.`);
      delete preencheu.isbn;
      tem.isbn = false;
    }
  }

  const agora = new Date().toISOString();
  const paraObra: Record<string, unknown> = { metadata_checked_at: agora };
  // Idioma: a Wikipedia confirmou o português ou trouxe o idioma original.
  if (novo.idioma) {
    paraObra.idioma_conferido_em = agora;
    if (novo.idioma === "pt") {
      delete preencheu.idioma;
      avisos.push("Idioma conferido: a obra é mesmo em português.");
    } else {
      paraObra.idioma_original = novo.idioma;
    }
  }
  const mudouAlgo = Object.keys(preencheu).length > 0;
  if (preencheu.sinopse) paraObra.sinopse_padrao = novo.sinopse;
  if (preencheu.capa) {
    paraObra.capa_padrao_url = novo.capa;
    paraObra.capa_origem = null;
  }
  if (preencheu.ano) paraObra.ano_primeira_publicacao = novo.ano;
  if (mudouAlgo && !o.metadata_source) paraObra.metadata_source = Object.values(preencheu)[0];
  const { error: erroObra } = await db.from("obras").update(paraObra).eq("id", o.id);
  if (erroObra) throw new Error(erroObra.message);

  if (edicaoAlvo) {
    const paraEdicao: Record<string, unknown> = {};
    if (preencheu.paginas) paraEdicao.num_paginas = novo.paginas;
    if (preencheu.capa && !edicaoAlvo.capa_url) paraEdicao.capa_url = novo.capa;
    if (preencheu.isbn) paraEdicao.isbn_13 = novo.isbn;
    if (semEditoraInformada(edicaoAlvo.editora) && editora && (obra.isbn || preencheu.isbn)) paraEdicao.editora = editora;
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

// ── Uma obra só ──
// Pedido da página da obra no Admin: processa na hora, com as três fontes, tudo
// o que falta nela. Fica no histórico como um reprocessamento de uma obra.

async function reprocessarUmaObra(db: SupabaseClient, obraId: string, usuarioId: string | null) {
  const { data: execucaoId, error } = await db.rpc("reprocessamento_da_obra", { p_obra: obraId, p_usuario: usuarioId });
  if (error) throw new Error(error.message);
  const chave = { execucao_id: execucaoId as string, obra_id: obraId };
  const cota = new Cota(db);
  await cota.carregar();
  try {
    let r: ResultadoDoItem;
    try {
      r = await processarObra(db, obraId, CAMPOS, FONTES, cota);
    } catch (e) {
      if (!(e instanceof CotaDoGoogleAcabou)) throw e;
      r = await processarObra(db, obraId, CAMPOS, FONTES.filter((f) => f !== "google_books"), cota);
      r.observacao = ["A cota do Google Books acabou por hoje: usei só as outras fontes.", r.observacao].filter(Boolean).join(" ").slice(0, 500);
    }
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
    return { execucao_id: execucaoId, obra_id: obraId, status: r.status, preencheu: r.preencheu, consultou: r.consultou, observacao: r.observacao };
  } catch (e) {
    const observacao = String((e as Error).message ?? e).slice(0, 500);
    await db.from("reprocessamento_itens").update({ status: "erro", observacao, processado_em: new Date().toISOString() }).match(chave);
    return { execucao_id: execucaoId, obra_id: obraId, status: "erro", preencheu: {}, consultou: [], observacao };
  }
}

// ── Limpeza dos gêneros que entraram sem filtro ──

async function lerTudo<T>(db: SupabaseClient, tabela: string, colunas: string, ordem: string): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db.from(tabela).select(colunas).order(ordem).range(de, de + 999);
    if (error) throw new Error(error.message);
    linhas.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return linhas;
  }
}

async function limparGeneros(db: SupabaseClient, aplicar: boolean) {
  const generos = await lerTudo<{ id: string; nome: string }>(db, "generos", "id, nome", "id");
  const interesses = await lerTudo<{ genero_id: string }>(db, "interesses_generos", "genero_id", "genero_id");
  const plano = planoDeLimpezaDeGeneros(generos, interesses.map((i) => i.genero_id));

  const vinculos = await lerTudo<{ obra_id: string; genero_id: string }>(db, "obra_generos", "obra_id, genero_id", "obra_id");
  const destino = new Map(plano.trocar.map((g) => [g.id, g.para]));
  const somem = new Set(plano.remover.map((g) => g.id));
  const porObra = new Map<string, string[]>();
  for (const v of vinculos) porObra.set(v.obra_id, [...(porObra.get(v.obra_id) ?? []), v.genero_id]);
  let obrasQueMudam = 0;
  let obrasSemGenero = 0;
  for (const ids of porObra.values()) {
    if (ids.some((id) => destino.has(id) || somem.has(id))) obrasQueMudam++;
    if (ids.every((id) => somem.has(id))) obrasSemGenero++;
  }

  const resumo = {
    aplicado: false,
    generos: generos.length,
    trocar: plano.trocar.length,
    remover: plano.remover.length,
    obras_que_mudam: obrasQueMudam,
    obras_sem_genero: obrasSemGenero,
    exemplos_trocar: plano.trocar.slice(0, 8).map((g) => `${g.nome} → ${g.para}`),
    exemplos_remover: plano.remover.slice(0, 12).map((g) => g.nome),
  };
  if (!aplicar) return resumo;

  // Primeiro as obras ganham o gênero certo; só depois o gênero errado é apagado.
  const idDoDestino = new Map<string, string>();
  for (const nome of new Set(destino.values())) {
    const id = await idDoGenero(db, nome);
    if (!id) throw new Error(`Não foi possível criar o gênero ${nome}.`);
    idDoDestino.set(nome, id);
  }
  const novos = vinculos
    .filter((v) => destino.has(v.genero_id))
    .map((v) => ({ obra_id: v.obra_id, genero_id: idDoDestino.get(destino.get(v.genero_id)!)! }));
  for (let i = 0; i < novos.length; i += 500) {
    const { error } = await db.from("obra_generos").upsert(novos.slice(i, i + 500), { onConflict: "obra_id,genero_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  const apagar = [...destino.keys(), ...somem];
  for (let i = 0; i < apagar.length; i += 100) {
    const { error } = await db.from("generos").delete().in("id", apagar.slice(i, i + 100));
    if (error) throw new Error(error.message);
  }
  return { ...resumo, aplicado: true };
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
    // Os dois pedidos abaixo vêm de botões do Admin, nunca do agendador.
    if (body?.acao === "limpar_generos" || typeof body?.obra_id === "string") {
      if (aut.origem !== "admin") return json({ error: "Acesso negado" }, 403);
      if (body.acao === "limpar_generos") return json(await limparGeneros(db, body.aplicar === true));
      return json(await reprocessarUmaObra(db, body.obra_id as string, aut.usuarioId));
    }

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
