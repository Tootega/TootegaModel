// Gera os arquivos de identidade consumidos pelo shell (front-end embutido).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { IDENTITY_DIR, ROOT } from "../load.mjs";
import { writeGenerated } from "../write.mjs";

const SHELL = join(ROOT, "apps", "shell");
const HEADER = "// GERADO por `npm run configure` a partir de identity/*.json — não edite à mão.\n";

export function writeShellIdentity({ app, auth, push, content, derived }) {
  const identity = {
    name: app.name,
    shortName: app.shortName,
    appId: app.appId,
    version: app.version,
    locale: app.locale,
    apiBaseUrl: derived.apiBaseUrl,
    auth: {
      loginRequired: auth.loginRequired,
      google: {
        enabled: auth.google.enabled,
        webClientId: auth.google.webClientId,
        iosClientId: auth.google.iosClientId,
      },
      apple: { enabled: auth.apple.enabled },
    },
    push: { enabled: push.enabled && Boolean(push.firebaseProjectId) },
    content: { homeUrl: content.homeUrl },
  };
  const source = `${HEADER}export const identity = ${JSON.stringify(identity, null, 2)} as const;\n`;
  return writeGenerated(join(SHELL, "src", "generated", "identity.ts"), source);
}

/** Configuração do Capacitor (JSON gerado: o CLI lê direto, sem transpilar TS). */
export function writeCapacitorConfig({ app, auth, brand }) {
  const config = {
    appId: app.appId,
    appName: app.shortName,
    webDir: "dist",
    loggingBehavior: "debug",
    android: { allowMixedContent: false, captureInput: true, backgroundColor: brand.splashBackground.light },
    ios: { contentInset: "never", backgroundColor: brand.splashBackground.light, limitsNavigationsToAppBoundDomains: false },
    plugins: {
      SocialLogin: {
        // Provedores desligados não entram no binário (menos SDKs, menos rastreadores).
        providers: { google: auth.google.enabled, apple: auth.apple.enabled, facebook: false, twitter: false },
        logLevel: 1,
      },
    },
    // Evita colisão de identidade de pacote SwiftPM do Firebase (recomendação do plugin de push).
    experimental: {
      ios: { spm: { packageOptions: { "@capacitor-firebase/messaging": { symlink: true } } } },
    },
  };
  return writeGenerated(join(SHELL, "capacitor.config.json"), JSON.stringify(config, null, 2) + "\n");
}

export function writeShellBrandCss({ brand }) {
  const palette = (p) =>
    [
      `  --color-bg: ${p.background};`,
      `  --color-surface: ${p.surface};`,
      `  --color-text: ${p.text};`,
      `  --color-text-muted: ${p.textMuted};`,
      `  --color-border: ${p.border};`,
    ].join("\n");

  const css = `/* GERADO por \`npm run configure\` a partir de identity/brand.json — não edite à mão. */
:root {
  color-scheme: light dark;
  --color-primary: ${brand.colors.primary};
  --color-on-primary: ${brand.colors.onPrimary};
${palette(brand.colors.light)}
  --font-family: ${brand.fontFamily};
  --radius: ${brand.radius};
}

@media (prefers-color-scheme: dark) {
  :root {
${palette(brand.colors.dark).replaceAll("  --", "    --")}
  }
}
`;
  return writeGenerated(join(SHELL, "src", "generated", "brand.css"), css);
}

/** Cabeçalhos HTTP da versão web (Workers Static Assets lê `_headers` na raiz do build). */
function webHeaders({ derived, content }) {
  const homeOrigin = content.homeUrl ? new URL(content.homeUrl).origin : "";
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data: https:",
    `connect-src 'self' ${derived.apiBaseUrl} https://accounts.google.com`.replace(/\s+/g, " ").trim(),
    `frame-src https://accounts.google.com ${homeOrigin}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  return `# GERADO por \`npm run configure\` — não edite à mão.
/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=63072000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Cross-Origin-Opener-Policy: same-origin-allow-popups

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/index.html
  Cache-Control: no-cache
`;
}

export function writeShellPublicAssets(identity) {
  const { app, brand } = identity;
  const logo = readFileSync(join(IDENTITY_DIR, "assets", "logo.svg"));
  const manifest = {
    name: app.name,
    short_name: app.shortName,
    description: app.description,
    lang: app.locale,
    start_url: "/",
    display: "standalone",
    background_color: brand.splashBackground.light,
    theme_color: brand.colors.primary,
    icons: [{ src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }],
  };
  return [
    writeGenerated(join(SHELL, "public", "brand", "logo.svg"), logo),
    writeGenerated(join(SHELL, "public", "manifest.webmanifest"), JSON.stringify(manifest, null, 2) + "\n"),
    writeGenerated(join(SHELL, "public", "_headers"), webHeaders(identity)),
  ];
}
