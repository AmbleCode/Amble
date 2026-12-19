import type { TFunction } from "i18next";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { DotsWorkspaceActions } from "./dot-home";
import { useChordsStyles } from "./styles";

/**
 * The question asked before a Space is linked. Space settings shows the chosen computer beside its
 * button; elsewhere the caller passes `computer` so the question names the destination.
 */
export function confirmSpaceLink(
  confirm: DotsWorkspaceActions["confirm"],
  t: TFunction,
  computer?: string,
): Promise<boolean> {
  const message = t(
    "This sends the Space name and description to the selected computer. Existing pages stay on this device.",
  );
  return confirm({
    title: t("Link Space to computer?"),
    message: computer
      ? `${message}\n\n${t("settings.host.skills.catalog.computerLabel", { computer })}`
      : message,
    confirmLabel: t("Link Space"),
    destructive: false,
  });
}

/**
 * A ticked Space that has no computer yet. The Bot's chats can only reach pages of Spaces linked
 * to the computer the Bot runs on, so the notice offers the link here as well as in Space settings.
 * Pressing it asks first, naming that computer; the Space name and description are sent only after
 * the person confirms. Without a computer it can name, the notice stays on its own.
 */
export function SpaceLinkRow({
  spaceId,
  serverId,
  actions,
}: {
  spaceId: string;
  serverId: string | null;
  actions: DotsWorkspaceActions;
}) {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  const [state, setState] = useState<"idle" | "linking" | "failed">("idle");
  const { confirm, linkSpace, hosts } = actions;
  const computer = hosts?.find((host) => host.serverId === serverId)?.label;
  const handleLink = useCallback(async () => {
    if (!linkSpace || !serverId || !computer) return;
    if (!(await confirmSpaceLink(confirm, t, computer))) return;
    setState("linking");
    try {
      await linkSpace(spaceId, serverId);
      setState("idle");
    } catch {
      setState("failed");
    }
  }, [computer, confirm, linkSpace, serverId, spaceId, t]);
  return (
    <View style={styles.section}>
      <Text style={styles.muted}>
        {t("botsActions.spaceNotLinked", { code: "BOT_PAGES_SPACE_NOT_LINKED" })}
      </Text>
      {linkSpace && computer ? (
        <View style={styles.between}>
          <Button
            loading={state === "linking"}
            onPress={handleLink}
            size="sm"
            testID={`link-space-${spaceId}`}
            variant="outline"
          >
            {t("Link Space")}
          </Button>
        </View>
      ) : null}
      {state === "failed" ? (
        <Text style={styles.muted}>
          {t(
            "Could not link this Space. Check the computer connection and retry. DOTS_HOST_LINK_FAILED",
          )}
        </Text>
      ) : null}
    </View>
  );
}

/** A ticked Space kept by another computer than the Bot's: says so, and names that computer. */
export function SpaceElsewhereRow({
  serverId,
  hosts,
}: {
  serverId: string;
  hosts: DotsWorkspaceActions["hosts"];
}) {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  const computer = hosts?.find((host) => host.serverId === serverId)?.label;
  return (
    <View style={styles.section}>
      <Text style={styles.muted}>
        {t("botsActions.spaceElsewhere", { code: "BOT_PAGES_SPACE_ELSEWHERE" })}
      </Text>
      {computer ? (
        <Text style={styles.muted}>
          {t("settings.host.skills.catalog.computerLabel", { computer })}
        </Text>
      ) : null}
    </View>
  );
}

/** Whether a ticked Space has anything left to say, so a caller can leave no gap when it has not. */
export function spaceNeedsReach(
  space: { hostBinding?: { serverId: string } | null },
  serverId: string | null,
): boolean {
  const home = space.hostBinding?.serverId;
  return !home || (serverId !== null && serverId !== "" && home !== serverId);
}

/** What a ticked Space still needs before this Bot's chats can open it; nothing when it is ready. */
export function SpaceReachRow({
  space,
  serverId,
  actions,
}: {
  space: { id: string; hostBinding?: { serverId: string } | null };
  /** The computer the Bot runs on, when known. */
  serverId: string | null;
  actions: DotsWorkspaceActions;
}) {
  const home = space.hostBinding?.serverId;
  if (!home) return <SpaceLinkRow spaceId={space.id} serverId={serverId} actions={actions} />;
  if (!spaceNeedsReach(space, serverId)) return null;
  return <SpaceElsewhereRow serverId={home} hosts={actions.hosts} />;
}
