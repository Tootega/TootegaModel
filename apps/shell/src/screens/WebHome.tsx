import { useEffect, useRef, useState } from "react";
import type { UserProfile } from "@app/contracts";
import { BrandMark } from "../components/BrandMark";
import { useSession } from "../auth/session";
import { bridgeUser, connectBridge } from "../web/bridge";
import { t } from "../i18n";

const LOAD_TIMEOUT_MS = 20_000;

type LoadState = "loading" | "ready" | "error";

/**
 * Página web como tela inicial (identity/content.json › homeUrl), em tela cheia.
 * A página roda na própria origem dela (ex.: o formulário de contato do site funciona igual no PC).
 * O voltar do Android navega no histórico da página (main.tsx usa window.history.back()).
 * A página recebe a sessão pela ponte (web/bridge.ts): ex.: formulário já com nome e e-mail.
 */
export function WebHome({ url, user }: { url: string; user: UserProfile | null }) {
  const [state, setState] = useState<LoadState>(() => (navigator.onLine ? "loading" : "error"));
  const [attempt, setAttempt] = useState(0);
  const { accessToken } = useSession();
  const frame = useRef<HTMLIFrameElement>(null);
  const currentUser = useRef(bridgeUser(user));
  const bridge = useRef<ReturnType<typeof connectBridge> | null>(null);

  useEffect(() => {
    bridge.current = connectBridge({
      frame: () => frame.current,
      homeUrl: url,
      user: () => currentUser.current,
      accessToken,
    });
    return () => bridge.current?.disconnect();
  }, [url, accessToken]);

  useEffect(() => {
    // Entrou, saiu ou trocou de conta: a página atualiza o formulário na hora.
    currentUser.current = bridgeUser(user);
    bridge.current?.pushSession();
  }, [user]);

  useEffect(() => {
    if (state !== "loading") return;
    const timer = window.setTimeout(() => setState((s) => (s === "loading" ? "error" : s)), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [state, attempt]);

  useEffect(() => {
    // Voltou a conexão com a tela de erro aberta: tenta de novo sozinho.
    const online = () => setState((s) => (s === "error" ? "loading" : s));
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);

  return (
    <div className="webhome">
      {state !== "error" && (
        <iframe
          key={attempt}
          ref={frame}
          className="webhome__frame"
          src={url}
          title={t("web.title")}
          allow="autoplay; fullscreen; clipboard-write"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => {
            setState(navigator.onLine ? "ready" : "error");
            bridge.current?.pushSession();
          }}
        />
      )}

      {state === "loading" && (
        <div className="webhome__overlay" aria-busy="true">
          <BrandMark />
          <span className="spinner spinner--large" role="status" aria-label={t("common.loading")} />
        </div>
      )}

      {state === "error" && (
        <div className="webhome__overlay">
          <BrandMark />
          <p className="notice" role="alert">
            {t("error.offline")}
          </p>
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              setAttempt((n) => n + 1);
              setState("loading");
            }}
          >
            {t("common.retry")}
          </button>
        </div>
      )}
    </div>
  );
}
