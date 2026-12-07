import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AuthSession, UserProfile, type AppleLoginRequest, type GoogleLoginRequest } from "@app/contracts";
import { ApiError, apiRequest, type RequestOptions } from "../api/client";
import { clearRefreshToken, readRefreshToken, saveRefreshToken } from "./token-store";
import { signInWithApple, signInWithGoogle, signOutProviders } from "./social";
import { disablePushForThisDevice } from "../push/push";
import type { LoginProvider } from "../platform";
import { identity } from "../generated/identity";
import type { z } from "zod";

/** Renova o access token quando faltar menos que isto para expirar. */
const REFRESH_MARGIN_MS = 60_000;

/** identity/auth.json › loginRequired: false = o app abre direto, sem exigir login. */
const LOGIN_REQUIRED = identity.auth.loginRequired;

type Notice = "sessionExpired";

/** Estado sem sessão: tela de login (login obrigatório) ou visitante (login opcional). */
const withoutSession = (notice?: Notice): SessionState =>
  LOGIN_REQUIRED
    ? notice
      ? { status: "signedOut", notice }
      : { status: "signedOut" }
    : notice
      ? { status: "guest", notice }
      : { status: "guest" };

export type SessionState =
  | { status: "loading" }
  | { status: "signedOut"; notice?: Notice }
  | { status: "guest"; notice?: Notice }
  | { status: "offline" }
  | { status: "signedIn"; user: UserProfile };

interface SessionApi {
  state: SessionState;
  signIn(provider: LoginProvider): Promise<void>;
  signOut(): Promise<void>;
  retry(): void;
  /** Login opcional: abre a tela de login a partir do modo visitante (e volta com cancelLogin). */
  showLogin(): void;
  cancelLogin(): void;
  loginRequired: boolean;
  /** Access token válido (renova se estiver perto de expirar). Uso restrito: ponte com a página web. */
  accessToken(): Promise<string>;
  /** Cliente autenticado para telas e módulos: injeta token e renova sozinho. */
  request<T>(path: string, schema: z.ZodType<T> | null, options?: Omit<RequestOptions, "accessToken">): Promise<T>;
}

const SessionContext = createContext<SessionApi | null>(null);

export function useSession(): SessionApi {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession fora de <SessionProvider>.");
  return value;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const access = useRef<{ token: string; expiresAt: number } | null>(null);
  const refreshing = useRef<Promise<string> | null>(null);

  const adopt = useCallback(async (session: AuthSession) => {
    await saveRefreshToken(session.refreshToken);
    access.current = { token: session.accessToken, expiresAt: session.accessTokenExpiresAt };
    setState({ status: "signedIn", user: session.user });
  }, []);

  const endLocally = useCallback(async (notice?: Notice) => {
    access.current = null;
    await clearRefreshToken();
    setState(withoutSession(notice));
  }, []);

  /** Uma única renovação por vez: chamadas concorrentes aguardam a mesma promessa (evita falso "reuso"). */
  const refresh = useCallback((): Promise<string> => {
    refreshing.current ??= (async () => {
      try {
        const refreshToken = await readRefreshToken();
        if (!refreshToken) throw new ApiError(401, "session_expired", "Sem sessão.");
        const session = await apiRequest("/auth/refresh", AuthSession, { method: "POST", body: { refreshToken } });
        await adopt(session);
        return session.accessToken;
      } finally {
        refreshing.current = null;
      }
    })();
    return refreshing.current;
  }, [adopt]);

  const restore = useCallback(async () => {
    setState({ status: "loading" });
    if (!(await readRefreshToken())) {
      setState(withoutSession());
      return;
    }
    try {
      await refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === "network") {
        // Login opcional: sem rede o app continua utilizável como visitante.
        setState(LOGIN_REQUIRED ? { status: "offline" } : { status: "guest" });
      } else await endLocally("sessionExpired");
    }
  }, [refresh, endLocally]);

  useEffect(() => {
    void restore();
  }, [restore]);

  const signIn = useCallback(
    async (provider: LoginProvider) => {
      const session =
        provider === "google"
          ? await apiRequest<AuthSession>("/auth/google", AuthSession, {
              method: "POST",
              body: (await signInWithGoogle()) satisfies GoogleLoginRequest,
            })
          : await apiRequest<AuthSession>("/auth/apple", AuthSession, {
              method: "POST",
              body: (await signInWithApple()) satisfies AppleLoginRequest,
            });
      await adopt(session);
    },
    [adopt],
  );

  const accessToken = useCallback(async (): Promise<string> => {
    const current = access.current;
    return current && current.expiresAt - Date.now() > REFRESH_MARGIN_MS ? current.token : refresh();
  }, [refresh]);

  const request = useCallback(
    async <T,>(path: string, schema: z.ZodType<T> | null, options: Omit<RequestOptions, "accessToken"> = {}) => {
      const token = await accessToken();
      try {
        return await apiRequest(path, schema, { ...options, accessToken: token });
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        try {
          return await apiRequest(path, schema, { ...options, accessToken: await refresh() });
        } catch (retryError) {
          if (retryError instanceof ApiError && retryError.status === 401) await endLocally("sessionExpired");
          throw retryError;
        }
      }
    },
    [accessToken, refresh, endLocally],
  );

  const signOut = useCallback(async () => {
    // O aparelho para de receber avisos desta conta (precisa do token ainda válido).
    await disablePushForThisDevice(request);
    const refreshToken = await readRefreshToken();
    // Revoga no servidor em segundo plano; a saída local nunca depende da rede.
    if (refreshToken) void apiRequest("/auth/logout", null, { method: "POST", body: { refreshToken } }).catch(() => {});
    void signOutProviders();
    await endLocally();
  }, [request, endLocally]);

  const value = useMemo<SessionApi>(
    () => ({
      state,
      signIn,
      signOut,
      retry: () => void restore(),
      request,
      accessToken,
      showLogin: () => setState({ status: "signedOut" }),
      cancelLogin: () => setState(withoutSession()),
      loginRequired: LOGIN_REQUIRED,
    }),
    [state, signIn, signOut, restore, request, accessToken],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
