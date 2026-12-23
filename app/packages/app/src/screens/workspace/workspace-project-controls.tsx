import { type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import Monitor from "lucide-react-native/icons/monitor";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WorkspaceScriptsButton } from "./workspace-scripts-button";

type Props = ComponentProps<typeof WorkspaceScriptsButton> & {
  mobile: boolean;
  scopeKey: string | null;
};

/**
 * Compose capability-specific controls while retaining each feature's state and authority.
 * Preview management stays in the workspace More menu so the toolbar keeps one primary launch.
 */
export function WorkspaceProjectControls({ mobile, scopeKey, ...scripts }: Props) {
  const { t } = useTranslation();
  if (mobile) return null;
  const hasScripts = scripts.scripts.length > 0;
  if (hasScripts) return <WorkspaceScriptsButton key={scopeKey} {...scripts} primaryAction />;
  if (!scripts.onOpenRemoteDesktop) return null;
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          leftIcon={Monitor}
          onPress={scripts.onOpenRemoteDesktop}
          accessibilityLabel={t("workspaceChrome.chrome.remoteDesktop")}
          testID="workspace-remote-desktop-button"
        >
          {scripts.hideLabels ? null : t("workspaceChrome.chrome.remoteDesktop")}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" testID="workspace-remote-desktop-button-tooltip">
        <Text style={styles.tooltipText}>{t("workspaceChrome.chrome.remoteDesktop")}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
