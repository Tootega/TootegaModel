import { t } from "../../i18n";
import { Inbox } from "./Inbox";
import { PhoneSettings } from "./PhoneSettings";
import { PushCard } from "./PushCard";

/** Área do dono: avisos por push, caixa de entrada de contatos e telefone. */
export function OwnerPanel({ focusId }: { focusId: string | null }) {
  return (
    <div className="owner">
      <h2 className="section-title">{t("owner.title")}</h2>
      <PushCard />
      <Inbox focusId={focusId} />
      <PhoneSettings />
    </div>
  );
}
