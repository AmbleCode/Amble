import { useQuery } from "@tanstack/react-query";
import { useAmble, type PluginScreenProps } from "@amble/plugin/client";
import { ScrollView } from "@amble/plugin/client/react-native";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { ContextPanel } from "./view";
import { Action, useStyles, type Styles } from "./ui";

export function ContextScreen(props: PluginScreenProps) {
  return <Screen key={props.host.id} {...props} />;
}
function Screen(props: PluginScreenProps) {
  const amble = useAmble();
  const s = useStyles(props.theme, props.layout.compact);
  const [workspaceId, setWorkspaceId] = useState<string | null>(props.params.workspaceId ?? null);
  const workspaces = useQuery({
    queryKey: ["amble-context", "workspaces", props.host.id],
    queryFn: async () =>
      (
        await amble.workspaces.list({
          page: { limit: 100 },
          sort: [{ key: "activity_at", direction: "desc" }],
        })
      ).entries.filter((entry) => !entry.archivingAt),
    enabled: !workspaceId,
    retry: false,
  });
  const chooseWorkspace = useCallback(() => setWorkspaceId(null), []);
  const { refetch } = workspaces;
  const retry = useCallback(() => void refetch(), [refetch]);
  if (workspaceId)
    return (
      <View style={s.root}>
        <View style={s.content}>
          <Action s={s} onPress={chooseWorkspace}>
            Choose workspace
          </Action>
        </View>
        <ContextPanel {...props} context="workspace" workspaceId={workspaceId} />
      </View>
    );
  return (
    <ScrollView style={s.root} contentContainerStyle={s.content}>
      <Text accessibilityRole="header" style={s.title}>
        Choose a workspace
      </Text>
      <Text style={s.muted}>
        Context is kept with the selected workspace on {props.host.label}.
      </Text>
      {workspaces.isPending ? <Text style={s.muted}>Loading workspaces…</Text> : null}
      {workspaces.isError ? (
        <View style={s.card}>
          <Text style={s.error}>
            CONTEXT_WORKSPACES_UNAVAILABLE: This computer&apos;s workspaces could not be loaded.
          </Text>
          <Action s={s} onPress={retry}>
            Retry
          </Action>
        </View>
      ) : null}
      {workspaces.data?.map((workspace) => (
        <WorkspaceChoice
          key={workspace.id}
          id={workspace.id}
          label={`${workspace.name} · ${workspace.projectDisplayName}`}
          s={s}
          onChoose={setWorkspaceId}
        />
      ))}
      {workspaces.data?.length === 0 ? (
        <Text style={s.muted}>Open or create a workspace in Library, then return here.</Text>
      ) : null}
    </ScrollView>
  );
}

function WorkspaceChoice({
  id,
  label,
  s,
  onChoose,
}: {
  id: string;
  label: string;
  s: Styles;
  onChoose(id: string): void;
}) {
  const choose = useCallback(() => onChoose(id), [id, onChoose]);
  return (
    <Action s={s} onPress={choose}>
      {label}
    </Action>
  );
}
