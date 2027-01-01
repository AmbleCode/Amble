import { useTranslation } from "react-i18next";
import { Alert } from "@/components/ui/alert";
import { useRelayNeedsPaidPlan } from "./hook";

/**
 * A pairing link or QR code reaches the computer only over the relay, which refuses a Free
 * computer. Say so where the code is made, not after the other device fails to connect.
 */
export function RelayLinkPlanNotice({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const needsPaidPlan = useRelayNeedsPaidPlan(serverId);
  if (!needsPaidPlan) return null;
  return (
    <Alert
      size="sm"
      variant="warning"
      description={t("deviceList.add.relayPlanNotice")}
      testID="pairing-relay-plan-notice"
    />
  );
}
