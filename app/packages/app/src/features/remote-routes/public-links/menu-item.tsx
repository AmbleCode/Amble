import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { openPublicLinkSheet, type PublicLinkTarget } from "./target";

/**
 * A running service's way to its public link controls. Offered only in the desktop app on the
 * computer that runs the service; everything it opens goes through the local owner bridge.
 */
export function PublicLinkMenuItem({ serverId, workspaceId, scriptName }: PublicLinkTarget) {
  const { t } = useTranslation();
  const local = useIsLocalDaemon(serverId);
  const open = useCallback(
    () => openPublicLinkSheet({ serverId, workspaceId, scriptName }),
    [serverId, workspaceId, scriptName],
  );
  if (!local || !getElectronHost()?.remoteOwner?.publicLinks) return null;
  return (
    <DropdownMenuItem testID={`workspace-script-${scriptName}-public-link`} onSelect={open}>
      {t("publicLinks.sectionTitle")}
    </DropdownMenuItem>
  );
}
