import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import { useToast } from "@/contexts/toast-context";
import {
  getPreviewDiagnostics,
  subscribePreviewDiagnostics,
} from "@/features/mobile-viewer/client-preview";
import type { PreviewDiagnosticEntry } from "@/features/mobile-viewer/client-preview";
import { recordDeviceError } from "@/features/diagnostics/error-history/record";
import { attachAgentNote } from "./screenshot";
import {
  describePreviewCode,
  formatPreviewDiagnostics,
  previewErrorPrimaryText,
} from "./preview-error-format";

interface ErrorRow {
  key: string;
  entry: PreviewDiagnosticEntry;
}

function recordPreviewDiagnostic(
  entry: PreviewDiagnosticEntry,
  serverId: string,
  workspaceId: string,
): void {
  recordDeviceError({
    code: entry.code,
    deviceKind: "host",
    deviceId: `host:${serverId}`,
    deviceLabel: serverId,
    workspaceId,
    context: { serverId },
  });
}

/** Recent runtime warnings and errors for the running preview, with an attach action. */
export function PreviewErrorCodes({
  serverId,
  workspaceId,
  onAgent,
}: {
  serverId: string;
  workspaceId: string;
  onAgent(): void;
}) {
  const toast = useToast();
  const compact = useIsCompactFormFactor();
  const [rows, setRows] = useState<ErrorRow[]>([]);
  const [pending, setPending] = useState(false);
  const nextKey = useRef(0);
  useEffect(() => {
    nextKey.current = 0;
    const seeded = getPreviewDiagnostics();
    for (const entry of seeded) recordPreviewDiagnostic(entry, serverId, workspaceId);
    setRows(
      seeded.map((entry) => ({
        key: `seed-${nextKey.current++}`,
        entry,
      })),
    );
    return subscribePreviewDiagnostics((entry) => {
      recordPreviewDiagnostic(entry, serverId, workspaceId);
      setRows((current) => [...current.slice(-49), { key: `live-${nextKey.current++}`, entry }]);
    });
  }, [serverId, workspaceId]);
  const attach = useCallback(() => {
    if (pending || rows.length === 0) return;
    setPending(true);
    void (async () => {
      try {
        const target = await attachAgentNote({
          serverId,
          workspaceId,
          compact,
          text: formatPreviewDiagnostics(rows.map((row) => row.entry)),
          isActive: () => true,
        });
        if (!target) {
          toast.error("Unable to attach the error codes. Open an agent and try again.");
          return;
        }
        onAgent();
        toast.show("Preview error codes attached to the agent draft.");
      } catch {
        toast.error("Unable to attach the error codes. Open an agent and try again.");
      } finally {
        setPending(false);
      }
    })();
  }, [pending, rows, serverId, workspaceId, compact, onAgent, toast]);
  const newestFirst = rows.toReversed();
  return (
    <SettingsSection title="Preview errors" flush>
      <View style={settingsStyles.card} testID="preview-errors-list">
        {newestFirst.length === 0 ? (
          <View style={settingsStyles.row}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>No errors yet</Text>
              <Text style={settingsStyles.rowHint}>
                Warnings and errors from the running app appear here.
              </Text>
            </View>
          </View>
        ) : (
          newestFirst.map((row, position) => (
            <View
              key={row.key}
              style={[settingsStyles.row, position > 0 && settingsStyles.rowBorder]}
            >
              <View style={settingsStyles.rowContent}>
                <Text style={settingsStyles.rowTitle}>
                  {previewErrorPrimaryText(row.entry.code, false)}
                </Text>
                <Text style={settingsStyles.rowHint}>{describePreviewCode(row.entry.code)}</Text>
              </View>
            </View>
          ))
        )}
      </View>
      <Button
        variant="ghost"
        disabled={newestFirst.length === 0 || pending}
        loading={pending}
        onPress={attach}
        testID="preview-errors-attach"
      >
        Attach to agent
      </Button>
    </SettingsSection>
  );
}
