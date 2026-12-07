import { useEffect, useState } from "react";
import { useSession } from "../../auth/session";
import { enablePush, pushAvailable, pushPermission, type PushPermission } from "../../push/push";
import { t } from "../../i18n";

/**
 * Pede a permissão só depois de explicar o benefício (diretriz das lojas). Com a permissão já dada,
 * o registro do aparelho é feito por OwnerAlerts em qualquer tela.
 */
export function PushCard() {
  const { request } = useSession();
  const [permission, setPermission] = useState<PushPermission | "loading">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void pushPermission()
      .catch(() => "unavailable" as const)
      .then((current) => active && setPermission(current));
    return () => {
      active = false;
    };
  }, []);

  if (!pushAvailable) {
    return (
      <section className="card owner-card">
        <h2 className="card__title">{t("push.title")}</h2>
        <p className="muted">{t("push.webOnly")}</p>
      </section>
    );
  }
  if (permission === "loading") return null;

  return (
    <section className="card owner-card">
      <h2 className="card__title">{t("push.title")}</h2>
      {permission === "granted" && <p className="muted">{t("push.enabled")}</p>}
      {permission === "denied" && <p className="muted">{t("push.denied")}</p>}
      {permission === "prompt" && (
        <>
          <p className="muted">{t("push.explain")}</p>
          <button
            type="button"
            className="button button--primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setPermission(await enablePush(request).catch(() => "denied" as const));
              setBusy(false);
            }}
          >
            {t("push.enable")}
          </button>
        </>
      )}
    </section>
  );
}
