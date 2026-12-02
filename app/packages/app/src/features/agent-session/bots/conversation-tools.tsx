import { useCallback, type ReactNode } from "react";
import { BookOpen, Monitor } from "lucide-react-native";
import { withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useRetainedPanelActive } from "@/components/retained-panel";

const BrowserIcon = withUnistyles(Monitor, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));
const LearningIcon = withUnistyles(BookOpen, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));

/** Opens the existing exact-conversation controls; never grants access or starts recording. */
export function BotsConversationTools({
  dotId,
  draftId,
  active,
  isCurrent,
  openPanel,
  hasBrowser,
  browserOpen,
  openBrowser,
  children,
}: {
  dotId: string;
  draftId: string;
  active: boolean;
  isCurrent(): boolean;
  openPanel(kind: "learning", dotId: string, draftId: string): void;
  /** The bot's saved browser, when it has one; the computer itself is changed in settings. */
  hasBrowser?: boolean;
  /** The bot's browser is showing inside this chat. */
  browserOpen?: boolean;
  openBrowser?(dotId: string): void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const retainedActive = useRetainedPanelActive();
  const interactive = active && retainedActive;
  const browser = useCallback(() => {
    if (interactive && isCurrent() && hasBrowser) openBrowser?.(dotId);
  }, [interactive, isCurrent, openBrowser, hasBrowser, dotId]);
  const learning = useCallback(() => {
    if (interactive && isCurrent()) openPanel("learning", dotId, draftId);
  }, [interactive, isCurrent, openPanel, dotId, draftId]);
  return (
    <>
      {hasBrowser ? (
        <ToolbarButton
          label={browserOpen ? t("Hide browser") : t("View browser")}
          tooltip={
            browserOpen
              ? t("Hide the bot's running browser")
              : t("Watch this bot's running browser")
          }
          onPress={browser}
          disabled={!interactive}
          testID="song-view-browser"
        >
          <BrowserIcon />
        </ToolbarButton>
      ) : null}
      <ToolbarButton
        label={t("Skills & learning")}
        tooltip={t("Review captured work and prepare a reusable skill")}
        onPress={learning}
        disabled={!interactive}
        testID="song-learn-skill"
      >
        <LearningIcon />
      </ToolbarButton>
      {children}
    </>
  );
}
