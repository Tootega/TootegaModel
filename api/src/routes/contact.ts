import { Hono } from "hono";
import { ContactRequest, type ContactCreated } from "@app/contracts";
import type { AppEnv } from "../env";
import { readJson } from "../lib/validate";
import { AppError } from "../lib/errors";
import { sha256Base64url } from "../lib/crypto";
import { verifyTurnstile } from "../lib/turnstile";
import { optionalClaims } from "../middleware/auth";
import { insertContact } from "../contact/repository";
import { findActiveUser } from "../auth/repository";
import { notifyOwners } from "../contact/notify";

/** IDs falsos para o robô que preenche o campo isca: parece sucesso, nada é gravado. */
const DECOY_ID = "00000000-0000-7000-8000-000000000000";

/** Nome da conta dentro dos limites da tabela contacts (2–120); fora disso vale o digitado. */
function accountName(value: string | null | undefined): string | undefined {
  const name = value?.trim().slice(0, 120);
  return name && name.length >= 2 ? name : undefined;
}

/**
 * POST /api/v1/contact — público (site no PC, no celular e app). Com `Authorization: Bearer` válido
 * (página aberta dentro do app), o contato fica vinculado à conta e usa o e-mail verificado dela.
 * Camadas anti-spam: campo isca, Turnstile (se configurado), limite por IP/hora no próprio INSERT.
 */
export const contactRoutes = new Hono<AppEnv>().post("/", async (c) => {
  const body = await readJson(c, ContactRequest);

  if (body.website) return c.json({ id: DECOY_ID } satisfies ContactCreated, 201);

  const ip = c.req.header("CF-Connecting-IP") ?? null;
  if (c.env.TURNSTILE_SECRET_KEY) {
    const human = await verifyTurnstile(c.env.TURNSTILE_SECRET_KEY, body.turnstileToken, ip);
    if (!human) throw new AppError(400, "bad_request", "Verificação anti-robô falhou. Recarregue a página e tente novamente.");
  }

  // IP nunca é gravado puro: hash com sal secreto (LGPD), só para limitar abuso.
  const ipHash = await sha256Base64url(`${ip ?? "unknown"}|${c.env.JWT_SECRET}`);
  const cf = (c.req.raw as Request & { cf?: { country?: string } }).cf;

  // Enviado de dentro do app (usuário logado): vale o e-mail verificado da conta, não o digitado.
  const claims = await optionalClaims(c);
  const account = claims ? await findActiveUser(c.env.DB, claims.userId) : null;
  const name = accountName(account?.name) ?? body.name;

  const id = await insertContact(
    c.env.DB,
    {
      ...body,
      name,
      email: account?.email ?? body.email,
      country: typeof cf?.country === "string" && cf.country.length === 2 ? cf.country : null,
      userId: account ? account.id : null,
      ipHash,
      userAgent: c.req.header("User-Agent")?.slice(0, 300) ?? null,
    },
    Number(c.env.CONTACT_MAX_PER_HOUR) || 5,
  );
  if (!id) throw new AppError(429, "rate_limited", "Muitos envios em pouco tempo. Tente novamente mais tarde.");

  c.executionCtx.waitUntil(
    notifyOwners(c.env, { id, name, interest: body.interest, subject: body.subject, message: body.message }),
  );
  return c.json({ id } satisfies ContactCreated, 201);
});
