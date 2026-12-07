import { useState } from "react";
import { identity } from "../generated/identity";
import { availableProviders, type LoginProvider } from "../platform";
import { useSession } from "../auth/session";
import { LoginCancelledError } from "../auth/social";
import { ApiError } from "../api/client";
import { BrandMark } from "../components/BrandMark";
import { ProviderButton } from "../components/ProviderButtons";
import { t, type TextKey } from "../i18n";

function errorText(error: unknown): TextKey {
  if (error instanceof ApiError) {
    if (error.code === "network") return "error.offline";
    if (error.code === "limit_exceeded") return "error.limit";
  }
  return "login.failed";
}

export function LoginScreen({ notice }: { notice?: "sessionExpired" }) {
  const { signIn, loginRequired, cancelLogin } = useSession();
  const [busy, setBusy] = useState<LoginProvider | null>(null);
  const [message, setMessage] = useState<TextKey | null>(notice === "sessionExpired" ? "error.sessionExpired" : null);
  const providers = availableProviders();

  async function handle(provider: LoginProvider) {
    setBusy(provider);
    setMessage(null);
    try {
      await signIn(provider);
    } catch (error) {
      if (!(error instanceof LoginCancelledError)) setMessage(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="screen screen--center login">
      <header className="login__header">
        <BrandMark />
        <h1 className="login__title">{identity.name}</h1>
        <p className="login__subtitle">{t("login.subtitle")}</p>
      </header>

      <section className="login__actions" aria-label={t("login.subtitle")}>
        {providers.length === 0 && <p className="notice">{t("login.noProvider")}</p>}
        {providers.map((provider) => (
          <ProviderButton
            key={provider}
            provider={provider}
            busy={busy === provider}
            disabled={busy !== null}
            onClick={() => void handle(provider)}
          />
        ))}
        <p className="notice notice--error" role="alert" aria-live="assertive">
          {message ? t(message) : ""}
        </p>
        {!loginRequired && (
          <button type="button" className="button button--ghost" disabled={busy !== null} onClick={cancelLogin}>
            {t("login.notNow")}
          </button>
        )}
      </section>

      <footer className="login__legal">{t("login.legal")}</footer>
    </main>
  );
}
