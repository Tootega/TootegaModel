import { useEffect, useState } from "react";
import type { UserProfile } from "@app/contracts";
import { useSession } from "../auth/session";
import { availableProviders } from "../platform";
import { t } from "../i18n";
import { OwnerPanel } from "./owner/OwnerPanel";

/**
 * Menu discreto sobre a página web (homeUrl): entrar, área do dono e sair.
 * Não aparece quando não há nada a oferecer (visitante sem provedor de login configurado).
 */
export function AppMenu({ user, focus }: { user: UserProfile | null; focus: { contactId: string } | null }) {
  const { signOut, showLogin } = useSession();
  const [open, setOpen] = useState(false);
  // Toque num aviso de contato: abre a área do dono já no contato.
  useEffect(() => {
    if (focus) setOpen(true);
  }, [focus]);
  const canSignIn = !user && availableProviders().length > 0;
  if (!user && !canSignIn) return null;

  return (
    <>
      <button
        type="button"
        className="app-menu__fab"
        aria-label={t("menu.open")}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <img src="/brand/logo.svg" alt="" width={22} height={22} />
      </button>

      {open && (
        <div className="app-menu__sheet" role="dialog" aria-modal="true" aria-label={t("menu.open")}>
          <div className="app-menu__bar">
            <button type="button" className="button button--ghost" onClick={() => setOpen(false)}>
              {t("menu.close")}
            </button>
            {user ? (
              <button type="button" className="button button--ghost" onClick={() => void signOut()}>
                {t("home.signOut")}
              </button>
            ) : (
              <button type="button" className="button button--primary" onClick={showLogin}>
                {t("home.signIn")}
              </button>
            )}
          </div>
          <div className="app-menu__content">
            {user?.isOwner ? <OwnerPanel focusId={focus?.contactId ?? null} /> : user && <p className="muted">{user.email ?? user.name}</p>}
          </div>
        </div>
      )}
    </>
  );
}
