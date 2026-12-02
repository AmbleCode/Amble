import type { ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { repositoryStyles } from "./list-kit";
import type { GithubPanelAvailability } from "./plugin-gate";
import { useGithubPanelAvailability } from "./use-plugin-gate";
import { useGithubPluginAction } from "./use-plugin-action";

type Missing = Exclude<GithubPanelAvailability["kind"], "available">;

const MESSAGES: Record<Missing, string> = {
  "not-installed": "The GitHub panel is a plugin and is not installed on this computer.",
  disabled: "The GitHub panel plugin is installed but disabled.",
  failed: "The GitHub panel plugin failed to start.",
  unknown: "Amble cannot confirm that the GitHub panel plugin is installed.",
};

function GithubPluginRequired({ serverId, kind }: { serverId: string; kind: Missing }) {
  const { t } = useTranslation();
  const { action, run, error } = useGithubPluginAction(serverId);
  const hint = action.kind === "none" ? action.reason : action.disabledReason;
  return (
    <View style={repositoryStyles.message} testID="github-plugin-required">
      <Text style={repositoryStyles.muted}>
        {t(`workspaceChrome.panels.repository.plugin.${kind}`, { defaultValue: MESSAGES[kind] })}
      </Text>
      {action.kind !== "none" ? (
        <Button
          variant="outline"
          size="sm"
          onPress={run}
          disabled={Boolean(action.disabledReason)}
          testID="github-plugin-action"
        >
          {action.label}
        </Button>
      ) : null}
      {hint ? <Text style={repositoryStyles.muted}>{hint}</Text> : null}
      {error ? (
        <Text style={repositoryStyles.muted} testID="github-plugin-error">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Renders the GitHub panel only while its plugin is installed and enabled. */
export function GithubPanelGate({
  serverId,
  children,
}: {
  serverId: string;
  children: ReactElement;
}) {
  const availability = useGithubPanelAvailability(serverId);
  if (availability.kind === "available") return children;
  return <GithubPluginRequired serverId={serverId} kind={availability.kind} />;
}
