// One "Share" entry in the chat's Fork menu that opens a small chooser with the two ways to share:
// a read-only snapshot and a live invitation. Opening the chooser creates nothing. Each choice
// runs the handler the old menu entry ran (the caller passes it in, unchanged), and a choice that
// is not offered for this chat stays visible, disabled, with the reason.
import { useMemo, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Camera, Share2, UserPlus } from "lucide-react-native";
import { withUnistyles } from "react-native-unistyles";
import {
  DropdownMenuItem,
  DropdownMenuSubTrigger,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import { ICON_SIZE, type Theme } from "@/styles/theme";

export const SHARE_MENU_PAGE_ID = "share";

const ThemedShare = withUnistyles(Share2);
const ThemedCamera = withUnistyles(Camera);
const ThemedUserPlus = withUnistyles(UserPlus);
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });

const SHARE_ICON = <ThemedShare size={ICON_SIZE.sm} uniProps={foreground} />;
const CAMERA_ICON = <ThemedCamera size={ICON_SIZE.sm} uniProps={foreground} />;
const USER_PLUS_ICON = <ThemedUserPlus size={ICON_SIZE.sm} uniProps={foreground} />;

export interface ShareMenuParts {
  /** The trigger row, or null when this chat offers neither way to share. */
  entry: ReactElement | null;
  pages: MenuPageDefinition[];
}

/**
 * `shareChat` and `inviteToChat` are the chat's own actions, or null where the chat does not offer
 * them. `locked` is the Fork menu's busy state.
 */
export function useShareMenu({
  shareChat,
  inviteToChat,
  locked,
  testID,
}: {
  shareChat: (() => void) | null;
  inviteToChat: (() => void) | null;
  locked: boolean;
  testID: string;
}): ShareMenuParts {
  const { t } = useTranslation();
  const offered = shareChat !== null || inviteToChat !== null;
  return useMemo(() => {
    if (!offered) return { entry: null, pages: [] };
    const entry = (
      <DropdownMenuSubTrigger
        id={SHARE_MENU_PAGE_ID}
        leading={SHARE_ICON}
        disabled={locked}
        testID={`${testID}-share`}
      >
        {t("chatShare.shareEntry")}
      </DropdownMenuSubTrigger>
    );
    const pages: MenuPageDefinition[] = [
      {
        id: SHARE_MENU_PAGE_ID,
        title: t("chatShare.shareEntry"),
        content: (
          <>
            <DropdownMenuItem
              disabled={locked || shareChat === null}
              leading={CAMERA_ICON}
              description={
                shareChat === null ? t("chatShare.chooserUnavailable") : t("chatShare.snapshotHint")
              }
              onSelect={shareChat ?? undefined}
              testID={`${testID}-share-chat`}
            >
              {t("chatShare.snapshotTitle")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={locked || inviteToChat === null}
              leading={USER_PLUS_ICON}
              description={
                inviteToChat === null
                  ? t("chatShare.chooserUnavailable")
                  : t("chatShare.inviteHint")
              }
              onSelect={inviteToChat ?? undefined}
              testID={`${testID}-invite-to-chat`}
            >
              {t("chatShare.inviteTitle")}
            </DropdownMenuItem>
          </>
        ),
      },
    ];
    return { entry, pages };
  }, [inviteToChat, locked, offered, shareChat, t, testID]);
}
