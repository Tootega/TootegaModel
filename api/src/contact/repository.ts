import type { Contact, ContactStatus, OwnerSettings, PushPlatform } from "@app/contracts";
import { uuidv7 } from "../lib/crypto";

/** Regras: skill d1-dml (prepared statements, colunas explícitas, keyset, escrita condicional). */

const HOUR_MS = 60 * 60 * 1000;
const OWNER_PHONE_KEY = "owner.phone";

export interface NewContact {
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  interest?: string;
  subject?: string;
  message: string;
  preferredChannel?: "email" | "phone" | "whatsapp";
  source?: string;
  locale?: string;
  country: string | null;
  userId: string | null;
  ipHash: string;
  userAgent: string | null;
}

/**
 * Grava o contato somente se o IP ainda está abaixo do limite da última hora.
 * Contagem e inserção no MESMO statement: atômico, 1 round-trip, sem corrida.
 * Retorna o id ou null quando o limite foi atingido.
 */
export async function insertContact(
  db: D1Database,
  input: NewContact,
  maxPerHour: number,
  now = Date.now(),
): Promise<string | null> {
  const id = uuidv7(now);
  const result = await db
    .prepare(
      `INSERT INTO contacts
         (id, name, email, phone, company, interest, subject, message, preferred_channel,
          consent_at, source, locale, country, user_id, ip_hash, user_agent, created_at, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?10, ?10
       WHERE (SELECT COUNT(*) FROM contacts WHERE ip_hash = ?15 AND created_at > ?17) < ?18`,
    )
    .bind(
      id,
      input.name,
      input.email ?? null,
      input.phone ?? null,
      input.company ?? null,
      input.interest ?? null,
      input.subject ?? null,
      input.message,
      input.preferredChannel ?? null,
      now,
      input.source ?? null,
      input.locale ?? null,
      input.country,
      input.userId,
      input.ipHash,
      input.userAgent,
      now - HOUR_MS,
      maxPerHour,
    )
    .run();
  return result.meta.changes === 1 ? id : null;
}

export async function markNotified(db: D1Database, id: string, now = Date.now()): Promise<void> {
  await db.prepare(`UPDATE contacts SET notified_at = ?1 WHERE id = ?2`).bind(now, id).run();
}

interface ContactRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  interest: string | null;
  subject: string | null;
  message: string;
  preferred_channel: Contact["preferredChannel"];
  source: string | null;
  locale: string | null;
  country: string | null;
  status: ContactStatus;
  verified: number;
  notified_at: number | null;
  created_at: number;
  version: number;
}

const CONTACT_COLUMNS = `id, name, email, phone, company, interest, subject, message, preferred_channel,
  source, locale, country, status, (user_id IS NOT NULL) AS verified, notified_at, created_at, version`;

const toContact = (r: ContactRow): Contact => ({
  id: r.id,
  name: r.name,
  email: r.email,
  phone: r.phone,
  company: r.company,
  interest: r.interest,
  subject: r.subject,
  message: r.message,
  preferredChannel: r.preferred_channel,
  source: r.source,
  locale: r.locale,
  country: r.country,
  status: r.status,
  verified: r.verified === 1,
  notifiedAt: r.notified_at,
  createdAt: r.created_at,
  version: r.version,
});

export interface ContactCursor {
  createdAt: number;
  id: string;
}

export function encodeCursor(c: ContactCursor): string {
  return btoa(`${c.createdAt}|${c.id}`);
}

export function decodeCursor(value: string | undefined): ContactCursor | null {
  if (!value) return null;
  try {
    const [createdAt, id] = atob(value).split("|");
    const n = Number(createdAt);
    return Number.isFinite(n) && id?.length === 36 ? { createdAt: n, id } : null;
  } catch {
    return null;
  }
}

/** Caixa de entrada do dono: mais recentes primeiro, paginação keyset (sem OFFSET). */
export async function listContacts(
  db: D1Database,
  options: { status?: ContactStatus; cursor: ContactCursor | null; limit: number },
): Promise<{ items: Contact[]; nextCursor: string | null }> {
  const take = options.limit + 1; // um a mais para saber se há próxima página
  const cursorClause = options.cursor ? `AND (created_at, id) < (?2, ?3)` : "";
  const statusClause = options.status ? `AND status = ?1` : "";
  const sql = `SELECT ${CONTACT_COLUMNS} FROM contacts
     WHERE deleted_at IS NULL ${statusClause} ${cursorClause}
     ORDER BY created_at DESC, id DESC
     LIMIT ?4`;
  const { results } = await db
    .prepare(sql)
    .bind(options.status ?? null, options.cursor?.createdAt ?? null, options.cursor?.id ?? null, take)
    .all<ContactRow>();

  const page = results.slice(0, options.limit).map(toContact);
  const last = page.at(-1);
  const nextCursor = results.length > options.limit && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null;
  return { items: page, nextCursor };
}

/** Atualiza status com concorrência otimista. Retorna o contato atualizado ou null (conflito/inexistente). */
export async function updateContactStatus(
  db: D1Database,
  id: string,
  status: ContactStatus,
  version: number,
  userId: string,
  now = Date.now(),
): Promise<Contact | null> {
  const row = await db
    .prepare(
      `UPDATE contacts SET status = ?1, version = version + 1, updated_at = ?2, updated_by = ?3
       WHERE id = ?4 AND version = ?5 AND deleted_at IS NULL
       RETURNING ${CONTACT_COLUMNS}`,
    )
    .bind(status, now, userId, id, version)
    .first<ContactRow>();
  return row ? toContact(row) : null;
}

export async function findContactVersion(db: D1Database, id: string): Promise<number | null> {
  const row = await db
    .prepare(`SELECT version FROM contacts WHERE id = ?1 AND deleted_at IS NULL`)
    .bind(id)
    .first<{ version: number }>();
  return row?.version ?? null;
}

/* ---------------- Configurações do dono ---------------- */

export async function getOwnerSettings(db: D1Database, identityPhone: string): Promise<OwnerSettings> {
  const row = await db
    .prepare(`SELECT value FROM app_settings WHERE key = ?1`)
    .bind(OWNER_PHONE_KEY)
    .first<{ value: string }>();
  if (row) return { phone: row.value, phoneSource: "database" };
  if (identityPhone) return { phone: identityPhone, phoneSource: "identity" };
  return { phone: null, phoneSource: "none" };
}

export async function setOwnerPhone(db: D1Database, phone: string, userId: string, now = Date.now()): Promise<void> {
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
         updated_by = excluded.updated_by, version = app_settings.version + 1`,
    )
    .bind(OWNER_PHONE_KEY, phone, now, userId)
    .run();
}

/* ---------------- Dispositivos de push ---------------- */

export async function upsertDevice(
  db: D1Database,
  input: { userId: string; token: string; platform: PushPlatform; isOwner: boolean },
  now = Date.now(),
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO push_devices (id, user_id, token, platform, is_owner, created_at, updated_at, last_seen_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?6)
       ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform,
         is_owner = excluded.is_owner, updated_at = excluded.updated_at, last_seen_at = excluded.last_seen_at`,
    )
    .bind(uuidv7(now), input.userId, input.token, input.platform, input.isOwner ? 1 : 0, now)
    .run();
}

export async function removeDevice(db: D1Database, userId: string, token: string): Promise<void> {
  await db.prepare(`DELETE FROM push_devices WHERE token = ?1 AND user_id = ?2`).bind(token, userId).run();
}

/** Tokens dos dispositivos dos donos (índice parcial is_owner = 1). */
export async function ownerDeviceTokens(db: D1Database, limit = 20): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT token FROM push_devices WHERE is_owner = 1 LIMIT ?1`)
    .bind(limit)
    .all<{ token: string }>();
  return results.map((r) => r.token);
}

export async function removeTokens(db: D1Database, tokens: string[]): Promise<void> {
  const batch = tokens.slice(0, 100); // limite de parâmetros por query
  if (batch.length === 0) return;
  const placeholders = batch.map((_, i) => `?${i + 1}`).join(", ");
  await db.prepare(`DELETE FROM push_devices WHERE token IN (${placeholders})`).bind(...batch).run();
}
