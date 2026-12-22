import ExternalLink from "lucide-react-native/icons/external-link";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import type { Theme } from "@/styles/theme";

const Icon = withUnistyles(ExternalLink);
const iconProps = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function OpenArtifactInTabButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <ToolbarButton
      label={t("message.attachments.openInTab")}
      onPress={onPress}
      testID="agent-artifact-open-in-tab"
    >
      <Icon size={16} uniProps={iconProps} />
    </ToolbarButton>
  );
}
