import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import Link2 from "lucide-react-native/icons/link-2";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { JoinedComputers } from "./joined-computers";
import { InviteSheet } from "./invite-sheet";
import { formatShareTime, ownerBanner, shareForChat } from "./model";
import { sharedChatStyles as styles } from "./styles";
import { useOwnerShares } from "./use-owner-shares";

const ThemedLink2 = withUnistyles(Link2);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const destructiveIconMapping = (theme: Theme) => ({ color: theme.colors.destructive });

const InviteActionContext = createContext<(() => void) | null>(null);

/** Null where inviting is not offered: an older computer, a non-Owner or a read-only pane. */
export function useInviteToChatAction(): (() => void) | null {
  return useContext(InviteActionContext);
}

/** The shared-chat banner, its warnings and the invite sheet for one conversation. */
export function WorkspaceShareProvider({
  serverId,
  agentId,
  enabled,
  children,
}: {
  serverId: string;
  agentId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const { supported, shares, now } = useOwnerShares(serverId);
  const offered = enabled && supported;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
  }, [serverId, agentId, offered]);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  const action = useMemo(() => (offered ? show : null), [offered, show]);
  const share = offered ? shareForChat(shares, agentId, now) : null;
  return (
    <InviteActionContext.Provider value={action}>
      {share ? <OwnerBanner share={share} now={now} onManage={show} /> : null}
      {children}
      {offered && open ? (
        <InviteSheet
          key={`${serverId}:${agentId}`}
          serverId={serverId}
          agentId={agentId}
          onClose={hide}
        />
      ) : null}
    </InviteActionContext.Provider>
  );
}

function OwnerBanner({
  share,
  now,
  onManage,
}: {
  share: NonNullable<ReturnType<typeof shareForChat>>;
  now: number;
  onManage: () => void;
}) {
  const { t, i18n } = useTranslation();
  const banner = ownerBanner(share, now);
  const warning = banner.tone === "warning";
  const live = share.state !== "ended";
  // Who joined is shown as chips below, so the line itself never repeats the names.
  const key = banner.key === "bannerShared" ? "bannerLink" : banner.key;
  return (
    <View style={styles.banner} testID="shared-chat-banner">
      <View style={styles.bannerRow}>
        <ThemedLink2 size={16} uniProps={warning ? destructiveIconMapping : mutedIconMapping} />
        <Text
          style={[styles.bannerText, warning && styles.bannerWarning]}
          accessibilityRole={warning ? "alert" : undefined}
        >
          {t(`sharedChat.${key}`, {
            time: formatShareTime(banner.endsAt, i18n.language),
            names: banner.names,
          })}
        </Text>
        {live ? (
          <StatusBadge
            label={t(share.mode === "view" ? "sharedChat.modeTagView" : "sharedChat.modeTagSend")}
            variant="muted"
          />
        ) : null}
        <Button size="sm" variant="outline" onPress={onManage} testID="shared-chat-manage">
          {t("sharedChat.manage")}
        </Button>
      </View>
      {live ? <JoinedComputers names={share.participants} testID="shared-chat-joined" /> : null}
    </View>
  );
}
