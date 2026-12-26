import { useCallback, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import Info from "lucide-react-native/icons/info";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { SelectField } from "@/components/ui/select-field";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ICON_SIZE } from "@/styles/theme";
import {
  REMOTE_APP_LAN_REQUIRED_MESSAGE,
  StreamAppIcon,
} from "@/features/remote-desktop/remote-app/catalog/index";
import type { ProjectToolsController } from "./controller";

const MutedInfo = withUnistyles(Info, (theme) => ({ color: theme.colors.foregroundMuted }));

interface ContentProps {
  controller: ProjectToolsController;
}
export function ProjectToolsContent({
  controller,
  computerName,
  onBrowse,
}: ContentProps & { computerName: string; onBrowse(): void }) {
  return (
    <>
      {controller.blocked ? (
        <Text style={projectToolsStyles.note}>{REMOTE_APP_LAN_REQUIRED_MESSAGE}</Text>
      ) : null}
      <ProjectToolsLoadState controller={controller} computerName={computerName} />
      {controller.browseError ? (
        <Text accessibilityRole="alert" style={projectToolsStyles.note}>
          {controller.browseError}
        </Text>
      ) : null}
      {controller.discoverySupported ? (
        <View style={projectToolsStyles.browse}>
          <Button
            variant="ghost"
            leftIcon={LayoutGrid}
            disabled={controller.busy}
            onPress={onBrowse}
            testID="project-tools-browse"
          >
            Browse applications…
          </Button>
        </View>
      ) : null}
      {controller.selected ? <ProjectToolReview controller={controller} /> : null}
    </>
  );
}
function ProjectToolsLoadState({
  controller,
  computerName,
}: ContentProps & { computerName: string }) {
  if (controller.loadError)
    return (
      <>
        <Text accessibilityRole="alert" style={projectToolsStyles.note}>
          Applications could not load. (PROJECT_TOOLS_UNAVAILABLE)
        </Text>
        <Button onPress={controller.retry}>Retry</Button>
      </>
    );
  if (!controller.snapshot)
    return <Text style={projectToolsStyles.note}>Checking project applications…</Text>;
  return (
    <>
      {controller.snapshot.warning ? (
        <Text style={projectToolsStyles.note}>
          Project files could not be checked. Choose an application manually.
        </Text>
      ) : null}
      <InstalledApplicationsState controller={controller} />
      <ProjectToolSelection controller={controller} computerName={computerName} />
    </>
  );
}
function InstalledApplicationsState({ controller }: ContentProps) {
  const state = controller.installedState;
  let message = "";
  if (!controller.discoverySupported)
    message =
      "Automatic application discovery is unavailable on this computer. You can use saved applications or manage them manually.";
  else if (state.status === "loading") message = "Looking for suitable installed applications…";
  else if (state.status === "error")
    message =
      "Installed applications could not be checked. Retry discovery or choose a saved application. (PROJECT_TOOLS_UNAVAILABLE)";
  else if (!state.supported)
    message =
      "This computer could not list installed applications. Retry discovery or manage applications manually.";
  const canRetry =
    controller.discoverySupported &&
    (state.status === "error" || (state.status === "loaded" && !state.supported));
  if (!message) return null;
  return (
    <>
      <Text style={projectToolsStyles.note}>{message}</Text>
      {canRetry ? (
        <Button variant="ghost" onPress={controller.retry}>
          Retry discovery
        </Button>
      ) : null}
    </>
  );
}
function ProjectToolSelection({
  controller,
  computerName,
}: ContentProps & { computerName: string }) {
  const { candidates, selected, preference, busy, choose } = controller;
  const compact = useIsCompactFormFactor();
  const options = useMemo(
    () =>
      candidates.map((candidate) => ({
        id: candidate.id,
        value: candidate.id,
        label: candidate.title,
        description:
          candidate.kind === "installed" ? "Installed on this computer" : "Saved application",
      })),
    [candidates],
  );
  const display = useMemo(
    () =>
      selected
        ? {
            label: selected.title,
            description:
              selected.kind === "installed" ? `Installed on ${computerName}` : "Saved application",
          }
        : null,
    [selected, computerName],
  );
  const iconSource = useMemo(() => {
    if (!selected) return null;
    return selected.kind === "saved"
      ? selected.source
      : { kind: "file" as const, title: selected.title, iconPngDataUrl: selected.app.iconDataUrl };
  }, [selected]);
  const icon = useMemo(
    () => (iconSource ? <StreamAppIcon source={iconSource} /> : null),
    [iconSource],
  );
  if (!selected)
    return (
      <Text style={projectToolsStyles.note}>
        No suitable application is ready here. Manage applications to choose another installed app
        or configure a custom project application.
      </Text>
    );
  const matched = !!selected && selected.score > 0;
  const matchLabel =
    preference?.preferred === selected.id
      ? "Preferred application for this project."
      : "Matches this project’s files.";
  return (
    <>
      <SelectField
        label="Application"
        value={selected.id}
        size={compact ? "md" : "sm"}
        triggerLeading={icon}
        selectedDisplay={display}
        options={options}
        onChange={choose}
        disabled={busy}
        placeholder="Choose an application"
        emptyText="No applications available"
        testID="project-tool-application"
      />
      {matched ? <Text style={projectToolsStyles.note}>{matchLabel}</Text> : null}
      {selected.target === "file" ? (
        <ProjectDocumentSelection key={selected.id} controller={controller} />
      ) : null}
    </>
  );
}
function ProjectDocumentSelection({ controller }: ContentProps) {
  const { files, selectedFile, busy, changeFile } = controller;
  const input = useRef<EditingTextInputHandle>(null);
  const options = useMemo(
    () => files.map((path) => ({ id: path, value: path, label: path })),
    [files],
  );
  const display = useMemo(() => (selectedFile ? { label: selectedFile } : null), [selectedFile]);
  const chooseFile = useCallback(
    (path: string) => {
      changeFile(path);
      input.current?.replaceText(path);
    },
    [changeFile],
  );
  return (
    <>
      {files.length > 0 ? (
        <SelectField
          label="Project document"
          value={selectedFile}
          selectedDisplay={display}
          options={options}
          onChange={chooseFile}
          disabled={busy}
          placeholder="Choose a document"
          emptyText="Enter a document path"
        />
      ) : null}
      <Field
        label="Document path"
        hint="Relative to this project. The host checks the file before opening it."
      >
        <FormTextInput
          ref={input}
          initialValue={selectedFile}
          onChangeText={changeFile}
          editable={!busy}
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="Document path"
          testID="project-tool-document-path"
        />
      </Field>
    </>
  );
}
function launchDescription(target: "project" | "file" | undefined, title: string): string {
  if (target === "project") return `Opens this project folder in ${title}.`;
  if (target === "file") return `Opens the selected document in ${title}.`;
  return `Choose your project inside ${title}.`;
}
function ProjectToolReview({ controller }: ContentProps) {
  const { selected, eligibility, error } = controller;
  return (
    <>
      <View style={projectToolsStyles.guidance}>
        <MutedInfo size={ICON_SIZE.md} />
        <View style={projectToolsStyles.guidanceText}>
          <Text style={projectToolsStyles.note}>
            {launchDescription(selected?.target, selected?.title ?? "the application")}
          </Text>
          <Text style={projectToolsStyles.note}>Closing the view keeps the app running.</Text>
          {selected?.kind === "installed" ? (
            <Text style={projectToolsStyles.note}>
              Adding saves the app to this project’s Quick Access apps.
            </Text>
          ) : null}
          {selected?.target ? (
            <Text style={projectToolsStyles.note}>
              Check the document in the app before editing.
            </Text>
          ) : null}
        </View>
      </View>
      {eligibility.guidance ? (
        <Text
          accessibilityRole={eligibility.alert ? "alert" : undefined}
          style={projectToolsStyles.note}
        >
          {eligibility.guidance}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={projectToolsStyles.note}>
          {error}
        </Text>
      ) : null}
      {controller.notice ? (
        <Text accessibilityLiveRegion="polite" style={projectToolsStyles.note}>
          {controller.notice}
        </Text>
      ) : null}
    </>
  );
}
export function ProjectToolActions({ controller }: ContentProps) {
  const { busy, blocked, eligibility, selected, launch, add, remember, dismiss } = controller;
  const compact = useIsCompactFormFactor();
  const actionLabel = selected?.kind === "installed" ? "Add and open" : "Open application";
  const label = busy ? "Waiting for application…" : actionLabel;
  const cancel = (
    <Button variant="ghost" onPress={dismiss}>
      Cancel
    </Button>
  );
  return (
    <View style={[projectToolsStyles.footer, compact && projectToolsStyles.compactFooter]}>
      <View style={projectToolsStyles.secondaryActions}>
        <DropdownMenu>
          <DropdownTrigger size="md" disabled={busy} testID="project-tools-more">
            More options
          </DropdownTrigger>
          <DropdownMenuContent align="start" side="top" sheetTitle="Application options">
            <DropdownMenuItem
              disabled={!selected || busy}
              onSelect={remember}
              description="Remember for this project on this device."
            >
              Make preferred
            </DropdownMenuItem>
            <DropdownMenuItem disabled={busy} onSelect={controller.manage}>
              Manage applications
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {compact ? cancel : null}
      </View>
      <View style={projectToolsStyles.actions}>
        {!compact ? cancel : null}
        {selected?.kind === "installed" ? (
          <Button
            variant="outline"
            disabled={busy || blocked}
            onPress={add}
            testID="project-tool-add"
          >
            Add only
          </Button>
        ) : null}
        {selected ? (
          <Button
            variant="default"
            leftIcon={ArrowUpRight}
            onPress={launch}
            disabled={busy || blocked || eligibility.disabled}
            loading={busy}
            testID="project-tool-confirm"
          >
            {label}
          </Button>
        ) : null}
      </View>
    </View>
  );
}
export const projectToolsStyles = StyleSheet.create((theme) => ({
  discovery: { gap: theme.spacing[2] },
  discoveredList: { maxHeight: 240 },
  panel: { padding: theme.spacing[6], gap: theme.spacing[4] },
  browse: { alignItems: "flex-start" },
  guidance: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[4],
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  guidanceText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  footer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  compactFooter: { flexDirection: "column", alignItems: "stretch" },
  secondaryActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
