import { useCallback, useState } from "react";
import type { UserProfile } from "@app/contracts";
import { identity } from "../generated/identity";
import { useSession } from "../auth/session";
import { availableProviders } from "../platform";
import { BrandMark } from "../components/BrandMark";
import { t } from "../i18n";
import { OwnerPanel } from "./owner/OwnerPanel";
import { OwnerAlerts } from "./owner/OwnerAlerts";
import { WebHome } from "./WebHome";
import { AppMenu } from "./AppMenu";

function initials(user: UserProfile): string {
  const source = user.name ?? user.email ?? "?";
  return source
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

/** Tela inicial. `user = null` = visitante (identity/auth.json › loginRequired = false). */
export function HomeScreen({ user }: { user: UserProfile | null }) {
  // Contato a abrir na área do dono (toque no aviso); objeto novo a cada toque para reabrir o menu.
  const [focus, setFocus] = useState<{ contactId: string } | null>(null);
  const openContact = useCallback((contactId: string) => setFocus({ contactId }), []);
  const alerts = user?.isOwner ? <OwnerAlerts onOpen={openContact} /> : null;

  // Página web configurada como tela inicial: ocupa a tela toda, com menu discreto por cima.
  if (identity.content.homeUrl) {
    return (
      <>
        <WebHome url={identity.content.homeUrl} user={user} />
        <AppMenu user={user} focus={focus} />
        {alerts}
      </>
    );
  }
  return (
    <>
      <DefaultHome user={user} focusId={focus?.contactId ?? null} />
      {alerts}
    </>
  );
}

function DefaultHome({ user, focusId }: { user: UserProfile | null; focusId: string | null }) {
  const { signOut, showLogin } = useSession();
  const [leaving, setLeaving] = useState(false);
  // Visitante só vê "Entrar" se houver algum provedor configurado nesta plataforma.
  const canSignIn = !user && availableProviders().length > 0;

  return (
    <div className="screen">
      <header className="topbar">
        <span className="topbar__title">{identity.shortName}</span>
        {user && (
          <button
            type="button"
            className="button button--ghost"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOut();
            }}
          >
            {t("home.signOut")}
          </button>
        )}
        {canSignIn && (
          <button type="button" className="button button--ghost" onClick={showLogin}>
            {t("home.signIn")}
          </button>
        )}
      </header>

      <main className="home">
        {user ? (
          <section className="card profile">
            {user.avatarUrl ? (
              <img className="avatar" src={user.avatarUrl} alt="" referrerPolicy="no-referrer" width={56} height={56} />
            ) : (
              <span className="avatar avatar--initials" aria-hidden="true">
                {initials(user)}
              </span>
            )}
            <div>
              <h1 className="profile__greeting">
                {user.name ? t("home.greeting", { name: user.name.split(" ")[0]! }) : t("home.greetingNoName")}
              </h1>
              {user.email && <p className="profile__email">{user.email}</p>}
            </div>
          </section>
        ) : (
          <section className="card profile">
            <BrandMark size={56} />
            <div>
              <h1 className="profile__greeting">{t("home.welcome")}</h1>
              <p className="profile__email">{identity.name}</p>
            </div>
          </section>
        )}
        <p className="home__intro">{user ? t("home.intro") : t("home.guestIntro")}</p>
        {user?.isOwner && <OwnerPanel focusId={focusId} />}
      </main>
    </div>
  );
}
