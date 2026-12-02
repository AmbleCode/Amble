import { type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Monitor } from "lucide-react-native";
import { Button } from "@/components/ui/button";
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
  );
}
