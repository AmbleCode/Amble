// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { RelaySetupRow } from "@/features/account-billing/onboarding-plan-gate";
import { useConnectMethodRows } from "@/features/pairing/connect-methods";
import { PairDeviceModal } from "./pair-device-modal";
import { CONNECTIVITY_DOCS_URL } from "./pair-device-section";

export interface WaysToConnectProps {
  serverId: string;
  /** When provided, tapping Relay delegates to the caller (e.g., to advance inside an existing sheet) instead of opening a stacked modal. */
  onOpenRelay?: () => void;
}

/**
 * The ways to connect: Relay, which pairs through a sheet, and Amble's Add connection methods.
 * The Tailscale switch is left out: it opens a raw TCP listener, which Amble does not allow.
 */
export function WaysToConnect({ serverId, onOpenRelay }: WaysToConnectProps) {
  const { t } = useTranslation();
  const [pairing, setPairing] = useState(false);
  const methodRows = useConnectMethodRows();
  const openPairing = useCallback(() => {
    if (onOpenRelay) {
      onOpenRelay();
      return;
    }
    setPairing(true);
  }, [onOpenRelay]);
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
      {onOpenRelay ? null : (
        <PairDeviceModal
          serverId={serverId}
          visible={pairing}
          onClose={closePairing}
          testID="devices-relay-pairing"
        />
      )}
    </SettingsSection>
  );
}
