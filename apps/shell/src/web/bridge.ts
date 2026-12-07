// Ponte app ↔ página web da tela inicial (identity/content.json › homeUrl), via postMessage.
//
// Protocolo (versão 1) — a página só recebe algo se estiver EXATAMENTE na origem do homeUrl:
//   página → app  { type: "app-bridge:hello" }                       pede a sessão atual
//   página → app  { type: "app-bridge:token", requestId }            pede um access token para enviar à API
//   app → página  { type: "app-bridge:session", version: 1, user }   user = { name, email } | null (visitante)
//   app → página  { type: "app-bridge:token", requestId, accessToken } accessToken = null sem sessão
//
// Uso típico: o formulário de contato do site preenche nome/e-mail e envia `Authorization: Bearer`;
// a API grava o e-mail verificado da conta. Fora do app (PC, navegador) ninguém responde e a página
// segue como formulário público.
import type { UserProfile } from "@app/contracts";

export const BRIDGE_VERSION = 1;

export interface BridgeUser {
  name: string | null;
  email: string | null;
}

type PageMessage = { type: "app-bridge:hello" } | { type: "app-bridge:token"; requestId: string };

function parsePageMessage(data: unknown): PageMessage | null {
  const value = data as { type?: unknown; requestId?: unknown } | null;
  if (value?.type === "app-bridge:hello") return { type: "app-bridge:hello" };
  if (value?.type === "app-bridge:token" && typeof value.requestId === "string" && value.requestId.length <= 64) {
    return { type: "app-bridge:token", requestId: value.requestId };
  }
  return null;
}

export const bridgeUser = (user: UserProfile | null): BridgeUser | null =>
  user ? { name: user.name ?? null, email: user.email ?? null } : null;

/**
 * Liga a ponte a um iframe. Só aceita mensagens vindas desse iframe E da origem do homeUrl, e só
 * responde para essa origem — outra página carregada no iframe (link externo) não recebe nada.
 */
export function connectBridge(options: {
  frame: () => HTMLIFrameElement | null;
  homeUrl: string;
  user: () => BridgeUser | null;
  accessToken: () => Promise<string>;
}): { pushSession(): void; disconnect(): void } {
  const origin = new URL(options.homeUrl).origin;

  const post = (message: unknown) => options.frame()?.contentWindow?.postMessage(message, origin);
  const pushSession = () => post({ type: "app-bridge:session", version: BRIDGE_VERSION, user: options.user() });

  const onMessage = (event: MessageEvent) => {
    const frameWindow = options.frame()?.contentWindow;
    if (!frameWindow || event.source !== frameWindow || event.origin !== origin) return;
    const message = parsePageMessage(event.data);
    if (!message) return;
    if (message.type === "app-bridge:hello") return pushSession();

    const reply = (accessToken: string | null) =>
      post({ type: "app-bridge:token", requestId: message.requestId, accessToken });
    if (!options.user()) return reply(null);
    options.accessToken().then(reply, () => reply(null));
  };

  window.addEventListener("message", onMessage);
  return { pushSession, disconnect: () => window.removeEventListener("message", onMessage) };
}
