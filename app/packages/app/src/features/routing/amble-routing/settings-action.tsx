import { useCallback } from "react";
import { useRouter } from "expo-router";
import { useHostFeature } from "@/runtime/host-features";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

/** From the picker's unavailable state: open Settings > AI & agents > Routing for this host. */
export function AmbleRoutingSettingsAction({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  // The flag is the owner's; another session cannot change routing, so no link is offered.
  const owner = useHostFeature(serverId, "ambleRouting");
  const open = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "omniroute")),
    [router, serverId],
  );
  if (!owner) return null;
  return (
    <Button variant="secondary" size="sm" onPress={open} testID="amble-routing-open-settings">
      {t("ambleRouting.picker.openSettings")}
    </Button>
  );
}
