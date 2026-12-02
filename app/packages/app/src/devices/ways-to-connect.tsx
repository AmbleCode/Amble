// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { RelaySetupRow } from "@/features/account-billing/onboarding-plan-gate";
import { useConnectMethodRows } from "@/features/pairing/connect-methods";
import { PairDeviceModal } from "./pair-device-modal";
import { CONNECTIVITY_DOCS_URL } from "./pair-device-section";

/**
 * The ways to connect: Relay, which pairs through a sheet, and Amble's Add connection methods.
 * The Tailscale switch is left out: it opens a raw TCP listener, which Amble does not allow.
 */
export function WaysToConnect({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const [pairing, setPairing] = useState(false);
  const methodRows = useConnectMethodRows();
  const openPairing = useCallback(() => setPairing(true), []);
  const closePairing = useCallback(() => setPairing(false), []);
  const docsLink = useMemo(
    () => ({
      href: CONNECTIVITY_DOCS_URL,
      label: t("devices.docs"),
      accessibilityLabel: t("devices.docsAccessibility"),
    }),
    [t],
  );

  return (
    <SettingsSection title={t("devices.waysToConnect")} link={docsLink}>
      <SettingsCard>
        {/* Amble: the relay is part of a paid plan, so the row states that. */}
        <RelaySetupRow serverId={serverId} onPress={openPairing} testID="devices-relay" />
        {methodRows}
      </SettingsCard>
      <PairDeviceModal
        serverId={serverId}
        visible={pairing}
        onClose={closePairing}
        testID="devices-relay-pairing"
      />
    </SettingsSection>
  );
}
