import { useEffect, useState } from "react";
import { BrandMark } from "../components/BrandMark";
import { t } from "../i18n";

const LOAD_TIMEOUT_MS = 20_000;

type LoadState = "loading" | "ready" | "error";

/**
 * Página web como tela inicial (identity/content.json › homeUrl), em tela cheia.
 * A página roda na própria origem dela (ex.: o formulário de contato do site funciona igual no PC).
 * O voltar do Android navega no histórico da página (main.tsx usa window.history.back()).
 */
export function WebHome({ url }: { url: string }) {
  const [state, setState] = useState<LoadState>(() => (navigator.onLine ? "loading" : "error"));
  const [attempt, setAttempt] = useState(0);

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
          className="webhome__frame"
          src={url}
          title={t("web.title")}
          allow="autoplay; fullscreen; clipboard-write"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setState(navigator.onLine ? "ready" : "error")}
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
