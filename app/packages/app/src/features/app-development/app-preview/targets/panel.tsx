import { useCallback, useMemo } from "react";
import { Platform, Text, View } from "react-native";
import Play from "lucide-react-native/icons/play";
import Monitor from "lucide-react-native/icons/monitor";
import Smartphone from "lucide-react-native/icons/smartphone";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { isDesktopTarget, targetScript, viewportLabel, type PreviewTarget } from "./model";
import { PreviewSetEditor } from "./editor";
import { usePreviewSetController, type PreviewTargetsProps } from "./controller";
import { useRemoteAppOpener } from "./open";
import { RemoteAppsSection } from "@/features/remote-desktop/remote-app/launcher";
import { DesktopEntry } from "@/features/remote-desktop/whole-desktop";
import { styles } from "./styles";

function scriptStatus(script?: WorkspaceScriptPayload) {
  if (!script) return "Unavailable";
  if (script.lifecycle !== "running") return "Stopped";
  if (script.type === "script") return "Running";
  return script.health === "healthy" ? "Running" : "Starting";
}
function TargetRow({
  target,
  script,
  disabled,
  onSelect,
  canLaunchDesktop,
}: {
  target: PreviewTarget;
  script?: WorkspaceScriptPayload;
  disabled: boolean;
  onSelect(id: string): void;
  canLaunchDesktop: boolean;
}) {
  const ready = scriptStatus(script) === "Running";
  const desktop = isDesktopTarget(target);
  let actionLabel = ready ? "View" : "Run";
  if (desktop && ready) actionLabel = "Running";
  const Icon =
    target.viewport.mode === "fixed" && target.viewport.width < 720 ? Smartphone : Monitor;
  const select = useCallback(() => onSelect(target.id), [onSelect, target.id]);
  return (
    <View style={styles.target}>
      <View style={styles.description}>
        <Text style={styles.title}>{target.name}</Text>
        <Text style={styles.note}>
          {target.scriptName} · {viewportLabel(target)}
        </Text>
        <Text style={styles.note}>
          {desktop && !canLaunchDesktop ? "Open on the host computer" : scriptStatus(script)}
        </Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={ready ? Icon : Play}
        disabled={disabled || !script || (desktop && (!canLaunchDesktop || ready))}
        accessibilityLabel={`${ready && !desktop ? "Switch to" : "Run"} ${target.name}`}
        onPress={select}
      >
        {actionLabel}
      </Button>
    </View>
  );
}
export function PreviewTargetsPanel(props: PreviewTargetsProps) {
  const control = usePreviewSetController(props);
  const openRemoteApp = useRemoteAppOpener(props.serverId, props.workspaceId);
  const { workspace, client, sets, selected, editing, status, error } = control;
  const selectedDisplay = useMemo(() => (selected ? { label: selected.name } : null), [selected]);
  const options = useMemo(
    () => sets.map((set) => ({ id: set.id, value: set.id, label: set.name })),
    [sets],
  );
  const services = useMemo(
    () =>
      workspace?.scripts
        .filter((script) => script.type === "service")
        .map((script) => script.scriptName) ?? [],
    [workspace?.scripts],
  );
  const commands = useMemo(
    () =>
      workspace?.scripts
        .filter((script) => script.type === "script")
        .map((script) => script.scriptName) ?? [],
    [workspace?.scripts],
  );
  if (!workspace) return null;
  if (editing)
    return (
      <PreviewSetEditor
        key={editing.id}
        initial={editing}
        services={services}
        commands={commands}
        onSave={control.save}
        onCancel={control.cancelEdit}
        onEditScript={control.commands}
      />
    );
  if (!selected)
    return (
      <View style={styles.content}>
        <Text style={styles.note}>
          Add an app service or desktop command to create a preview set.
        </Text>
        <Button size="sm" onPress={control.commands}>
          Start commands
        </Button>
        <RemoteAppsSection
          serverId={props.serverId}
          projectId={workspace.projectId ?? undefined}
          onOpen={openRemoteApp}
        />
        <DesktopEntry serverId={props.serverId} />
      </View>
    );
  return (
    <View style={styles.content} testID="preview-targets-panel">
      <SelectField
        label="Preview set"
        value={selected.id}
        selectedDisplay={selectedDisplay}
        options={options}
        onChange={control.selectSet}
        placeholder="Choose a set"
        emptyText="Create a preview set"
        disabled={!!status}
      />
      <View style={styles.card}>
        {selected.targets.map((target) => (
          <TargetRow
            key={target.id}
            target={target}
            script={targetScript(target, workspace.scripts)}
            disabled={!!status || !client}
            canLaunchDesktop={control.canLaunchDesktop}
            onSelect={control.selectTarget}
          />
        ))}
      </View>
      <View style={styles.row}>
        <Button size="sm" leftIcon={Play} disabled={!!status || !client} onPress={control.runSet}>
          Run set
        </Button>
        <Button variant="ghost" size="sm" disabled={!!status} onPress={control.edit}>
          Edit set
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!!status || sets.length >= 12}
          onPress={control.create}
        >
          New set
        </Button>
      </View>
      {status ? (
        <View style={styles.row}>
          <Text accessibilityLiveRegion="polite" style={styles.note}>
            {status}
          </Text>
          <Button variant="ghost" size="sm" onPress={control.cancelLaunch}>
            Cancel launch
          </Button>
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Text style={styles.note}>
        Run set starts each app service and lets you switch views. A service stops after five
        minutes without interaction and can be started again here.
      </Text>
      {selected.targets.some(isDesktopTarget) ? (
        <Text style={styles.note}>
          Desktop apps open in their own window on the host computer. Phones open the client
          preview.
        </Text>
      ) : null}
      {Platform.OS !== "web" ? (
        <Text style={styles.note}>On this phone, previews use the screen’s natural size.</Text>
      ) : null}
      <RemoteAppsSection
        serverId={props.serverId}
        projectId={workspace.projectId ?? undefined}
        onOpen={openRemoteApp}
      />
      <DesktopEntry serverId={props.serverId} />
    </View>
  );
}
