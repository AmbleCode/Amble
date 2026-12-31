import { useEffect } from "react";
import { Redirect } from "expo-router";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { useGenerativeUiDrawerStore } from "./drawer-store";

/** An old link to Generative UI's plugin page lands on Appearance with its options open. */
export function GenerativeUiRouteRedirect({ serverId }: { serverId: string }) {
  const open = useGenerativeUiDrawerStore((state) => state.open);
  useEffect(() => open(serverId), [open, serverId]);
  return <Redirect href={buildSettingsSectionRoute("appearance")} />;
}
