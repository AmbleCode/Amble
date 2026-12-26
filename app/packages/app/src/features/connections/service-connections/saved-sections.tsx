import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import CreditCard from "lucide-react-native/icons/credit-card";
import Globe from "lucide-react-native/icons/globe";
import KeyRound from "lucide-react-native/icons/key-round";
import Lock from "lucide-react-native/icons/lock";
import MapPin from "lucide-react-native/icons/map-pin";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { SettingsServiceRow, type ServiceStatus } from "@/components/settings/service-row";
import type { Theme } from "@/styles/theme";
import { ApiKeys, useApiKeyStatus } from "./api-keys";
import { PasswordManagers, usePasswordManagerStatus } from "./password-managers";
import { SavedCheckoutVault, useCheckoutVault } from "./saved-checkout-vault";
import { SavedSignIns, useSiteLogins } from "./saved-sign-ins";
import { RowSheet, useSheetState, type SheetState } from "@/components/settings/row-sheet";

const iconProps = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foregroundMuted,
});
function mark(Icon: ComponentType<{ size?: number; color?: string }>) {
  const Themed = withUnistyles(Icon);
  return <Themed uniProps={iconProps} />;
}
const LOCK = mark(Lock);
const GLOBE = mark(Globe);
const CARD = mark(CreditCard);
const PIN = mark(MapPin);
const KEY = mark(KeyRound);

function useReadStatus(query: { isError: boolean }, count: number, key: string) {
  const { t } = useTranslation();
  if (query.isError) {
    return { label: t("connectionLists.couldNotCheck"), variant: "error" } as ServiceStatus;
  }
  return { label: t(key, { count }), variant: "muted" } as ServiceStatus;
}

/** A row for a saved list. It hides while there is nothing saved, unless its sheet is open. */
function listed(state: SheetState, count: number, query: { isError: boolean }) {
  return state.open || count > 0 || query.isError;
}

/** Password managers, saved sign-ins, cards and addresses: one row each, details in a sheet. */
export function SignInsSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const managers = usePasswordManagerStatus(serverId);
  const logins = useSiteLogins(serverId);
  const vault = useCheckoutVault(serverId);
  const managerSheet = useSheetState();
  const loginSheet = useSheetState();
  const cardSheet = useSheetState();
  const addressSheet = useSheetState();

  const detected = managers.query.data ?? [];
  const summary = detected
    .map((manager) => {
      let key = "locked";
      if (!manager.detected) key = "notDetected";
      else if (manager.signedOut) key = "signedOut";
      else if (manager.unlocked) key = "unlocked";
      else if (manager.notAnswering) key = "notAnswering";
      return t(`connectionLists.manager.${key}`, {
        name: manager.id === "1password" ? "1Password" : "Bitwarden",
      });
    })
    .join(" · ");
  const unlocked = detected.filter((manager) => manager.detected && manager.unlocked).length;
  let managerStatus: ServiceStatus | undefined;
  if (managers.query.isError) {
    managerStatus = { label: t("connectionLists.couldNotCheck"), variant: "error" };
  } else if (!managers.query.data) {
    managerStatus = { label: t("chatApps.checking"), variant: "muted" };
  } else if (unlocked > 0) {
    managerStatus = {
      label: t("connectionLists.unlockedCount", { count: unlocked }),
      variant: "success",
    };
  }

  const loginCount = logins.query.data?.length ?? 0;
  const loginStatus = useReadStatus(logins.query, loginCount, "connectionLists.siteCount");
  const cardStatus = useReadStatus(vault.query, vault.cards.length, "connectionLists.cardCount");
  const addressStatus = useReadStatus(
    vault.query,
    vault.addresses.length,
    "connectionLists.addressCount",
  );

  const showManagers = managers.supported;
  const showLogins = logins.supported && listed(loginSheet, loginCount, logins.query);
  const showCards = vault.supported && listed(cardSheet, vault.cards.length, vault.query);
  const showAddresses =
    vault.supported && listed(addressSheet, vault.addresses.length, vault.query);
  if (!showManagers && !showLogins && !showCards && !showAddresses) return null;

  const managersTitle = t("passwordManagers.title", { defaultValue: "Password managers" });
  const loginsTitle = t("siteLogin.saved.title", { defaultValue: "Saved sign-ins" });
  const cardsTitle = t("connectionLists.cardsTitle");
  const addressesTitle = t("connectionLists.addressesTitle");

  return (
    <SettingsSection title={t("connectionLists.signInsTitle")} testID="saved-sections">
      <SettingsCard>
        {showManagers ? (
          <SettingsServiceRow
            title={managersTitle}
            mark={LOCK}
            hint={summary || undefined}
            status={managerStatus}
            onOpen={managerSheet.show}
            testID="password-managers-row"
          />
        ) : null}
        {showLogins ? (
          <SettingsServiceRow
            title={loginsTitle}
            mark={GLOBE}
            hint={t("connectionLists.signInsHint")}
            status={loginStatus}
            onOpen={loginSheet.show}
            testID="saved-sign-ins-row"
          />
        ) : null}
        {showCards ? (
          <SettingsServiceRow
            title={cardsTitle}
            mark={CARD}
            hint={t("connectionLists.cardsHint")}
            status={cardStatus}
            onOpen={cardSheet.show}
            testID="saved-cards-row"
          />
        ) : null}
        {showAddresses ? (
          <SettingsServiceRow
            title={addressesTitle}
            mark={PIN}
            hint={t("connectionLists.addressesHint")}
            status={addressStatus}
            onOpen={addressSheet.show}
            testID="saved-addresses-row"
          />
        ) : null}
      </SettingsCard>
      <RowSheet state={managerSheet} title={managersTitle} testID="password-managers-sheet">
        <PasswordManagers serverId={serverId} />
      </RowSheet>
      <RowSheet state={loginSheet} title={loginsTitle} testID="saved-sign-ins-sheet">
        <SavedSignIns serverId={serverId} />
      </RowSheet>
      <RowSheet state={cardSheet} title={cardsTitle} testID="saved-cards-sheet">
        <SavedCheckoutVault serverId={serverId} kind="card" />
      </RowSheet>
      <RowSheet state={addressSheet} title={addressesTitle} testID="saved-addresses-sheet">
        <SavedCheckoutVault serverId={serverId} kind="address" />
      </RowSheet>
    </SettingsSection>
  );
}

export function ApiKeysSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { supported, query } = useApiKeyStatus(serverId);
  const sheet = useSheetState();
  if (!supported) return null;
  const name = t("apiKeys.disconnectLabel", { defaultValue: "Bitwarden Secrets Manager" });
  const title = t("apiKeys.title", { defaultValue: "API keys" });
  let status: ServiceStatus = { label: t("chatApps.checking"), variant: "muted" };
  let hint = t("connectionLists.asksEveryCall");
  if (query.isError) {
    status = { label: t("connectionLists.couldNotCheck"), variant: "error" };
  } else if (query.data) {
    status = query.data.connected
      ? { label: t("connectionLists.connected"), variant: "success" }
      : { label: t("connectionLists.notConnected"), variant: "muted" };
    if (query.data.connected) {
      hint = `${t("connectionLists.keyCount", { count: query.data.keys.length })} · ${hint}`;
    }
  }
  return (
    <SettingsSection title={title}>
      <SettingsCard>
        <SettingsServiceRow
          title={name}
          mark={KEY}
          hint={hint}
          status={status}
          onOpen={sheet.show}
          testID="api-keys-row"
        />
      </SettingsCard>
      <RowSheet state={sheet} title={title} testID="api-keys-sheet">
        <ApiKeys serverId={serverId} />
      </RowSheet>
    </SettingsSection>
  );
}
