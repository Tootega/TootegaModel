import { useEffect, useState } from "react";
import { useSession } from "../../auth/session";
import {
  keepOwnerDeviceRegistered,
  onContactNotificationInApp,
  onContactNotificationTap,
  type ContactAlert,
} from "../../push/push";
import { t } from "../../i18n";

const ALERT_MS = 8_000;

/**
 * Avisos de contato do dono, ativos em qualquer tela: mantém o aparelho registrado, abre a caixa de
 * entrada ao tocar na notificação e mostra um aviso próprio quando o contato chega com o app aberto.
 */
export function OwnerAlerts({ onOpen }: { onOpen: (contactId: string) => void }) {
  const { request } = useSession();
  const [alert, setAlert] = useState<ContactAlert | null>(null);

  useEffect(() => keepOwnerDeviceRegistered(request), [request]);
  useEffect(() => onContactNotificationTap(onOpen), [onOpen]);
  useEffect(() => onContactNotificationInApp(setAlert), []);

  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setAlert(null), ALERT_MS);
    return () => clearTimeout(timer);
  }, [alert]);

  if (!alert) return null;
  return (
    <div className="owner-alert" role="status" aria-live="polite">
      <button
        type="button"
        className="owner-alert__body"
        onClick={() => {
          setAlert(null);
          onOpen(alert.contactId);
        }}
      >
        <strong>{alert.title}</strong>
        {alert.body && <span>{alert.body}</span>}
      </button>
      <button type="button" className="owner-alert__close" aria-label={t("menu.close")} onClick={() => setAlert(null)}>
        ×
      </button>
    </div>
  );
}
