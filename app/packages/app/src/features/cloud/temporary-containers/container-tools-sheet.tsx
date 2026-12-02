import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  ContainerToolRequest,
  ContainerToolResult,
  TemporaryContainerStatus,
} from "@getpaseo/protocol/temporary-containers";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";

type ContainerToolInput = ContainerToolRequest extends infer Request
  ? Request extends unknown
    ? Omit<Request, "type" | "requestId">
    : never
  : never;

export type ContainerToolView = "logs" | "inspect" | "exec" | "files";

interface ContainerToolsSheetProps {
  container: TemporaryContainerStatus | null;
  initialView: ContainerToolView;
  visible: boolean;
  onClose: () => void;
  runTool: (input: ContainerToolInput) => Promise<ContainerToolResult>;
}

export function ContainerToolsSheet({
  container,
  initialView,
  visible,
  onClose,
  runTool,
}: ContainerToolsSheetProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<ContainerToolView>(initialView);
  const [command, setCommand] = useState("");
  const [path, setPath] = useState("/");
  const [output, setOutput] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const attemptRef = useRef(0);

  useEffect(() => {
    if (!visible) return;
    setView(initialView);
    setOutput("");
    setTruncated(false);
    setError(false);
  }, [container?.id, initialView, visible]);

  const options = useMemo<SegmentedControlOption<ContainerToolView>[]>(
    () => [
      { value: "logs", label: t("settings.containers.tools.logs") },
      { value: "inspect", label: t("settings.containers.tools.inspect") },
      { value: "exec", label: t("settings.containers.tools.exec") },
      { value: "files", label: t("settings.containers.tools.files") },
    ],
    [t],
  );

  const execute = useCallback(
    async (input: ContainerToolInput) => {
      const attempt = ++attemptRef.current;
      setIsRunning(true);
      setError(false);
      try {
        const result = await runTool(input);
        if (attempt !== attemptRef.current) return;
        setOutput(result.output);
        setTruncated(result.truncated);
      } catch {
        if (attempt !== attemptRef.current) return;
        setError(true);
      } finally {
        if (attempt === attemptRef.current) setIsRunning(false);
      }
    },
    [runTool],
  );

  useEffect(() => {
    if (!visible || container === null) return;
    if (view === "logs") void execute({ containerId: container.id, operation: "logs", tail: 200 });
    if (view === "inspect") void execute({ containerId: container.id, operation: "inspect" });
  }, [container, execute, view, visible]);

  const handleViewChange = useCallback((nextView: ContainerToolView) => {
    setView(nextView);
    setOutput("");
    setTruncated(false);
    setError(false);
  }, []);

  const handlePrimaryAction = useCallback(() => {
    if (container === null) return;
    if (view === "logs") {
      void execute({ containerId: container.id, operation: "logs", tail: 200 });
    } else if (view === "inspect") {
      void execute({ containerId: container.id, operation: "inspect" });
    } else if (view === "exec") {
      if (command.trim()) {
        void execute({ containerId: container.id, operation: "exec", command: command.trim() });
      }
    } else {
      void execute({ containerId: container.id, operation: "list-files", path });
    }
  }, [command, container, execute, path, view]);

  const handleReadFile = useCallback(() => {
    if (container !== null) {
      void execute({ containerId: container.id, operation: "read-file", path });
    }
  }, [container, execute, path]);

  if (container === null) return null;

  const primaryLabel =
    view === "logs" || view === "inspect"
      ? t("settings.containers.tools.refresh")
      : view === "exec"
        ? t("settings.containers.tools.run")
        : t("settings.containers.tools.list");

  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={{ title: t("settings.containers.tools.title", { name: container.name }) }}
      desktopMaxWidth={760}
      desktopHeight="80%"
      snapPoints={["90%"]}
      scrollable={false}
      testID="container-tools-sheet"
    >
      <View style={styles.body}>
        <SegmentedControl
          options={options}
          value={view}
          onValueChange={handleViewChange}
          size="sm"
          testID="container-tools-tabs"
        />
        {view === "exec" ? (
          <Field label={t("settings.containers.tools.command")}>
            <FormTextInput
              initialValue={command}
              resetKey={container.id}
              onChangeText={setCommand}
              placeholder={t("settings.containers.tools.commandPlaceholder")}
              autoCapitalize="none"
              autoCorrect={false}
              testID="container-tool-command"
            />
          </Field>
        ) : null}
        {view === "files" ? (
          <Field label={t("settings.containers.tools.path")}>
            <FormTextInput
              initialValue={path}
              resetKey={container.id}
              onChangeText={setPath}
              autoCapitalize="none"
              autoCorrect={false}
              testID="container-tool-path"
            />
          </Field>
        ) : null}
        <View style={styles.actions}>
          <Button
            size="sm"
            onPress={handlePrimaryAction}
            loading={isRunning}
            disabled={isRunning || (view === "exec" && command.trim().length === 0)}
            testID="container-tool-primary"
          >
            {primaryLabel}
          </Button>
          {view === "files" ? (
            <Button
              variant="secondary"
              size="sm"
              onPress={handleReadFile}
              disabled={isRunning}
              testID="container-tool-read"
            >
              {t("settings.containers.tools.read")}
            </Button>
          ) : null}
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error} testID="container-tool-error">
            {t("settings.containers.tools.error")}
          </Text>
        ) : null}
        <ScrollView style={styles.outputPanel} contentContainerStyle={styles.outputContent}>
          <Text selectable style={styles.output} testID="container-tool-output">
            {isRunning && output.length === 0
              ? t("settings.containers.tools.loading")
              : output || t("settings.containers.tools.empty")}
          </Text>
        </ScrollView>
        {truncated ? (
          <Text style={styles.truncated}>{t("settings.containers.tools.truncated")}</Text>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: {
    flex: 1,
    minHeight: 0,
    gap: theme.spacing[4],
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  outputPanel: {
    flex: 1,
    minHeight: 180,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.base,
    backgroundColor: theme.colors.surface2,
  },
  outputContent: {
    padding: theme.spacing[3],
  },
  output: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  error: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
  },
  truncated: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
