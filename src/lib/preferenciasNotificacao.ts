// Preferências de notificação da pessoa (docs/notificacoes-email.md).
// Sem linha em preferencias_notificacao, valem os padrões abaixo.

export type FrequenciaLembrete = "desligado" | "diario" | "semanal" | "quinzenal" | "mensal";

export interface PreferenciasNotificacao {
  email: boolean;
  email_encontros: boolean;
  email_avisos: boolean;
  email_leitura_clube: boolean;
  email_conversas: boolean;
  email_novos_membros: boolean;
  email_lembretes: boolean;
  lembrete_leitura: FrequenciaLembrete;
}

export const PREFERENCIAS_PADRAO: PreferenciasNotificacao = {
  email: true,
  email_encontros: true,
  email_avisos: true,
  email_leitura_clube: true,
  email_conversas: true,
  email_novos_membros: true,
  email_lembretes: true,
  lembrete_leitura: "semanal",
};

export type GrupoDeEmail = Exclude<keyof PreferenciasNotificacao, "email" | "lembrete_leitura">;

/** Grupos de e-mail, na ordem da tela. A regra de cada tipo está em grupo_de_email_da_notificacao, no banco. */
export const GRUPOS_DE_EMAIL: { chave: GrupoDeEmail; rotulo: string; descricao: string }[] = [
  { chave: "email_encontros", rotulo: "Encontros", descricao: "Novo encontro, lembrete da véspera e votação de data" },
  { chave: "email_avisos", rotulo: "Avisos do organizador", descricao: "Recados que o organizador manda para o clube" },
  { chave: "email_leitura_clube", rotulo: "Leitura do clube", descricao: "Novo livro na trilha e meta do clube terminando" },
  { chave: "email_conversas", rotulo: "Conversas", descricao: "Posts no clube e comentários no seu post" },
  { chave: "email_novos_membros", rotulo: "Novos membros", descricao: "Quem entrou nos clubes que você organiza" },
  { chave: "email_lembretes", rotulo: "Lembrete de leitura", descricao: "Livros que você está lendo e não registra há um tempo" },
];

export const FREQUENCIAS_DE_LEMBRETE: { valor: FrequenciaLembrete; rotulo: string }[] = [
  { valor: "desligado", rotulo: "Desligado" },
  { valor: "diario", rotulo: "Diário" },
  { valor: "semanal", rotulo: "Semanal" },
  { valor: "quinzenal", rotulo: "Quinzenal" },
  { valor: "mensal", rotulo: "Mensal" },
];

/** Texto curto que explica o lembrete escolhido. */
export function explicarLembrete(f: FrequenciaLembrete): string {
  if (f === "desligado") return "Você não recebe lembrete dos livros parados.";
  const periodo = { diario: "1 dia", semanal: "7 dias", quinzenal: "15 dias", mensal: "30 dias" }[f];
  return `Se um livro que você está lendo ficar ${periodo} sem registro, você recebe um lembrete no app${f === "diario" ? ", no máximo um por dia" : ""}.`;
}

/** Junta o que veio do banco com os padrões. */
export function comPadroes(linha: Partial<PreferenciasNotificacao> | null | undefined): PreferenciasNotificacao {
  const r = { ...PREFERENCIAS_PADRAO };
  for (const k of Object.keys(PREFERENCIAS_PADRAO) as (keyof PreferenciasNotificacao)[]) {
    const v = linha?.[k];
    if (v !== undefined && v !== null) (r as any)[k] = v;
  }
  return r;
}
