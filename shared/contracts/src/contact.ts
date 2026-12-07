import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

/** Telefone digitado pelo visitante: dígitos, espaço, +, -, () e ponto. */
const contactPhone = z
  .string()
  .trim()
  .max(32)
  .regex(/^[+()\d\s.-]{8,32}$/, "Telefone inválido.")
  .refine((value) => value.replace(/\D/g, "").length >= 8, "Telefone inválido.");

export const PreferredChannel = z.enum(["email", "phone", "whatsapp"]);
export type PreferredChannel = z.infer<typeof PreferredChannel>;

/** Formulário de contato (site no PC, site no celular e app usam o mesmo contrato). */
export const ContactRequest = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.email().max(320).optional().or(z.literal("").transform(() => undefined)),
    phone: contactPhone.optional().or(z.literal("").transform(() => undefined)),
    company: optionalText(120),
    /** O que a pessoa procura (ex.: "Contratar modelo", "Parceria"). */
    interest: optionalText(120),
    subject: optionalText(150),
    message: z.string().trim().min(10).max(4000),
    preferredChannel: PreferredChannel.optional(),
    /** Consentimento LGPD para uso dos dados no retorno do contato. */
    consent: z.literal(true),
    /** Página/tela de origem (ex.: "models.tootega.com.br/#contato"). */
    source: optionalText(200),
    locale: optionalText(20),
    /** Campo isca: humanos não preenchem. */
    website: z.string().max(200).optional(),
    /** Token do Cloudflare Turnstile (obrigatório quando a API tem a chave secreta configurada). */
    turnstileToken: z.string().max(4096).optional(),
  })
  .refine((data) => data.email || data.phone, {
    message: "Informe e-mail ou telefone para retorno.",
    path: ["email"],
  });
export type ContactRequest = z.input<typeof ContactRequest>;

export const ContactCreated = z.object({ id: z.string().length(36) });
export type ContactCreated = z.infer<typeof ContactCreated>;

export const ContactStatus = z.enum(["new", "read", "answered", "archived", "spam"]);
export type ContactStatus = z.infer<typeof ContactStatus>;

export const Contact = z.object({
  id: z.string().length(36),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  company: z.string().nullable(),
  interest: z.string().nullable(),
  subject: z.string().nullable(),
  message: z.string(),
  preferredChannel: PreferredChannel.nullable(),
  source: z.string().nullable(),
  locale: z.string().nullable(),
  country: z.string().nullable(),
  status: ContactStatus,
  /** Enviado por usuário logado no app: nome e e-mail vêm da conta (e-mail verificado pelo provedor). */
  verified: z.boolean(),
  notifiedAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  version: z.number().int(),
});
export type Contact = z.infer<typeof Contact>;

export const ContactPage = z.object({
  items: z.array(Contact),
  /** Cursor opaco para a próxima página; null = fim. */
  nextCursor: z.string().nullable(),
});
export type ContactPage = z.infer<typeof ContactPage>;

export const ContactStatusUpdate = z.object({
  status: ContactStatus,
  version: z.number().int().min(1),
});
export type ContactStatusUpdate = z.infer<typeof ContactStatusUpdate>;

/** Telefone do dono em formato internacional E.164 (ex.: +5511999998888). */
export const E164Phone = z.string().regex(/^\+[1-9]\d{7,14}$/, "Use o formato internacional, ex.: +5511999998888.");

export const OwnerSettings = z.object({
  phone: z.string().nullable(),
  /** "database" = alterado pelo dono; "identity" = valor inicial de identity/owner.json. */
  phoneSource: z.enum(["database", "identity", "none"]),
});
export type OwnerSettings = z.infer<typeof OwnerSettings>;

export const OwnerSettingsUpdate = z.object({ phone: E164Phone });
export type OwnerSettingsUpdate = z.infer<typeof OwnerSettingsUpdate>;

export const PushPlatform = z.enum(["android", "ios", "web"]);
export type PushPlatform = z.infer<typeof PushPlatform>;

export const DeviceRegistration = z.object({
  token: z.string().min(20).max(4096),
  platform: PushPlatform,
});
export type DeviceRegistration = z.infer<typeof DeviceRegistration>;

export const DeviceRemoval = z.object({ token: z.string().min(20).max(4096) });
export type DeviceRemoval = z.infer<typeof DeviceRemoval>;
