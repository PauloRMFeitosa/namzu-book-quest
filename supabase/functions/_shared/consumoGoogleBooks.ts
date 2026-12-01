// Conta as consultas ao Google Books do dia (tabela google_books_consumo).
// A importação diária do acervo usa essa conta para gastar só a cota que
// sobrou (docs/importacao-acervo.md). Falha ao contar nunca quebra a busca.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// deno-lint-ignore no-explicit-any
let cliente: SupabaseClient<any> | null = null;

export async function registrarConsultaGoogleBooks(qtd = 1): Promise<void> {
  try {
    cliente ??= createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    await cliente.rpc("registrar_consulta_google_books", { p_qtd: qtd, p_importacao: false });
  } catch (e) {
    console.warn("registrarConsultaGoogleBooks falhou", e);
  }
}
