import { useCallback, useEffect, useState } from "react";
import { Contact, ContactPage, type ContactStatus } from "@app/contracts";
import { useSession } from "../../auth/session";
import { ApiError } from "../../api/client";
import { identity } from "../../generated/identity";
import { t, type TextKey } from "../../i18n";

type Filter = "new" | "all";

const dateFormat = new Intl.DateTimeFormat(identity.locale, { dateStyle: "short", timeStyle: "short" });
const digits = (phone: string) => phone.replace(/\D/g, "");

function ContactLinks({ contact }: { contact: Contact }) {
  const links: { href: string; label: string; key: string }[] = [];
  if (contact.email) links.push({ key: "email", href: `mailto:${contact.email}`, label: contact.email });
  if (contact.phone) {
    links.push({ key: "phone", href: `tel:+${digits(contact.phone)}`, label: contact.phone });
    links.push({ key: "whatsapp", href: `https://wa.me/${digits(contact.phone)}`, label: t("channel.whatsapp") });
  }
  return (
    <div className="contact-links">
      {links.map((link) => (
        <a
          key={link.key}
          className={`chip ${contact.preferredChannel === link.key ? "chip--accent" : ""}`}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {link.label}
        </a>
      ))}
    </div>
  );
}

export function Inbox({ focusId }: { focusId: string | null }) {
  const { request } = useSession();
  const [filter, setFilter] = useState<Filter>("new");
  const [items, setItems] = useState<Contact[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<TextKey | null>(null);
  const [openId, setOpenId] = useState<string | null>(focusId);

  const load = useCallback(
    async (reset: boolean, from: string | null = null) => {
      setLoading(true);
      const params = new URLSearchParams();
      if (filter === "new") params.set("status", "new");
      if (!reset && from) params.set("cursor", from);
      try {
        const page = await request(`/owner/contacts?${params}`, ContactPage);
        setItems((prev) => (reset ? page.items : [...prev, ...page.items]));
        setCursor(page.nextCursor);
        setMessage(null);
      } catch (error) {
        setMessage(error instanceof ApiError && error.code === "network" ? "error.offline" : "error.generic");
      } finally {
        setLoading(false);
      }
    },
    [filter, request],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  // Toque numa notificação: mostra todos e abre o contato.
  useEffect(() => {
    if (!focusId) return;
    setFilter("all");
    setOpenId(focusId);
  }, [focusId]);

  async function changeStatus(contact: Contact, status: ContactStatus) {
    try {
      const updated = await request(`/owner/contacts/${contact.id}`, Contact, {
        method: "PATCH",
        body: { status, version: contact.version },
      });
      setItems((prev) =>
        filter === "new" && status !== "new"
          ? prev.filter((c) => c.id !== contact.id)
          : prev.map((c) => (c.id === contact.id ? updated : c)),
      );
    } catch (error) {
      if (error instanceof ApiError && error.code === "conflict") {
        setMessage("inbox.conflict");
        void load(true);
      } else setMessage("error.generic");
    }
  }

  return (
    <section className="card owner-card">
      <div className="card__header">
        <h2 className="card__title">{t("inbox.title")}</h2>
        <div className="segmented" role="tablist">
          {(["new", "all"] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              className={`segmented__item ${filter === f ? "is-active" : ""}`}
              onClick={() => setFilter(f)}
            >
              {t(f === "new" ? "inbox.filterNew" : "inbox.filterAll")}
            </button>
          ))}
        </div>
      </div>

      {message && (
        <p className="notice notice--error" role="alert">
          {t(message)}
        </p>
      )}
      {!loading && items.length === 0 && !message && <p className="muted">{t("inbox.empty")}</p>}

      <ul className="inbox">
        {items.map((contact) => {
          const open = openId === contact.id;
          return (
            <li key={contact.id} className={`inbox__item ${contact.status === "new" ? "is-new" : ""}`}>
              <button
                type="button"
                className="inbox__summary"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : contact.id)}
              >
                <span className="inbox__name">
                    {contact.name}
                    {contact.verified && (
                      <span className="badge-verified" title={t("inbox.verifiedHint")}>
                        {t("inbox.verified")}
                      </span>
                    )}
                  </span>
                <span className="inbox__topic">{contact.interest ?? contact.subject ?? contact.message}</span>
                <span className="inbox__meta">
                  {dateFormat.format(contact.createdAt)} · {t(`status.${contact.status}` as TextKey)}
                </span>
              </button>
              {open && (
                <div className="inbox__detail">
                  {contact.company && <p className="muted">{contact.company}</p>}
                  {contact.subject && contact.interest && <p className="inbox__subject">{contact.subject}</p>}
                  <p className="inbox__message">{contact.message}</p>
                  {contact.preferredChannel && (
                    <p className="muted">{t("inbox.prefers", { channel: t(`channel.${contact.preferredChannel}` as TextKey) })}</p>
                  )}
                  <ContactLinks contact={contact} />
                  <div className="inbox__actions">
                    {contact.status === "new" && (
                      <button type="button" className="button button--ghost" onClick={() => void changeStatus(contact, "read")}>
                        {t("inbox.markRead")}
                      </button>
                    )}
                    {contact.status !== "answered" && (
                      <button type="button" className="button button--ghost" onClick={() => void changeStatus(contact, "answered")}>
                        {t("inbox.markAnswered")}
                      </button>
                    )}
                    {contact.status !== "archived" && (
                      <button type="button" className="button button--ghost" onClick={() => void changeStatus(contact, "archived")}>
                        {t("inbox.archive")}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {loading && <span className="spinner spinner--large" role="status" aria-label={t("common.loading")} />}
      {!loading && cursor && (
        <button type="button" className="button button--ghost" onClick={() => void load(false, cursor)}>
          {t("inbox.more")}
        </button>
      )}
    </section>
  );
}
