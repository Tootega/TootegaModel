// Integração das rotas de contato, dono e dispositivos com D1 real (Miniflare).
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import app from "../src/index";
import type { Env } from "../src/env";
import { issueAccessToken } from "../src/auth/access-token";
import { ownerDeviceTokens } from "../src/contact/repository";
import { applyMigrations, testContext } from "./helpers";

let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let env: Env;
let ownerToken: string;
let userToken: string;

const OWNER_ID = "0193b6a0-0000-7000-8000-0000000000aa";
const USER_ID = "0193b6a0-0000-7000-8000-0000000000bb";

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const ctx = testContext();
  const response = await app.fetch(
    new Request(`http://localhost/api/v1${path}`, {
      method,
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.10", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    ctx,
  );
  await ctx.settle();
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const validContact = {
  name: "Maria Souza",
  email: "maria@exemplo.com",
  phone: "+55 (11) 98888-7777",
  company: "Agência Sol",
  interest: "Contratar modelo",
  subject: "Campanha de verão",
  message: "Olá! Gostaria de um orçamento para uma campanha.",
  preferredChannel: "whatsapp",
  consent: true,
  source: "models.tootega.com.br/#contato",
  locale: "pt-BR",
};

beforeAll(async () => {
  proxy = await getPlatformProxy<Env>({ configPath: join(import.meta.dirname, "..", "wrangler.jsonc"), persist: false });
  env = {
    ...proxy.env,
    JWT_SECRET: "segredo-de-teste-com-mais-de-32-caracteres",
    APP_SLUG: "app-teste",
    OWNER_EMAILS: "dono@exemplo.com",
    OWNER_PHONE: "+5511999998888",
    CONTACT_MAX_PER_HOUR: "3",
    FCM_SERVICE_ACCOUNT: undefined,
  };
  await applyMigrations(env.DB);
  const now = Date.now();
  for (const [id, email] of [
    [OWNER_ID, "dono@exemplo.com"],
    [USER_ID, "user@exemplo.com"],
  ]) {
    await env.DB.prepare("INSERT INTO users (id, email, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)")
      .bind(id, email, now)
      .run();
  }
  const config = { secret: env.JWT_SECRET, appSlug: env.APP_SLUG };
  ownerToken = (await issueAccessToken({ userId: OWNER_ID, isOwner: true }, config, 900)).token;
  userToken = (await issueAccessToken({ userId: USER_ID, isOwner: false }, config, 900)).token;
});

afterAll(async () => {
  await proxy?.dispose();
});

describe("POST /contact", () => {
  it("grava o contato com consentimento e hash do IP (nunca o IP puro)", async () => {
    const res = await call("POST", "/contact", validContact);
    expect(res.status).toBe(201);
    const row = await env.DB.prepare("SELECT * FROM contacts WHERE id = ?1").bind(res.json.id).first<Record<string, unknown>>();
    expect(row).toMatchObject({ name: "Maria Souza", interest: "Contratar modelo", status: "new", preferred_channel: "whatsapp" });
    expect(row?.consent_at).toBeTypeOf("number");
    expect(row?.ip_hash).toHaveLength(43);
    expect(JSON.stringify(row)).not.toContain("203.0.113.10");
  });

  it("exige e-mail ou telefone, mensagem mínima e consentimento", async () => {
    const { email: _e, phone: _p, ...semRetorno } = validContact;
    expect((await call("POST", "/contact", semRetorno)).status).toBe(400);
    expect((await call("POST", "/contact", { ...validContact, message: "oi" })).status).toBe(400);
    expect((await call("POST", "/contact", { ...validContact, consent: false })).status).toBe(400);
  });

  it("campo isca preenchido: responde sucesso falso e não grava", async () => {
    const before = await env.DB.prepare("SELECT COUNT(*) AS n FROM contacts").first<{ n: number }>();
    const res = await call("POST", "/contact", { ...validContact, website: "http://spam" }, { "CF-Connecting-IP": "198.51.100.7" });
    expect(res.status).toBe(201);
    const after = await env.DB.prepare("SELECT COUNT(*) AS n FROM contacts").first<{ n: number }>();
    expect(after?.n).toBe(before?.n);
  });

  it("limita envios por IP por hora (atômico no INSERT)", async () => {
    const ip = { "CF-Connecting-IP": "192.0.2.55" };
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await call("POST", "/contact", validContact, ip)).status);
    expect(results).toEqual([201, 201, 201, 429]);
  });

  it("vincula o usuário quando enviado logado", async () => {
    const res = await call("POST", "/contact", validContact, { ...auth(userToken), "CF-Connecting-IP": "192.0.2.99" });
    const row = await env.DB.prepare("SELECT user_id FROM contacts WHERE id = ?1").bind(res.json.id).first<{ user_id: string }>();
    expect(row?.user_id).toBe(USER_ID);
  });

  it("logado: grava o e-mail verificado da conta, não o digitado, e marca como verificado", async () => {
    const res = await call(
      "POST",
      "/contact",
      { ...validContact, email: "falso@exemplo.com" },
      { ...auth(userToken), "CF-Connecting-IP": "192.0.2.98" },
    );
    expect(res.status).toBe(201);
    const row = await env.DB.prepare("SELECT email FROM contacts WHERE id = ?1").bind(res.json.id).first<{ email: string }>();
    expect(row?.email).toBe("user@exemplo.com");

    const inbox = await call("GET", "/owner/contacts?limit=50", undefined, auth(ownerToken));
    const item = inbox.json.items.find((c: { id: string }) => c.id === res.json.id);
    expect(item.verified).toBe(true);
    expect(inbox.json.items.some((c: { verified: boolean }) => !c.verified)).toBe(true);
  });

  it("token inválido: aceita como visitante (sem vínculo nem verificação)", async () => {
    const res = await call("POST", "/contact", validContact, { ...auth("token.invalido.x"), "CF-Connecting-IP": "192.0.2.97" });
    expect(res.status).toBe(201);
    const row = await env.DB.prepare("SELECT user_id, email FROM contacts WHERE id = ?1")
      .bind(res.json.id)
      .first<{ user_id: string | null; email: string }>();
    expect(row).toEqual({ user_id: null, email: validContact.email });
  });
});

describe("área do dono", () => {
  it("só o dono acessa a caixa de entrada", async () => {
    expect((await call("GET", "/owner/contacts")).status).toBe(401);
    expect((await call("GET", "/owner/contacts", undefined, auth(userToken))).status).toBe(403);
    const res = await call("GET", "/owner/contacts", undefined, auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.json.items.length).toBeGreaterThan(0);
    expect(res.json.items[0]).toHaveProperty("message");
  });

  it("pagina por cursor sem repetir itens", async () => {
    const first = await call("GET", "/owner/contacts", undefined, auth(ownerToken));
    const total = (await env.DB.prepare("SELECT COUNT(*) AS n FROM contacts").first<{ n: number }>())?.n;
    expect(first.json.items).toHaveLength(total ?? -1);
    expect(first.json.nextCursor).toBeNull();
  });

  it("altera status com concorrência otimista (409 em versão antiga)", async () => {
    const [contact] = (await call("GET", "/owner/contacts?status=new", undefined, auth(ownerToken))).json.items;
    const ok = await call("PATCH", `/owner/contacts/${contact.id}`, { status: "read", version: contact.version }, auth(ownerToken));
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ status: "read", version: contact.version + 1 });
    const stale = await call("PATCH", `/owner/contacts/${contact.id}`, { status: "archived", version: contact.version }, auth(ownerToken));
    expect(stale.status).toBe(409);
  });

  it("telefone: valor inicial da identidade, depois do banco", async () => {
    const initial = await call("GET", "/owner/settings", undefined, auth(ownerToken));
    expect(initial.json).toEqual({ phone: "+5511999998888", phoneSource: "identity" });
    expect((await call("PUT", "/owner/settings", { phone: "11 99999" }, auth(ownerToken))).status).toBe(400);
    const changed = await call("PUT", "/owner/settings", { phone: "+5521988887777" }, auth(ownerToken));
    expect(changed.json).toEqual({ phone: "+5521988887777", phoneSource: "database" });
    expect((await call("PUT", "/owner/settings", { phone: "+5521988887777" }, auth(userToken))).status).toBe(403);
  });
});

describe("dispositivos", () => {
  it("registra token; só aparelhos de dono recebem o aviso de contato", async () => {
    const ownerDevice = "fcm-token-do-dono-0000000000000000000001";
    const userDevice = "fcm-token-do-usuario-00000000000000000002";
    expect((await call("PUT", "/devices", { token: ownerDevice, platform: "android" }, auth(ownerToken))).status).toBe(204);
    expect((await call("PUT", "/devices", { token: userDevice, platform: "ios" }, auth(userToken))).status).toBe(204);
    expect(await ownerDeviceTokens(env.DB)).toEqual([ownerDevice]);

    await call("DELETE", "/devices", { token: ownerDevice }, auth(ownerToken));
    expect(await ownerDeviceTokens(env.DB)).toEqual([]);
  });
});
