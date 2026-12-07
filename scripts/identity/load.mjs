// Carrega, valida e deriva a identidade do app a partir de identity/*.json.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const ROOT = join(import.meta.dirname, "..", "..");
export const IDENTITY_DIR = join(ROOT, "identity");

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "cor deve ser #RRGGBB");
const optionalText = z.string().trim().default("");

const AppSchema = z.object({
  name: z.string().trim().min(1).max(50),
  shortName: z.string().trim().min(1).max(30),
  description: z.string().trim().max(300).default(""),
  appId: z
    .string()
    .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/, "appId deve ser reverse-DNS minúsculo, ex.: com.empresa.app"),
  slug: z.string().regex(/^[a-z0-9]([a-z0-9-]{0,40}[a-z0-9])?$/, "slug: minúsculas, números e hífen"),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "version deve ser semver X.Y.Z"),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  urlScheme: z.string().regex(/^[a-z][a-z0-9+.-]*$/, "urlScheme inválido"),
});

const Palette = z.object({
  background: hexColor,
  surface: hexColor,
  text: hexColor,
  textMuted: hexColor,
  border: hexColor,
});

const BrandSchema = z.object({
  colors: z.object({ primary: hexColor, onPrimary: hexColor, light: Palette, dark: Palette }),
  splashBackground: z.object({ light: hexColor, dark: hexColor }),
  fontFamily: z.string().min(1),
  radius: z.string().regex(/^\d+(px|rem)$/),
});

const CloudflareSchema = z.object({
  accountId: optionalText,
  workerName: z.string().regex(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/),
  workersDevSubdomain: optionalText,
  customDomain: optionalText,
  d1: z.object({ name: z.string().min(1), id: optionalText }),
  extraAllowedOrigins: z.array(z.url()).default([]),
  compatibilityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const AuthSchema = z.object({
  /** false = o app abre direto (visitante); o login fica opcional (ex.: só o dono entra). */
  loginRequired: z.boolean().default(true),
  google: z.object({ enabled: z.boolean(), webClientId: optionalText, iosClientId: optionalText }),
  apple: z.object({ enabled: z.boolean(), servicesId: optionalText }),
  session: z.object({
    accessTokenTtlSeconds: z.number().int().min(60).max(3600),
    refreshTokenTtlDays: z.number().int().min(1).max(365),
  }),
});

const StoresSchema = z.object({
  ios: z.object({ teamId: optionalText, deploymentTarget: z.string().regex(/^\d+\.\d+$/) }),
  android: z.object({ allowBackup: z.boolean() }),
});

const OwnerSchema = z.object({
  name: optionalText,
  /** E-mails (login Google/Apple) com papel de dono: recebem contatos e push. */
  emails: z.array(z.email().transform((e) => e.toLowerCase())).max(20).default([]),
  /** Telefone do dono, E.164. Obrigatório em produção; valor inicial — o dono pode trocar no app (fica no banco). */
  phone: z.union([z.literal(""), z.string().regex(/^\+[1-9]\d{7,14}$/, "phone deve estar em E.164, ex.: +5511999998888")]),
});

const PushSchema = z.object({
  enabled: z.boolean(),
  firebaseProjectId: optionalText,
});

const ContactSchema = z.object({
  maxPerIpPerHour: z.number().int().min(1).max(100),
  turnstileSiteKey: optionalText,
});

const ContentSchema = z.object({
  /** Página web exibida como tela inicial do app (tela cheia). Vazio = tela inicial padrão. */
  homeUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ })]).default(""),
});

const TemplateMarkerSchema = z.object({ mode: z.enum(["template", "production"]) }).loose();

/** Arquivos de configuração do Firebase (fornecidos pelo console; ficam em identity/firebase/). */
export const FIREBASE_ANDROID_CONFIG = join(IDENTITY_DIR, "firebase", "google-services.json");
export const FIREBASE_IOS_CONFIG = join(IDENTITY_DIR, "firebase", "GoogleService-Info.plist");

function readJson(file, schema) {
  const path = join(IDENTITY_DIR, file);
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`identity/${file}: não foi possível ler (${error.message})`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(raiz)"}: ${i.message}`).join("\n");
    throw new Error(`identity/${file} inválido:\n${issues}`);
  }
  return parsed.data;
}

/** Converte o client ID do Google iOS no URL scheme invertido exigido pelo SDK. */
export function googleReversedClientId(iosClientId) {
  return iosClientId ? iosClientId.split(".").reverse().join(".") : "";
}

export function loadIdentity() {
  const app = readJson("app.json", AppSchema);
  const brand = readJson("brand.json", BrandSchema);
  const cloudflare = readJson("cloudflare.json", CloudflareSchema);
  const auth = readJson("auth.json", AuthSchema);
  const stores = readJson("stores.json", StoresSchema);
  const owner = readJson("owner.json", OwnerSchema);
  const push = readJson("push.json", PushSchema);
  const contact = readJson("contact.json", ContactSchema);
  const content = readJson("content.json", ContentSchema);
  const { mode } = readJson("template.json", TemplateMarkerSchema);

  // Em produção o dono é obrigatório: sem ele ninguém recebe os contatos.
  if (mode === "production") {
    const missing = [];
    if (!owner.phone) missing.push("phone");
    if (owner.emails.length === 0) missing.push("emails");
    if (missing.length > 0) {
      throw new Error(`identity/owner.json inválido:\n  - obrigatório em produção: ${missing.join(", ")}`);
    }
  }

  const webOrigin = cloudflare.customDomain
    ? `https://${cloudflare.customDomain}`
    : cloudflare.workersDevSubdomain
      ? `https://${cloudflare.workerName}.${cloudflare.workersDevSubdomain}.workers.dev`
      : "";

  const derived = {
    /** URL absoluta da API usada pelo app nativo (na web, mesma origem). */
    apiBaseUrl: webOrigin,
    allowedOrigins: [
      "capacitor://localhost",
      "https://localhost",
      "http://localhost:5173",
      ...(webOrigin ? [webOrigin] : []),
      ...cloudflare.extraAllowedOrigins,
    ],
    googleClientIds: [auth.google.webClientId, auth.google.iosClientId].filter(Boolean),
    appleAudiences: [app.appId, auth.apple.servicesId].filter(Boolean),
    googleReversedClientId: googleReversedClientId(auth.google.iosClientId),
  };

  return { app, brand, cloudflare, auth, stores, owner, push, contact, content, mode, derived };
}

/** Avisos de configuração incompleta (não bloqueiam o desenvolvimento local). */
export function identityWarnings({ cloudflare, auth, stores, owner, push, derived }) {
  const warnings = [];
  if (!owner.phone) warnings.push("owner.json: phone vazio — obrigatório em produção (E.164, ex.: +5511999998888).");
  if (owner.emails.length === 0)
    warnings.push("owner.json: emails vazio — ninguém terá papel de dono (contatos e push).");
  if (push.enabled && !push.firebaseProjectId)
    warnings.push("push.json: firebaseProjectId vazio — o push ao dono não será enviado.");
  if (push.enabled && (!existsSync(FIREBASE_ANDROID_CONFIG) || !existsSync(FIREBASE_IOS_CONFIG)))
    warnings.push(
      "identity/firebase/: falta google-services.json e/ou GoogleService-Info.plist — o app não registra push.",
    );
  if (!derived.apiBaseUrl)
    warnings.push("cloudflare.json: defina customDomain ou workersDevSubdomain — o app nativo precisa da URL da API.");
  if (!cloudflare.d1.id) warnings.push("cloudflare.json: d1.id vazio — rode `npx wrangler d1 create <nome>` e preencha.");
  if (auth.google.enabled && !auth.google.webClientId)
    warnings.push("auth.json: google.webClientId vazio — login Google não funcionará.");
  if (auth.google.enabled && !auth.google.iosClientId)
    warnings.push("auth.json: google.iosClientId vazio — login Google no iOS não funcionará.");
  if (auth.apple.enabled && !stores.ios.teamId)
    warnings.push("stores.json: ios.teamId vazio — necessário para assinar o app iOS.");
  return warnings;
}
