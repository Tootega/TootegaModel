import { useSession } from "./auth/session";
import { BrandMark } from "./components/BrandMark";
import { HomeScreen } from "./screens/HomeScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { t } from "./i18n";

export function App() {
  const { state, retry } = useSession();

  switch (state.status) {
    case "loading":
      return (
        <main className="screen screen--center" aria-busy="true">
          <BrandMark />
          <span className="spinner spinner--large" role="status" aria-label={t("common.loading")} />
        </main>
      );
    case "offline":
      return (
        <main className="screen screen--center">
          <BrandMark />
          <p className="notice" role="alert">
            {t("error.offline")}
          </p>
          <button type="button" className="button button--primary" onClick={retry}>
            {t("common.retry")}
          </button>
        </main>
      );
    case "signedOut":
      return <LoginScreen notice={state.notice} />;
    case "guest":
      return <HomeScreen user={null} />;
    case "signedIn":
      return <HomeScreen user={state.user} />;
  }
}
