import { FirebaseMessaging } from "@capacitor-firebase/messaging";
import type { DeviceRegistration } from "@app/contracts";
import { identity } from "../generated/identity";
import { isNative, platform } from "../platform";

/** Cliente autenticado (useSession().request) — recebido por parâmetro para evitar ciclo de imports. */
type AuthedRequest = <T>(
  path: string,
  schema: null,
  options?: { method?: "PUT" | "DELETE"; body?: unknown },
) => Promise<T>;

export type PushPermission = "granted" | "denied" | "prompt" | "unavailable";

/** Push só no app nativo e com Firebase configurado em identity/push.json. */
export const pushAvailable = isNative && identity.push.enabled;

let currentToken: string | null = null;

export async function pushPermission(): Promise<PushPermission> {
  if (!pushAvailable) return "unavailable";
  const { receive } = await FirebaseMessaging.checkPermissions();
  return receive === "granted" ? "granted" : receive === "denied" ? "denied" : "prompt";
}

async function sendToken(request: AuthedRequest, token: string): Promise<void> {
  const body: DeviceRegistration = { token, platform: platform === "ios" ? "ios" : "android" };
  await request("/devices", null, { method: "PUT", body });
  currentToken = token;
}

/**
 * Pede permissão (se ainda não decidida), obtém o token FCM e registra o aparelho na API.
 * Chamar só depois de explicar o benefício ao usuário (regra das lojas).
 */
export async function enablePush(request: AuthedRequest): Promise<PushPermission> {
  if (!pushAvailable) return "unavailable";
  let permission = await pushPermission();
  if (permission === "prompt") {
    const { receive } = await FirebaseMessaging.requestPermissions();
    permission = receive === "granted" ? "granted" : "denied";
  }
  if (permission !== "granted") return permission;

  const { token } = await FirebaseMessaging.getToken();
  await sendToken(request, token);
  return "granted";
}

/** Token renovado pelo FCM: reenviar à API. Retorna função para remover o listener. */
export function watchTokenRefresh(request: AuthedRequest): () => void {
  if (!pushAvailable) return () => {};
  const handle = FirebaseMessaging.addListener("tokenReceived", ({ token }) => {
    void sendToken(request, token).catch(() => {});
  });
  return () => void handle.then((h) => h.remove());
}

export interface ContactAlert {
  contactId: string;
  title: string;
  body: string;
}

function contactIdOf(data: unknown): string | null {
  const value = data as { type?: string; contactId?: string } | undefined;
  return value?.type === "contact" && value.contactId ? value.contactId : null;
}

/** Toque numa notificação de contato (app fechado ou em segundo plano): abre a caixa de entrada. */
export function onContactNotificationTap(open: (contactId: string) => void): () => void {
  if (!pushAvailable) return () => {};
  const handle = FirebaseMessaging.addListener("notificationActionPerformed", ({ notification }) => {
    const contactId = contactIdOf(notification.data);
    if (contactId) open(contactId);
  });
  return () => void handle.then((h) => h.remove());
}

/**
 * Aviso recebido com o app aberto: o sistema não mostra a notificação nesse caso (Android),
 * então o app exibe o próprio aviso.
 */
export function onContactNotificationInApp(show: (alert: ContactAlert) => void): () => void {
  if (!pushAvailable) return () => {};
  const handle = FirebaseMessaging.addListener("notificationReceived", ({ notification }) => {
    const contactId = contactIdOf(notification.data);
    if (contactId) show({ contactId, title: notification.title ?? "", body: notification.body ?? "" });
  });
  return () => void handle.then((h) => h.remove());
}

/**
 * Dono logado: se a permissão já foi dada, registra este aparelho em silêncio (inclusive depois de
 * sair e entrar de novo) e acompanha a renovação do token.
 */
export function keepOwnerDeviceRegistered(request: AuthedRequest): () => void {
  if (!pushAvailable) return () => {};
  void pushPermission()
    .then((permission) => (permission === "granted" ? enablePush(request) : permission))
    .catch(() => {});
  return watchTokenRefresh(request);
}

/** No logout: o aparelho deixa de receber avisos desta conta. Melhor esforço. */
export async function disablePushForThisDevice(request: AuthedRequest): Promise<void> {
  if (!pushAvailable || !currentToken) return;
  const token = currentToken;
  currentToken = null;
  await request("/devices", null, { method: "DELETE", body: { token } }).catch(() => {});
}
