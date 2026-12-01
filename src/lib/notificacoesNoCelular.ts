// Notificações no celular (Web Push) neste aparelho (docs/notificacoes-email.md).
// O service worker fica em public/push-sw.js, no escopo /push/, para não
// controlar as páginas do app.

export type EstadoNoCelular = "sem_suporte" | "instalar_no_iphone" | "bloqueado" | "desligado" | "ligado";

const ESCOPO = "/push/";

export interface Ambiente {
  userAgent: string;
  instalado: boolean;
  temServiceWorker: boolean;
  temPush: boolean;
  temNotificacao: boolean;
  permissao: NotificationPermission | null;
}

export function ambienteAtual(): Ambiente {
  const nav = typeof navigator !== "undefined" ? navigator : null;
  const win = typeof window !== "undefined" ? window : null;
  return {
    userAgent: nav?.userAgent ?? "",
    instalado:
      !!win?.matchMedia?.("(display-mode: standalone)").matches || !!(nav as unknown as { standalone?: boolean })?.standalone,
    temServiceWorker: !!nav && "serviceWorker" in nav,
    temPush: !!win && "PushManager" in win,
    temNotificacao: !!win && "Notification" in win,
    permissao: win && "Notification" in win ? Notification.permission : null,
  };
}

const ehIphone = (ua: string) => /iphone|ipad|ipod/i.test(ua);

/** O que dá para fazer neste aparelho, sem contar a inscrição. */
export function estadoDoAmbiente(a: Ambiente): Exclude<EstadoNoCelular, "ligado"> {
  // No iPhone, o Safari só entrega notificação para o site adicionado à Tela de Início.
  if (ehIphone(a.userAgent) && !a.instalado) return "instalar_no_iphone";
  if (!a.temServiceWorker || !a.temPush || !a.temNotificacao) return "sem_suporte";
  if (a.permissao === "denied") return "bloqueado";
  return "desligado";
}

/** Chave pública VAPID (base64url) para o formato que o navegador pede. */
export function chaveParaBytes(base64url: string): Uint8Array {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bruto = atob(base64);
  return Uint8Array.from(bruto, (c) => c.charCodeAt(0));
}

async function registroExistente() {
  return (await navigator.serviceWorker.getRegistration(ESCOPO)) ?? null;
}

async function esperarAtivo(reg: ServiceWorkerRegistration): Promise<void> {
  if (reg.active) return;
  const sw = reg.installing ?? reg.waiting;
  if (!sw) return;
  await new Promise<void>((pronto) => {
    sw.addEventListener("statechange", () => sw.state === "activated" && pronto());
  });
}

export async function estadoNesteAparelho(): Promise<EstadoNoCelular> {
  const base = estadoDoAmbiente(ambienteAtual());
  if (base !== "desligado") return base;
  const reg = await registroExistente();
  const inscricao = await reg?.pushManager.getSubscription();
  return inscricao && Notification.permission === "granted" ? "ligado" : "desligado";
}

export interface InscricaoDoAparelho {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Pede permissão e inscreve o aparelho. Erro "permissao" quando a pessoa recusa. */
export async function inscreverEsteAparelho(chavePublica: string): Promise<InscricaoDoAparelho> {
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") throw new Error("permissao");
  const reg = (await registroExistente()) ?? (await navigator.serviceWorker.register("/push-sw.js", { scope: ESCOPO }));
  await esperarAtivo(reg);
  const atual = await reg.pushManager.getSubscription();
  const inscricao =
    atual ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chavePublica) }));
  const json = inscricao.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("inscricao");
  return { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth };
}

/** Cancela a inscrição deste aparelho e devolve o endereço para tirar do banco. */
export async function cancelarEsteAparelho(): Promise<string | null> {
  const reg = await registroExistente();
  const inscricao = await reg?.pushManager.getSubscription();
  if (!inscricao) return null;
  const endpoint = inscricao.endpoint;
  await inscricao.unsubscribe();
  return endpoint;
}
