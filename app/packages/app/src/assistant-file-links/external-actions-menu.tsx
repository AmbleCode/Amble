import { useCallback, useMemo, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import AppWindow from "lucide-react-native/icons/app-window";
import Copy from "lucide-react-native/icons/copy";
import ExternalLink from "lucide-react-native/icons/external-link";
import Globe from "lucide-react-native/icons/globe";
import { withUnistyles } from "react-native-unistyles";
import { ContextMenuContent, ContextMenuItem } from "@/components/ui/context-menu";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { openExternalUrl } from "@/utils/open-external-url";

const MENU_TEST_ID_PREFIX = "assistant-external-link";

const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedAppWindow = withUnistyles(AppWindow);
const ThemedCopy = withUnistyles(Copy);
const ThemedExternalLink = withUnistyles(ExternalLink);
const ThemedGlobe = withUnistyles(Globe);

interface AssistantExternalLinkActionsMenuProps {
  url: string;
  /** Opens the URL in the desktop in-app browser. Absent when unavailable. */
  openUrlInApp?: (url: string) => void;
  onOpen?: () => void;
}

/**
 * The web-link counterpart to `AssistantFileLinkActionsMenu`: same menu shell and
 * ordering, with Open (in-app when the desktop bridge exists) and Copy link.
 */
export function AssistantExternalLinkActionsMenu({
  url,
  openUrlInApp,
  onOpen,
}: AssistantExternalLinkActionsMenuProps): ReactElement {
  const { t } = useTranslation();
  const handleOpenInApp = useCallback(() => {
    openUrlInApp?.(url);
  }, [openUrlInApp, url]);
  const handleOpenInDefaultBrowser = useCallback(() => {
    void openExternalUrl(url);
  }, [url]);
  const handleCopy = useCallback(() => {
    void Clipboard.setStringAsync(url);
  }, [url]);

  const openIcon = useMemo(
    () => <ThemedExternalLink size={ICON_SIZE.sm} uniProps={mutedIconMapping} />,
    [],
  );
  const openInAppIcon = useMemo(
    () => <ThemedAppWindow size={ICON_SIZE.sm} uniProps={mutedIconMapping} />,
    [],
  );
  const openInBrowserIcon = useMemo(
    () => <ThemedGlobe size={ICON_SIZE.sm} uniProps={mutedIconMapping} />,
    [],
  );
  const copyIcon = useMemo(
    () => <ThemedCopy size={ICON_SIZE.sm} uniProps={mutedIconMapping} />,
    [],
  );

  return (
    <ContextMenuContent align="start" width={220} testID={`${MENU_TEST_ID_PREFIX}-menu`}>
      {openUrlInApp ? (
        <>
          <ContextMenuItem
            leading={openInAppIcon}
            onSelect={handleOpenInApp}
            testID={`${MENU_TEST_ID_PREFIX}-open-in-app`}
          >
            {t("linkActions.openInApp")}
          </ContextMenuItem>
          <ContextMenuItem
            leading={openInBrowserIcon}
            onSelect={handleOpenInDefaultBrowser}
            testID={`${MENU_TEST_ID_PREFIX}-open-in-default-browser`}
          >
            {t("linkActions.openInDefaultBrowser")}
          </ContextMenuItem>
        </>
      ) : (
        <ContextMenuItem
          leading={openIcon}
          onSelect={onOpen ?? handleOpenInDefaultBrowser}
          testID={`${MENU_TEST_ID_PREFIX}-open`}
        >
          {t("linkActions.openLink")}
        </ContextMenuItem>
      )}
      <ContextMenuItem
        leading={copyIcon}
        onSelect={handleCopy}
        testID={`${MENU_TEST_ID_PREFIX}-copy-link`}
      >
        {t("linkActions.copyLink")}
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
