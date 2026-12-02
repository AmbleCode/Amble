import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { InviteSheet } from "./invite-sheet";
import { formatShareTime, ownerBanner, shareForChat } from "./model";
import { sharedChatStyles as styles } from "./styles";
import { useOwnerShares } from "./use-owner-shares";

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
  return (
    <View style={styles.banner} testID="shared-chat-banner">
      <Text
        style={[styles.bannerText, banner.tone === "warning" && styles.bannerWarning]}
        accessibilityRole={banner.tone === "warning" ? "alert" : undefined}
      >
        {t(`sharedChat.${banner.key}`, {
          time: formatShareTime(banner.endsAt, i18n.language),
          names: banner.names,
        })}
      </Text>
      <Button size="sm" variant="outline" onPress={onManage} testID="shared-chat-manage">
        {t("sharedChat.manage")}
      </Button>
    </View>
  );
}
