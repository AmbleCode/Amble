import { useCallback, useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import FlaskConical from "lucide-react-native/icons/flask-conical";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/contexts/toast-context";
import { usePaneContext } from "@/panels/pane-context";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  buildTerminalsQueryKey,
  type ListTerminalsPayload,
  upsertCreatedTerminalPayload,
} from "@/screens/workspace/terminals/state";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { randomUUID } from "expo-crypto";
import { Buffer } from "buffer";
import {
  rememberVerificationStart,
  verificationRunJournal,
} from "@/features/verification/verification-runs/recording/index";
import {
  detectTestCommand,
  startTestEvidence,
  supportedReporter,
  useTestEvidenceStore,
  changedContentFingerprint,
  selectedTestPath,
} from "@/features/verification/project-tests";

interface SelectedProjectTest {
  file: string;
  contentHash: string;
  current?: () => boolean;
}

function assertSelectedProjectTest(
  selection: SelectedProjectTest | undefined,
  reporter: ReturnType<typeof supportedReporter>,
): void {
  if (!selection) return;
  if (
    reporter !== "playwright-json" ||
    selectedTestPath(selection.file) !== selection.file ||
    !/^[a-f0-9]{64}$/.test(selection.contentHash)
  ) {
    throw new Error("PROJECT_TESTS_SELECTION_UNSUPPORTED");
  }
}

/**
 * Run the project's declared `test` script in a new terminal. The daemon owns the
 * process; the created terminal lands in the workspace terminal list, where the
 * existing controls stream output and stop it. The action stays disabled until the
 * host connection and workspace directory are known.
 */
export function ProjectTestsButton({ compact }: { compact: boolean }) {
  const { workspace } = usePaneContext();
  const { serverId, workspaceId } = workspace;
  return <ProjectTestsAction compact={compact} serverId={serverId} workspaceId={workspaceId} />;
}

export function ProjectTestsAction({
  compact,
  serverId,
  workspaceId,
}: {
  compact: boolean;
  serverId: string;
  workspaceId: string;
}) {
  const action = useProjectTestsAction({ serverId, workspaceId });
  return <ProjectTestsControl compact={compact} {...action} />;
}

export function ProjectTestsControl({
  compact,
  busy,
  ready,
  run,
}: Pick<ReturnType<typeof useProjectTestsAction>, "busy" | "ready" | "run"> & {
  compact: boolean;
}) {
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={FlaskConical}
          loading={busy}
          disabled={busy || !ready}
          accessibilityLabel="Run project tests"
          testID="studio-run-tests"
          onPress={run}
        >
          {compact ? null : "Tests"}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={8}>
        <Text style={styles.hint}>Run project tests</Text>
      </TooltipContent>
    </Tooltip>
  );
}

export function useProjectTestsAction({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const client = useHostRuntimeClient(serverId);
  const workspaceDirectory = useWorkspaceDirectory(serverId, workspaceId);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
    pending.current = false;
  }, []);
  useEffect(() => {
    invalidate();
    setBusy(false);
    return invalidate;
  }, [client, serverId, workspaceId, workspaceDirectory, invalidate]);
  const execute = useCallback(
    async (selection?: SelectedProjectTest) => {
      if (pending.current || !client || !workspaceDirectory) return;
      pending.current = true;
      setBusy(true);
      const current = generation.current;
      try {
        const manifest = await client.readFile(workspaceDirectory, "package.json");
        if (current !== generation.current || selection?.current?.() === false) return;
        const declared = detectTestCommand(manifest.bytes);
        if (!declared) {
          toast.error("No test script is declared in this project's package.json.");
          return;
        }
        const reporter = supportedReporter(Buffer.from(manifest.bytes).toString("utf8"));
        assertSelectedProjectTest(selection, reporter);
        const diff = await client
          .getCheckoutDiff(workspaceDirectory, { mode: "uncommitted" })
          .catch(() => null);
        if (current !== generation.current || selection?.current?.() === false) return;
        const evidence = await startTestEvidence({
          client,
          cwd: workspaceDirectory,
          workspaceId,
          runId: randomUUID().replace(/-/g, ""),
          reporter,
          ...(selection
            ? { selectedFile: selection.file, selectedContentHash: selection.contentHash }
            : {}),
        });
        useTestEvidenceStore
          .getState()
          .started(
            { serverId, cwd: workspaceDirectory, workspaceId },
            evidence,
            diff ? changedContentFingerprint(diff) : null,
          );
        const terminal = evidence.terminal;
        queryClient.setQueryData<ListTerminalsPayload>(
          buildTerminalsQueryKey(serverId, workspaceDirectory, workspaceId),
          (cachedTerminals) =>
            upsertCreatedTerminalPayload({
              current: cachedTerminals,
              terminal,
              workspaceDirectory,
            }),
        );
        // Metadata failure never prevents using the host-owned Tests terminal.
        void rememberVerificationStart({
          client,
          scope: { serverId, cwd: workspaceDirectory, workspaceId },
          run: evidence,
          journal: verificationRunJournal,
          current: () => current === generation.current,
        });
        if (current === generation.current) toast.show("Tests started in the Tests terminal.");
        return evidence;
      } catch {
        if (current === generation.current)
          toast.error("PROJECT_TESTS_FAILED · Unable to start the project's tests.");
      } finally {
        if (current === generation.current) {
          pending.current = false;
          setBusy(false);
        }
      }
    },
    [client, queryClient, serverId, toast, workspaceDirectory, workspaceId],
  );
  const run = useCallback(() => execute(), [execute]);
  const runSelected = useCallback(
    (file: string, contentHash: string, current?: () => boolean) =>
      execute({ file, contentHash, current }),
    [execute],
  );
  return { busy, ready: Boolean(client && workspaceDirectory), run, runSelected };
}

const styles = StyleSheet.create((theme) => ({
  hint: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
